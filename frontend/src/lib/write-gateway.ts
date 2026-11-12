import { BaseError, ContractFunctionRevertedError, decodeEventLog, encodeFunctionData, type Abi, type WalletClient, type Transaction, type TransactionReceipt } from "viem";
import { sepolia } from "viem/chains";
import { createChainReader, createReadPublicClient } from "./read-chain.ts";
import { ReadError } from "./read-errors.ts";
import { decodeCall } from "./write-plan.ts";
import { canDelete, canEdit } from "./logbook-rules.ts";
import type { Address, Deployment } from "../types/integration.ts";
import type { ContractCall, PendingWrite, PreparedWrite, WriteGateway } from "../types/transactions.ts";

const contractErrors: Record<string, string> = {
  EntryNotFound: "Logbook tidak ditemukan.", EntryDeleted: "Logbook sudah dihapus.", EntryNotPending: "Status logbook telah berubah. Muat ulang data.",
  NotEntryOwner: "Logbook bukan milik wallet ini.", NotAssignedSupervisor: "Wallet ini bukan dosen yang ditugaskan.",
  AccessControlUnauthorizedAccount: "Wallet tidak memiliki role untuk aksi ini.", FeedbackRequired: "Feedback wajib saat menolak.", InvalidHash: "Hash catatan tidak valid.", InvalidSessionDate: "Tanggal bimbingan tidak diterima kontrak.",
};
function mapWriteError(error: unknown): never {
  if (error instanceof ReadError) throw error;
  if (error instanceof BaseError) {
    const rejected = error.walk((item) => typeof item === "object" && item !== null && "code" in item && item.code === 4001);
    if (rejected && "code" in rejected && rejected.code === 4001) throw new ReadError("WALLET_REJECTED", "Transaksi ditolak pengguna.");
    const revert = error.walk((item) => item instanceof ContractFunctionRevertedError);
    if (revert instanceof ContractFunctionRevertedError) throw new ReadError("CONTRACT_REVERT", contractErrors[revert.data?.errorName ?? ""] ?? "Kontrak menolak transaksi. Muat ulang data sebelum mencoba kembali.");
  }
  if (typeof error === "object" && error && "code" in error && error.code === 4001) throw new ReadError("WALLET_REJECTED", "Transaksi ditolak pengguna.");
  throw new ReadError("WALLET_OR_RPC_ERROR", "Wallet atau RPC belum dapat memproses permintaan. Periksa jaringan dan saldo gas Sepolia.");
}

export function createWriteGateway(rpc: string, deployment: Deployment, abi: Abi, wallet: WalletClient, account: Address, assertIdentity: () => void = () => {}): WriteGateway {
  const client = createReadPublicClient(rpc, deployment);
  const reader = createChainReader(rpc, deployment, abi);
  let preparedPlan: PreparedWrite | null = null;
  async function checkWallet() {
    assertIdentity();
    await assertActiveWallet(wallet, account, deployment.chainId);
    assertIdentity();
  }
  const request = (call: ContractCall) => ({ ...decodeCall(call), address: deployment.address, abi, account, chain: sepolia });
  async function inspect(plan: PreparedWrite) {
    await checkWallet();
    const block = await reader.snapshot();
    if (!await reader.hasRole(plan.operation === "review" ? "SUPERVISOR_ROLE" : "STUDENT_ROLE", account, block)) throw new ReadError("ROLE_REQUIRED", "Wallet belum memiliki role yang diperlukan.");
    if (plan.operation === "create") return;
    const entry = await reader.entry(BigInt(plan.entryId!), block);
    const view = { status: (["Pending", "Approved", "Rejected"] as const)[entry.status], isDeleted: entry.isDeleted };
    if (plan.operation === "review") {
      if (entry.notesHash.toLowerCase() !== plan.expectedNotesHash?.toLowerCase()) throw new ReadError("STALE_REVIEW", "Catatan mahasiswa berubah sejak dibuka. Muat ulang dan baca versi terbaru sebelum review.");
      if (entry.isDeleted || entry.status !== 0 || (await reader.supervisorOf(entry.student, block)).toLowerCase() !== account.toLowerCase()) throw new ReadError("REVIEW_NOT_ALLOWED", "Logbook tidak lagi Pending aktif atau penugasan dosen telah berubah.");
    } else {
      if (entry.student.toLowerCase() !== account.toLowerCase()) throw new ReadError("NOT_OWNER", "Logbook bukan milik wallet ini.");
      if (plan.operation === "delete" ? !canDelete(view) : !canEdit(view)) throw new ReadError("ENTRY_LOCKED", "Logbook tidak dapat diubah pada status sekarang.");
      if (plan.operation === "update" && entry.titleHash.toLowerCase() !== plan.titleHash?.toLowerCase()) throw new ReadError("TITLE_MISMATCH", "Judul tidak cocok dengan hash on-chain. Edit diblokir.");
    }
  }
  function verifiedPlan(call: ContractCall) {
    if (!preparedPlan || JSON.stringify(preparedPlan.call) !== JSON.stringify(call)) throw new ReadError("UNPREPARED_CALL", "Pemanggilan kontrak belum lolos pemeriksaan izin.");
    return structuredClone(preparedPlan);
  }
  return {
    async preflight(plan) {
      preparedPlan = null;
      await inspect(plan);
      assertIdentity();
      preparedPlan = structuredClone(plan);
    },
    async simulate(call) { try { const plan = verifiedPlan(call); await inspect(plan); assertIdentity(); await client.simulateContract(request(plan.call)); } catch (error) { mapWriteError(error); } },
    async send(call) {
      try { const plan = verifiedPlan(call); await inspect(plan); await checkWallet(); return await wallet.writeContract(request(plan.call)); }
      catch (error) { mapWriteError(error); }
    },
    async confirm(pending) {
      if (!pending.txHash) throw new ReadError("HASH_MISSING", "Hash transaksi belum tersedia.");
      if (await client.getChainId() !== deployment.chainId) throw new ReadError("WRONG_CHAIN", "RPC tidak berada pada jaringan Sepolia.");
      const receipt = await client.waitForTransactionReceipt({ hash: pending.txHash, confirmations: 2, timeout: 120_000 });
      // A successful replacement could be a cancellation or another action. Verify exact calldata.
      const transaction = await client.getTransaction({ hash: receipt.transactionHash });
      return verifyWriteReceipt(pending, receipt, transaction, abi);
    },
  };
}


