import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { encodeAbiParameters, encodeEventTopics, encodeFunctionData, parseAbiParameters } from "viem";
import { prepareWrite } from "../.test-build/lib/write-plan.js";
import { createDraftApi } from "../.test-build/lib/write-api.js";
import { createTransactionController } from "../.test-build/lib/transaction-controller.js";
import { createTransactionJournal } from "../.test-build/lib/transaction-journal.js";
import { verifyWriteReceipt } from "../.test-build/lib/write-gateway.js";
import { ReadError } from "../.test-build/lib/read-errors.js";

const account = "0x0000000000000000000000000000000000000001";
const deployment = { chainId: 11155111, address: "0x0000000000000000000000000000000000000010" };
const txHash = `0x${"1".repeat(64)}`;
const input = { operation: "create", title: " Judul ", notes: " Catatan\r\nbaru ", sessionDate: "1970-01-02" };
const abi = JSON.parse(readFileSync(new URL("../../abi/BimbinganChain.json", import.meta.url), "utf8"));
function fixture() {
  let stored = null, sendCount = 0, prepareCount = 0, syncCount = 0;
  const journal = { load: () => stored, save: (pending) => { stored = structuredClone(pending); }, clear: () => { stored = null; } };
  const gateway = { preflight: async () => {}, simulate: async () => {}, send: async () => { sendCount++; return txHash; }, confirm: async () => ({ txHash, entryId: "12" }) };
  const api = { prepare: async () => { prepareCount++; return "draft-1"; }, associate: async () => { syncCount++; return "synced"; } };
  const options = { account, deployment, journal, gateway, api, assertIdentity() {} };
  return { options, gateway, api, journal, stats: () => ({ sendCount, prepareCount, syncCount, stored }) };
}
test("write plan uses text-v1 and Jakarta seconds; blank approval uses zeroHash", () => {
  const plan = prepareWrite(input);
  assert.equal(plan.title, "Judul"); assert.equal(plan.notes, "Catatan\nbaru"); assert.equal(plan.sessionDate, "61200");
  assert.equal(plan.call.functionName, "createEntry");
  assert.equal(prepareWrite({ operation: "review", entryId: "3", approve: true, feedback: " ", expectedNotesHash: prepareWrite(input).notesHash }).feedbackHash, `0x${"0".repeat(64)}`);
  assert.throws(() => prepareWrite({ operation: "review", entryId: "3", approve: false, feedback: " ", expectedNotesHash: prepareWrite(input).notesHash }));
});
test("draft mismatch blocks before wallet; API recomputation must echo exact identity and hashes", async () => {
  const plan = prepareWrite(input);
  const payload = { ...plan, draftId: "draft-1", chainId: deployment.chainId, contractAddress: deployment.address };
  const api = createDraftApi(deployment, async () => new Response(JSON.stringify({ data: { ...payload, notesHash: `0x${"0".repeat(64)}` } })));
  await assert.rejects(api.prepare(plan), /Hash atau tanggal/);
  const f = fixture(); f.api.prepare = async () => { throw new ReadError("DRAFT_MISMATCH", "Hash draft salah."); };
  const controller = createTransactionController(f.options); await controller.execute(input);
  assert.equal(controller.getSnapshot().phase, "error"); assert.equal(f.stats().sendCount, 0);
});
test("draft failure, preflight denial and account change never send", async () => {
  for (const failureAt of ["draft", "preflight", "identity"]) {
    const f = fixture();
    if (failureAt === "draft") f.api.prepare = async () => { throw new ReadError("API_UNAVAILABLE", "API gagal."); };
    if (failureAt === "preflight") f.gateway.preflight = async () => { throw new ReadError("FORBIDDEN", "Tidak diizinkan."); };
    if (failureAt === "identity") f.options.assertIdentity = () => { throw new ReadError("IDENTITY_CHANGED", "Akun berubah."); };
    await createTransactionController(f.options).execute(input);
    assert.equal(f.stats().sendCount, 0);
  }
});
test("wallet rejection is distinct from unknown sending status", async () => {
  const f = fixture(); f.gateway.send = async () => { throw new ReadError("WALLET_REJECTED", "Ditolak."); };
  const controller = createTransactionController(f.options); await controller.execute(input);
  assert.equal(controller.getSnapshot().phase, "error"); assert.equal(f.stats().stored, null);
  f.gateway.send = async () => { throw new Error("Network lost after submit"); };
  await controller.execute(input);
  assert.equal(controller.getSnapshot().phase, "confirmation-unknown"); assert.ok(f.stats().stored);
});
test("sync failure retries the same confirmed transaction without another send/draft", async () => {
  const f = fixture(); f.api.associate = async () => { throw new Error("API offline"); };
  const controller = createTransactionController(f.options); await controller.execute(input);
  assert.equal(controller.getSnapshot().phase, "sync-pending");
  assert.equal(controller.getSnapshot().pending.entryId, "12");
  await assert.rejects(controller.execute(input), /sebelumnya/);
  f.api.associate = async () => "synced";
  await controller.resume();
  assert.equal(controller.getSnapshot().phase, "success"); assert.equal(f.stats().sendCount, 1); assert.equal(f.stats().prepareCount, 1); assert.equal(f.stats().stored, null);
});
test("confirmation timeout is recoverable and never marked reverted/success", async () => {
  const f = fixture(); f.gateway.confirm = async () => { throw new Error("timeout"); };
  const controller = createTransactionController(f.options); await controller.execute(input);
  assert.equal(controller.getSnapshot().phase, "confirmation-unknown"); assert.equal(f.stats().stored.txHash, txHash);
  const recovered = createTransactionController(f.options); recovered.restore();
  f.gateway.confirm = async () => ({ txHash, entryId: "12" });
  await recovered.resume(); assert.equal(recovered.getSnapshot().phase, "success"); assert.equal(f.stats().sendCount, 1);
});
test("confirmed revert clears pending, while duplicate clicks are blocked", async () => {
  const f = fixture();
  let release, checks = 0; f.gateway.preflight = () => checks++ === 0 ? new Promise((resolve) => { release = resolve; }) : Promise.resolve();
  f.gateway.confirm = async () => { throw new ReadError("TX_REVERTED", "Reverted"); };
  const controller = createTransactionController(f.options);
  const first = controller.execute(input); await assert.rejects(controller.execute(input), /sebelumnya/); release(); await first;
  assert.equal(controller.getSnapshot().phase, "error"); assert.equal(f.stats().stored, null); assert.equal(f.stats().sendCount, 1);
});
test("journal stores only recovery metadata and is scoped to wallet/chain/contract", () => {
  const values = new Map();
  const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) };
  const journal = createTransactionJournal(deployment, account, storage);
  const plan = prepareWrite(input);
  journal.save({ version: 1, ...deployment, account, draftId: "draft-1", operation: "create", call: plan.call, txHash, entryId: null });
  assert.equal(journal.load().txHash, txHash); assert.ok(![...values.values()][0].includes("Catatan"));
  assert.equal(createTransactionJournal(deployment, deployment.address, storage).load(), null);
});
test("receipt binds sender, target, calldata, event emitter and actual create ID", () => {
  const plan = prepareWrite(input);
  const pending = { version: 1, ...deployment, account, draftId: "draft-1", operation: "create", call: plan.call, txHash, entryId: null };
  const transaction = { from: account, to: deployment.address, value: 0n, input: encodeFunctionData({ abi, functionName: "createEntry", args: [plan.titleHash, plan.notesHash, BigInt(plan.sessionDate)] }) };
  const log = { address: deployment.address, topics: encodeEventTopics({ abi, eventName: "EntryCreated", args: { entryId: 12n, student: account } }), data: encodeAbiParameters(parseAbiParameters("bytes32, uint64"), [plan.titleHash, BigInt(plan.sessionDate)]) };
  const receipt = { status: "success", transactionHash: txHash, logs: [log] };
  assert.equal(verifyWriteReceipt(pending, receipt, transaction, abi).entryId, "12");
  for (const changed of [{ ...transaction, input: "0x" }, { ...transaction, from: deployment.address }, { ...transaction, value: 1n }, { ...transaction, to: account }]) assert.throws(() => verifyWriteReceipt(pending, receipt, changed, abi));
  assert.throws(() => verifyWriteReceipt(pending, { ...receipt, logs: [{ ...log, address: account }] }, transaction, abi));
  assert.throws(() => verifyWriteReceipt(pending, { ...receipt, logs: [{ ...log, data: encodeAbiParameters(parseAbiParameters("bytes32, uint64"), [plan.notesHash, BigInt(plan.sessionDate)]) }] }, transaction, abi));
  assert.throws(() => verifyWriteReceipt(pending, { ...receipt, status: "reverted" }, transaction, abi), /gagal/);
});
