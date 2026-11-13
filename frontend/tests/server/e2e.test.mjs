// End-to-end: part 5 route handlers + real BimbinganChain on a local chain (chainId 11155111)
// + real migration (PGlite), driven by the UNCHANGED part 3 frontend clients:
// createReadApi, createDraftApi, createWriteGateway, createTransactionController.
//
// Needs a local node and the compiled contract:
//   E2E_RPC_URL=http://127.0.0.1:8545 E2E_ARTIFACT=/path/BimbinganChain.artifact.json npm run test:server
// Skipped when E2E_RPC_URL is not set.
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { createPublicClient, createWalletClient, http, keccak256, stringToHex, zeroHash } from "viem";
import { mnemonicToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { createTestDb } from "./helpers/pglite.mjs";

const B = "../../.test-build/server/frontend/src";
const { setApiContextForTests } = await import(`${B}/server/context.js`);
const { createServerChain } = await import(`${B}/server/chain.js`);
const { issueSession, revokeSession, SESSION_COOKIE } = await import(`${B}/server/session.js`);
const { createReadApi } = await import(`${B}/lib/read-api.js`);
const { createDraftApi } = await import(`${B}/lib/write-api.js`);
const { createWriteGateway } = await import(`${B}/lib/write-gateway.js`);
const { createTransactionController } = await import(`${B}/lib/transaction-controller.js`);
const { createChainReader } = await import(`${B}/lib/read-chain.js`);
const { createReadService } = await import(`${B}/lib/read-service.js`);
const { hashText } = await import(`${B}/lib/content-integrity.js`);
const { jakartaToday } = await import(`${B}/lib/logbook-rules.js`);
const routes = {
  me: await import(`${B}/app/api/me/route.js`),
  student: await import(`${B}/app/api/students/[address]/route.js`),
  students: await import(`${B}/app/api/supervisor/students/route.js`),
  logbook: await import(`${B}/app/api/logbooks/[entryId]/route.js`),
  drafts: await import(`${B}/app/api/logbook-drafts/route.js`),
  tx: await import(`${B}/app/api/logbook-drafts/[draftId]/transaction/route.js`),
};

const RPC = process.env.E2E_RPC_URL;
const APP = "http://127.0.0.1:3000";
const SECRET = "e2e-secret-".padEnd(48, "z");
const acct = (i) => mnemonicToAccount("test test test test test test test test test test test junk", { addressIndex: i });
const [admin, student, supervisor, student2, supervisor2, outsider] = [0, 1, 2, 3, 4, 5].map(acct);
const lower = (a) => a.address.toLowerCase();

/** Same-origin fetch the browser would do, routed to the Next route handlers. */
function browserFetch(cookie) {
  return async (path, init = {}) => {
    const url = new URL(path, APP);
    const headers = new Headers(init.headers);
    if (cookie) headers.set("cookie", cookie);
    if ((init.method ?? "GET") !== "GET") { headers.set("origin", APP); headers.set("sec-fetch-site", "same-origin"); }
    const request = new Request(url, { method: init.method ?? "GET", headers, body: init.body });
    const p = url.pathname;
    let m;
    if (p === "/api/me") return routes.me.GET(request);
    if ((m = p.match(/^\/api\/students\/([^/]+)$/))) return routes.student.GET(request, { params: Promise.resolve({ address: decodeURIComponent(m[1]) }) });
    if (p === "/api/supervisor/students") return routes.students.GET(request);
    if ((m = p.match(/^\/api\/logbooks\/([^/]+)$/))) return routes.logbook.GET(request, { params: Promise.resolve({ entryId: m[1] }) });
    if (p === "/api/logbook-drafts") return routes.drafts.POST(request);
    if ((m = p.match(/^\/api\/logbook-drafts\/([^/]+)\/transaction$/))) return routes.tx.POST(request, { params: Promise.resolve({ draftId: decodeURIComponent(m[1]) }) });
    return new Response("not found", { status: 404 });
  };
}

test("part 5 API end-to-end against the real contract and the part 3 clients", { skip: !RPC, timeout: 600_000 }, async (t) => {
  const artifact = JSON.parse(fs.readFileSync(process.env.E2E_ARTIFACT, "utf8"));
  const pub = createPublicClient({ chain: sepolia, transport: http(RPC), pollingInterval: 250 });
  const walletOf = (account) => createWalletClient({ account, chain: sepolia, transport: http(RPC) });
  const send = async (account, functionName, args) => {
    const hash = await walletOf(account).writeContract({ address: deployment.address, abi: artifact.abi, functionName, args });
    const receipt = await pub.waitForTransactionReceipt({ hash });
    assert.equal(receipt.status, "success");
    return receipt;
  };

  const deployHash = await walletOf(admin).deployContract({ abi: artifact.abi, bytecode: artifact.bytecode, args: [admin.address] });
  const deployReceipt = await pub.waitForTransactionReceipt({ hash: deployHash });
  const deployment = { chainId: 11155111, address: deployReceipt.contractAddress };
  const role = async (name) => pub.readContract({ address: deployment.address, abi: artifact.abi, functionName: name });
  for (const s of [student, student2]) await send(admin, "grantRole", [await role("STUDENT_ROLE"), s.address]);
  for (const s of [supervisor, supervisor2]) await send(admin, "grantRole", [await role("SUPERVISOR_ROLE"), s.address]);
  await send(admin, "assignSupervisor", [student.address, supervisor.address]);
  await send(admin, "assignSupervisor", [student2.address, supervisor2.address]);

  const db = await createTestDb();
  setApiContextForTests({
    db, chain: createServerChain(RPC, deployment, artifact.abi), deployment, abi: artifact.abi, sessionSecret: SECRET,
    appOrigin: APP, deployBlock: null, logBlockRange: 7n, confirmations: 2, draftTtlSeconds: 3600, now: () => new Date(),
  });
  await db.query("insert into profiles (wallet_address, name, student_number, thesis_title) values ($1, 'Nadia', '2602001234', 'Sistem Logbook Bimbingan')", [lower(student)]);

  const cookies = {};
  for (const [name, a] of Object.entries({ student, supervisor, student2, supervisor2, outsider })) {
    cookies[name] = `${SESSION_COOKIE}=${(await issueSession(db, SECRET, a.address, 11155111)).token}`;
  }
  const api = (name) => createReadApi(deployment, browserFetch(cookies[name]));
  const raw = async (name, path, body) => {
    const res = await browserFetch(cookies[name])(path, body === undefined ? {} : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };
  const readService = (name) => createReadService(createChainReader(RPC, deployment, artifact.abi), api(name), deployment);
  function controllerFor(account, name, { wallet = walletOf(account), draftApi } = {}) {
    let saved = null;
    return createTransactionController({
      account: account.address, deployment,
      gateway: createWriteGateway(RPC, deployment, artifact.abi, wallet, account.address),
      api: draftApi ?? createDraftApi(deployment, browserFetch(cookies[name])),
      journal: { load: () => saved, save: (p) => { saved = structuredClone(p); }, clear: () => { saved = null; } },
      assertIdentity: () => {},
    });
  }
  async function run(controller, intent) {
    await controller.execute(intent);
    return controller.getSnapshot();
  }
  const today = jakartaToday();
  let entryId;

  await t.test("no session → 401, not empty data; logout invalidates", async () => {
    assert.equal((await raw(undefined, "/api/me")).status, 401);
    const temp = await issueSession(db, SECRET, outsider.address, 11155111);
    const cookie = `${SESSION_COOKIE}=${temp.token}`;
    assert.equal((await browserFetch(cookie)("/api/me")).status, 200);
    await revokeSession(db, temp.session.id);
    assert.equal((await browserFetch(cookie)("/api/me")).status, 401);
  });

  await t.test("GET /api/me and /api/students use the session identity", async () => {
    assert.deepEqual(await api("student").me(), { walletAddress: lower(student), name: "Nadia", studentNumber: "2602001234", thesisTitle: "Sistem Logbook Bimbingan" });
    assert.equal((await api("supervisor").student(student.address)).name, "Nadia");
    assert.equal((await api("student").student(student.address)).studentNumber, "2602001234");
    assert.deepEqual(await api("student2").me(), { walletAddress: lower(student2), name: null, studentNumber: null, thesisTitle: null });
    for (const who of ["supervisor2", "student2", "outsider"]) assert.equal((await raw(who, `/api/students/${student.address}`)).status, 403, who);
  });

  await t.test("create from the student wallet through the full frontend pipeline", async () => {
    const state = await run(controllerFor(student, "student"), { operation: "create", title: "  Evaluasi rancangan sistem ", notes: "Bab 3\r\nRevisi diagram ERD.", sessionDate: today });
    assert.equal(state.phase, "success", state.message);
    entryId = state.pending.entryId;
    const [draft] = await db.query("select status, tx_hash from logbook_drafts where synced_entry_id = $1", [entryId]);
    assert.equal(draft.status, "synced");
  });

  await t.test("supervisor sees the same text/hash; integrity verified on both POVs", async () => {
    for (const [name, role] of [["supervisor", "supervisor"], ["student", "student"]]) {
      const account = name === "student" ? student : supervisor;
      const entry = await readService(name).entry(BigInt(entryId), account.address, role);
      assert.equal(entry.content.title.integrity, "verified");
      assert.equal(entry.content.title.value, "Evaluasi rancangan sistem");
      assert.equal(entry.content.notes.value, "Bab 3\nRevisi diagram ERD.");
      assert.equal(entry.content.feedback.integrity, "verified");
    }
  });

  await t.test("other student / non-assigned supervisor are refused by the API (anti-IDOR)", async () => {
    const q = `?chainId=11155111&contract=${deployment.address}`;
    for (const who of ["student2", "supervisor2", "outsider"]) assert.equal((await raw(who, `/api/logbooks/${entryId}${q}`)).status, 403, who);
    assert.equal((await raw("student", `/api/logbooks/${entryId}?chainId=1&contract=${deployment.address}`)).status, 400);
    assert.equal((await raw("student", `/api/logbooks/999${q}`)).status, 404);
  });

  await t.test("supervisor list: from SupervisorAssigned index, includes students without logbooks", async () => {
    const page = await api("supervisor").students(null);
    assert.deepEqual(page.students, [{ studentAddress: lower(student), name: "Nadia", studentNumber: "2602001234", thesisTitle: "Sistem Logbook Bimbingan" }]);
    assert.equal(page.nextCursor, null);
    assert.ok(page.syncedAt);
    assert.deepEqual((await api("supervisor2").students(null)).students.map((s) => s.studentAddress), [lower(student2)]);
    assert.equal((await raw("student", "/api/supervisor/students")).status, 403);
    assert.equal((await raw("supervisor", "/api/supervisor/students?cursor=%%%")).status, 400);
  });

  await t.test("server recomputes hashes and validates; nothing reaches the wallet", async () => {
    const base = { operation: "create", entryId: null, hashVersion: "text-v1", chainId: 11155111, contractAddress: deployment.address, title: "Judul", notes: "Catatan", titleHash: hashText("Judul"), sessionDate: String(Date.parse(`${today}T00:00:00+07:00`) / 1000) };
    assert.equal((await raw("student", "/api/logbook-drafts", { ...base, notesHash: hashText("Lain") })).status, 422);
    assert.equal((await raw("student", "/api/logbook-drafts", { ...base, notesHash: hashText("Catatan"), sessionDate: "1794416401" })).status, 422);
    assert.equal((await raw("student", "/api/logbook-drafts", { ...base, notesHash: hashText("Catatan"), sessionDate: String(Date.parse("2999-01-01T00:00:00+07:00") / 1000) })).status, 422);
    assert.equal((await raw("supervisor", "/api/logbook-drafts", { ...base, notesHash: hashText("Catatan") })).status, 403, "supervisor has no STUDENT_ROLE");
    assert.equal((await raw("student", "/api/logbook-drafts", { ...base, notesHash: hashText("Catatan"), contractAddress: admin.address })).status, 400);
    const noOrigin = await routes.drafts.POST(new Request(`${APP}/api/logbook-drafts`, { method: "POST", headers: { cookie: cookies.student, "content-type": "application/json" }, body: JSON.stringify(base) }));
    assert.equal(noOrigin.status, 403);
    const review = { operation: "review", entryId, hashVersion: "text-v1", chainId: 11155111, contractAddress: deployment.address, approve: false, feedback: null, feedbackHash: zeroHash, expectedNotesHash: hashText("Bab 3\nRevisi diagram ERD.") };
    assert.equal((await raw("supervisor", "/api/logbook-drafts", review)).status, 422, "reject requires feedback");
    assert.equal((await raw("supervisor2", "/api/logbook-drafts", { ...review, feedback: "x", feedbackHash: hashText("x") })).status, 403, "not assigned");
    assert.equal((await raw("supervisor", "/api/logbook-drafts", { ...review, feedback: "x", feedbackHash: hashText("x"), expectedNotesHash: hashText("lama") })).status, 409, "stale notes");
    assert.equal((await raw("student2", "/api/logbook-drafts", { operation: "delete", entryId, hashVersion: "text-v1", chainId: 11155111, contractAddress: deployment.address })).status, 403, "not owner");
  });

  await t.test("wallet rejection leaves the draft inactive", async () => {
    const wallet = walletOf(student);
    const rejecting = { ...wallet, getChainId: wallet.getChainId, getAddresses: wallet.getAddresses, writeContract: async () => { throw Object.assign(new Error("User rejected"), { code: 4001 }); } };
    const state = await run(controllerFor(student, "student", { wallet: rejecting }), { operation: "update", entryId, title: "Evaluasi rancangan sistem", notes: "Tidak jadi", sessionDate: today });
    assert.equal(state.phase, "error");
    assert.equal((await db.query("select count(*)::int as n from logbook_note_versions where notes = 'Tidak jadi'"))[0].n, 0);
    assert.equal((await db.query("select status from logbook_drafts where payload->>'notes' = 'Tidak jadi'"))[0].status, "open");
  });

  await t.test("reject with feedback → student revises → Pending → review again (history kept)", async () => {
    let state = await run(controllerFor(supervisor, "supervisor"), { operation: "review", entryId, approve: false, feedback: "Perbaiki relasi tabel.", expectedNotesHash: hashText("Bab 3\nRevisi diagram ERD.") });
    assert.equal(state.phase, "success", state.message);
    let entry = await readService("student").entry(BigInt(entryId), student.address, "student");
    assert.equal(entry.chain.status, 2);
    assert.equal(entry.content.feedback.value, "Perbaiki relasi tabel.");
    assert.equal(entry.content.feedback.integrity, "verified");

    state = await run(controllerFor(student, "student"), { operation: "update", entryId, title: "Evaluasi rancangan sistem", notes: "Relasi tabel sudah diperbaiki.", sessionDate: today });
    assert.equal(state.phase, "success", state.message);
    entry = await readService("supervisor").entry(BigInt(entryId), supervisor.address, "supervisor");
    assert.equal(entry.chain.status, 0);
    assert.equal(entry.content.notes.value, "Relasi tabel sudah diperbaiki.");
    assert.equal(entry.content.feedback.integrity, "verified", "cleared on-chain feedback is verified as empty");
    const history = await db.query("select feedback, reviewed_notes_hash from logbook_reviews where entry_id = $1", [entryId]);
    assert.deepEqual(history, [{ feedback: "Perbaiki relasi tabel.", reviewed_notes_hash: hashText("Bab 3\nRevisi diagram ERD.") }]);
    assert.equal((await db.query("select count(*)::int as n from logbook_note_versions where entry_id = $1", [entryId]))[0].n, 2);
  });

  await t.test("receipt success + API failure → sync-pending → re-sync without a second tx", async () => {
    const real = createDraftApi(deployment, browserFetch(cookies.supervisor));
    let failAfterReceipt = true;
    const flaky = { prepare: real.prepare, associate: async (p) => { if (failAfterReceipt && p.entryId && (await pub.getTransactionReceipt({ hash: p.txHash }).catch(() => null))) throw new Error("API down"); return real.associate(p); } };
    const controller = controllerFor(supervisor, "supervisor", { draftApi: flaky });
    const state = await run(controller, { operation: "review", entryId, approve: true, feedback: "", expectedNotesHash: hashText("Relasi tabel sudah diperbaiki.") });
    assert.equal(state.phase, "sync-pending", state.message);
    const before = await pub.getTransactionCount({ address: supervisor.address });
    failAfterReceipt = false;
    assert.equal(await real.associate(state.pending), "synced");
    assert.equal(await real.associate(state.pending), "synced", "idempotent");
    assert.equal(await pub.getTransactionCount({ address: supervisor.address }), before);
    assert.equal((await db.query("select count(*)::int as n from logbook_reviews where entry_id = $1", [entryId]))[0].n, 2);
    const entry = await readService("student").entry(BigInt(entryId), student.address, "student");
    assert.equal(entry.chain.status, 1);
    assert.equal(entry.content.feedback.value, null);
    assert.equal(entry.content.feedback.integrity, "verified", "approve without feedback = zeroHash");
  });

  await t.test("approved logbook is locked for edit/delete at the API", async () => {
    const notes = "Ubah setelah approve";
    const base = { entryId, hashVersion: "text-v1", chainId: 11155111, contractAddress: deployment.address };
    assert.equal((await raw("student", "/api/logbook-drafts", { ...base, operation: "update", title: "Evaluasi rancangan sistem", notes, titleHash: hashText("Evaluasi rancangan sistem"), notesHash: hashText(notes), sessionDate: String(Date.parse(`${today}T00:00:00+07:00`) / 1000) })).status, 409);
    assert.equal((await raw("student", "/api/logbook-drafts", { ...base, operation: "delete" })).status, 409);
  });

  await t.test("soft-delete Pending: synced, marked deleted, history kept", async () => {
    let state = await run(controllerFor(student, "student"), { operation: "create", title: "Logbook dobel", notes: "Salah input.", sessionDate: today });
    assert.equal(state.phase, "success", state.message);
    const second = state.pending.entryId;
    state = await run(controllerFor(student, "student"), { operation: "delete", entryId: second });
    assert.equal(state.phase, "success", state.message);
    const [row] = await db.query("select deleted_tx_hash from logbooks where entry_id = $1", [second]);
    assert.match(row.deleted_tx_hash, /^0x[0-9a-f]{64}$/);
    const entry = await readService("student").entry(BigInt(second), student.address, "student");
    assert.equal(entry.chain.isDeleted, true);
    assert.equal(entry.content.notes.value, "Salah input.");
  });

  await t.test("associate rejects a tx that does not match the draft, and foreign drafts", async () => {
    const notes = "Draft lain";
    const draftRes = await raw("student", "/api/logbook-drafts", { operation: "create", entryId: null, hashVersion: "text-v1", chainId: 11155111, contractAddress: deployment.address, title: "Judul X", notes, titleHash: hashText("Judul X"), notesHash: hashText(notes), sessionDate: String(Date.parse(`${today}T00:00:00+07:00`) / 1000) });
    assert.equal(draftRes.status, 201);
    const draftId = draftRes.body.data.draftId;
    const otherTx = (await db.query("select tx_hash from logbook_drafts where status = 'synced' limit 1"))[0].tx_hash;
    const body = { txHash: otherTx, chainId: 11155111, contractAddress: deployment.address };
    assert.equal((await raw("student", `/api/logbook-drafts/${draftId}/transaction`, body)).status, 422, "calldata of another tx does not match this draft");
    assert.equal((await raw("student2", `/api/logbook-drafts/${draftId}/transaction`, body)).status, 404, "foreign draft is invisible");
  });

  await t.test("reassignment and role revocation update the supervisor list", async () => {
    await send(admin, "assignSupervisor", [student.address, supervisor2.address]);
    await send(admin, "revokeRole", [await role("STUDENT_ROLE"), student2.address]);
    await pub.request({ method: "evm_mine" }); await pub.request({ method: "evm_mine" });
    await db.query("update chain_sync_state set synced_at = null");
    assert.deepEqual((await api("supervisor").students(null)).students, []);
    assert.deepEqual((await api("supervisor2").students(null)).students.map((s) => s.studentAddress), [lower(student)]);
    assert.equal((await raw("supervisor", `/api/logbooks/${entryId}?chainId=11155111&contract=${deployment.address}`)).status, 403, "old supervisor loses access");
  });

  setApiContextForTests(null);
});