export function verifyWriteReceipt(pending: PendingWrite, receipt: Pick<TransactionReceipt, "status" | "transactionHash" | "logs">, transaction: Pick<Transaction, "from" | "to" | "value" | "input">, abi: Abi) {
  const data = encodeFunctionData({ abi, ...decodeCall(pending.call) });
  if (transaction.from.toLowerCase() !== pending.account.toLowerCase() || transaction.to?.toLowerCase() !== pending.address.toLowerCase() || transaction.value !== 0n || transaction.input.toLowerCase() !== data.toLowerCase()) throw new ReadError("TX_MISMATCH", "Transaksi pengganti tidak sesuai aksi yang diminta.");
  if (receipt.status !== "success") throw new ReadError("TX_REVERTED", "Transaksi gagal di blockchain.");
  const eventName = { createEntry: "EntryCreated", updateEntry: "EntryUpdated", deleteEntry: "EntryDeletedEvent", reviewEntry: "EntryReviewed" }[pending.call.functionName];
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== pending.address.toLowerCase()) continue;
    try {
      const decoded = decodeEventLog({ abi, data: log.data, topics: log.topics }) as unknown as { eventName: string; args: Record<string, unknown> };
      const args = decoded.args;
      if (decoded.eventName !== eventName || typeof args.entryId !== "bigint" || args.entryId <= 0n) continue;
      if (pending.operation !== "create" && args.entryId.toString() !== pending.call.args[0]) continue;
      const actor = pending.operation === "review" ? args.reviewer : args.student;
      if (typeof actor !== "string" || actor.toLowerCase() !== pending.account.toLowerCase()) continue;
      const matchesHash = (actual: unknown, expected: unknown) => typeof actual === "string" && typeof expected === "string" && actual.toLowerCase() === expected.toLowerCase();
      if (pending.operation === "create" && (!matchesHash(args.titleHash, pending.call.args[0]) || args.sessionDate !== BigInt(pending.call.args[2]))) continue;
      if (pending.operation === "update" && (!matchesHash(args.newNotesHash, pending.call.args[1]) || args.newSessionDate !== BigInt(pending.call.args[2]))) continue;
      if (pending.operation === "review" && (!matchesHash(args.feedbackHash, pending.call.args[2]) || Number(args.status) !== (pending.call.args[1] ? 1 : 2))) continue;
      return { txHash: receipt.transactionHash, entryId: args.entryId.toString() };
    } catch { /* Other contract logs are irrelevant; require a matching lifecycle event below. */ }
  }
  throw new ReadError("EVENT_MISSING", "Belum menemukan event logbook yang sesuai pada receipt.");
}

export async function assertActiveWallet(wallet: Pick<WalletClient, "getChainId" | "getAddresses">, account: Address, chainId: number) {
  if (await wallet.getChainId() !== chainId) throw new ReadError("WRONG_CHAIN", "Pindahkan wallet ke Sepolia.");
  const addresses = await wallet.getAddresses();
  if (addresses[0]?.toLowerCase() !== account.toLowerCase()) throw new ReadError("ACCOUNT_CHANGED", "Akun aktif wallet berubah. Hubungkan ulang sebelum melanjutkan.");
}
