import assert from "node:assert/strict";
import test from "node:test";
import { createTransactionController } from "../.test-build/lib/transaction-controller.js";
import { createTransactionJournal } from "../.test-build/lib/transaction-journal.js";
import { createDraftApi } from "../.test-build/lib/write-api.js";
import { createReadApi } from "../.test-build/lib/read-api.js";
import { ReadError } from "../.test-build/lib/read-errors.js";
import { assertActiveWallet } from "../.test-build/lib/write-gateway.js";
import { prepareWrite } from "../.test-build/lib/write-plan.js";

const account = "0x0000000000000000000000000000000000000001";
const deployment = { chainId: 11155111, address: "0x0000000000000000000000000000000000000010" };
const txHash = `0x${"1".repeat(64)}`;
const input = { operation: "create", title: "Judul", notes: "Catatan", sessionDate: "2020-01-01" };

test("permissions or note version changed during draft preparation blocks wallet send", async () => {
  let changed = false, sent = 0;
  const controller = createTransactionController({ account, deployment, assertIdentity() {},
    journal: { load: () => null, save() {}, clear() {} },
    api: { prepare: async () => { changed = true; return "draft-1"; }, associate: async () => "synced" },
    gateway: { preflight: async () => { if (changed) throw new ReadError("STALE_REVIEW", "Catatan atau izin berubah."); }, simulate: async () => {}, send: async () => { sent++; return txHash; }, confirm: async () => ({ txHash, entryId: "1" }) },
  });
  await controller.execute(input);
  assert.equal(sent, 0);
  assert.equal(controller.getSnapshot().phase, "error");
});
test("corrupted recovery metadata cannot silently become a new submission", async () => {
  let sent = 0;
  const journal = createTransactionJournal(deployment, account, { getItem: () => "{broken", setItem() {}, removeItem() {} });
  const controller = createTransactionController({ account, deployment, journal, assertIdentity() {},
    api: { prepare: async () => "draft-1", associate: async () => "synced" },
    gateway: { preflight: async () => {}, simulate: async () => {}, send: async () => { sent++; return txHash; }, confirm: async () => ({ txHash, entryId: "1" }) },
  });
  controller.restore();
  await assert.rejects(controller.execute(input));
  assert.equal(sent, 0);
  assert.match(controller.getSnapshot().message, /pemulihan/i);
});
test("read and draft APIs reject redirects instead of forwarding sensitive bodies", async () => {
  const options = [];
  const request = async (_path, config) => { options.push(config); return new Response(null, { status: 403 }); };
  await assert.rejects(createReadApi(deployment, request).content(1n));
  await assert.rejects(createDraftApi(deployment, request).prepare({ operation: "delete", entryId: "1", hashVersion: "text-v1", call: { functionName: "deleteEntry", args: ["1"] } }));
  assert.deepEqual(options.map((item) => item.redirect), ["error", "error"]);
});

test("previously authorized address is insufficient when another wallet account is active", async () => {
  const wallet = { getChainId: async () => 11155111, getAddresses: async () => [deployment.address, account] };
  await assert.rejects(assertActiveWallet(wallet, account, 11155111), /Akun aktif/);
  wallet.getAddresses = async () => [account];
  await assertActiveWallet(wallet, account, 11155111);
  wallet.getChainId = async () => 1;
  await assert.rejects(assertActiveWallet(wallet, account, 11155111), /Sepolia/);
});
test("runtime input cannot coerce a string decision into approval or bypass supported operations", () => {
  assert.throws(() => prepareWrite({ operation: "review", entryId: "1", approve: "false", feedback: "", expectedNotesHash: txHash }));
  assert.throws(() => prepareWrite({ ...input, operation: "grantRole" }));
  assert.throws(() => prepareWrite({ ...input, notes: {} }));
});
