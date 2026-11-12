import { decodeCall } from "./write-plan.ts";
import { ReadError } from "./read-errors.ts";
import { entryId } from "./read-api.ts";
import type { Address, Deployment } from "../types/integration.ts";
import type { PendingWrite, TransactionJournal } from "../types/transactions.ts";

export function createTransactionJournal(deployment: Deployment, account: Address, storage: Pick<Storage, "getItem" | "setItem" | "removeItem">): TransactionJournal {
  const key = `bimbinganchain:pending:v1:${deployment.chainId}:${deployment.address.toLowerCase()}:${account.toLowerCase()}`;
  return {
    load() {
      try {
        const raw = storage.getItem(key);
        if (raw === null) return null;
        if (!raw || raw.length > 5000) throw new Error("Invalid recovery length");
        const item = JSON.parse(raw) as PendingWrite;
        if (item.version !== 1 || item.chainId !== deployment.chainId || item.address.toLowerCase() !== deployment.address.toLowerCase() || item.account.toLowerCase() !== account.toLowerCase() || typeof item.draftId !== "string" || !/^[\w-]{1,128}$/.test(item.draftId) || item.txHash !== null && (typeof item.txHash !== "string" || !/^0x[\da-fA-F]{64}$/.test(item.txHash))) throw new Error("Invalid recovery scope");
        if (item.entryId !== null) entryId(item.entryId);
        decodeCall(item.call);
        const expectedOperation = { createEntry: "create", updateEntry: "update", deleteEntry: "delete", reviewEntry: "review" }[item.call.functionName];
        if (item.operation !== expectedOperation || (item.operation !== "create" && item.entryId !== item.call.args[0])) throw new Error("Invalid recovery operation");
        return { version: 1, chainId: item.chainId, address: item.address, account: item.account, draftId: item.draftId, operation: item.operation, call: item.call, txHash: item.txHash, entryId: item.entryId };
      } catch { throw new ReadError("RECOVERY_INVALID", "Data pemulihan transaksi tidak dapat dibaca atau tidak valid. Kirim baru diblokir; periksa aktivitas wallet dan rekonsiliasi draft sebelum menghapus metadata."); }
    },
    save(pending) {
      try { storage.setItem(key, JSON.stringify(pending)); }
      catch { throw new ReadError("JOURNAL_UNAVAILABLE", "Penyimpanan pemulihan tab tidak tersedia. Aktifkan session storage sebelum mengirim transaksi."); }
    },
    clear() { try { storage.removeItem(key); } catch { /* Stale metadata is safe to re-verify; cleanup must not change a confirmed outcome. */ } },
  };
}
