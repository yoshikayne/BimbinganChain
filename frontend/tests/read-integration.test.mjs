import assert from "node:assert/strict";
import test from "node:test";
import { hashText, verifyContent } from "../.test-build/lib/content-integrity.js";
import { createReadApi, entryId, parseStudentPage } from "../.test-build/lib/read-api.js";
import { createReadService } from "../.test-build/lib/read-service.js";

const wallet = "0x0000000000000000000000000000000000000001";
const supervisor = "0x0000000000000000000000000000000000000002";
const deployment = { chainId: 11155111, address: "0x0000000000000000000000000000000000000010" };
const zero = `0x${"0".repeat(64)}`;
function entry(id = 1n, isDeleted = false) {
  return { id, student: wallet, reviewer: `0x${"0".repeat(40)}`, status: 0, titleHash: hashText("Judul"), notesHash: hashText("Catatan"), feedbackHash: zero,
    sessionDate: 1794416400n, createdAt: 1n, updatedAt: 1n, reviewedAt: 0n, isDeleted };
}
function content(id = 1n) {
  return { entryId: id.toString(), chainId: deployment.chainId, contractAddress: deployment.address, hashVersion: "text-v1", title: "Judul", notes: "Catatan", feedback: null, titleHash: hashText("Judul"), notesHash: hashText("Catatan"), feedbackHash: null };
}
const chain = {
  snapshot: async () => 123n,
  entry: async (id) => entry(id),
  studentPage: async () => [],
  supervisorOf: async () => supervisor,
  hasRole: async () => true,
};
const api = { content: async (id) => content(id) };

test("Keccak text-v1 vector and normalized Unicode/newline", () => {
  assert.equal(hashText(""), "0xc5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470");
  assert.equal(hashText("  Cafe\u0301\r\nBab 1  "), hashText("Café\nBab 1"));
});
test("integrity is bound to chain, contract, ID, version, declared hash and actual text", () => {
  assert.equal(verifyContent(entry(), content(), deployment).content.notes.integrity, "verified");
  for (const changed of [{ ...content(), chainId: 1 }, { ...content(), contractAddress: wallet }, { ...content(), entryId: "2" }, { ...content(), hashVersion: "text-v2" }]) {
    const result = verifyContent(entry(), changed, deployment);
    assert.equal(result.content.title.integrity, "mismatch");
    assert.equal(result.content.title.value, null);
  }
  const changed = { ...content(), notes: "Diubah", notesHash: hashText("Diubah") };
  assert.equal(verifyContent(entry(), changed, deployment).content.notes.integrity, "mismatch");
  assert.equal(verifyContent(entry(), null, deployment).content.notes.integrity, "missing");
  assert.equal(verifyContent(entry(), content(), deployment).content.feedback.integrity, "verified");
  assert.equal(verifyContent(entry(), { ...content(), feedback: "Feedback palsu" }, deployment).content.feedback.integrity, "mismatch");
});
test("API uses same-origin cookie, no-store and scoped record; 404 differs from 401/403", async () => {
  const calls = [];
  const client = createReadApi(deployment, async (url, options) => { calls.push([url, options]); return new Response(JSON.stringify({ data: content() }), { status: 200 }); });
  assert.equal((await client.content(1n)).entryId, "1");
  assert.ok(calls[0][0].includes("chainId=11155111&contract="));
  assert.equal(calls[0][1].credentials, "same-origin");
  assert.equal(calls[0][1].cache, "no-store");
  for (const status of [401, 403, 500]) await assert.rejects(createReadApi(deployment, async () => new Response(null, { status })).content(1n));
  assert.equal(await createReadApi(deployment, async () => new Response(null, { status: 404 })).content(1n), null);
  await assert.rejects(createReadApi(deployment, async () => new Response("not json", { status: 200 })).content(1n));
});
test("validate IDs and API pagination shape before reading", () => {
  for (const value of ["0", "-1", "1.2", "01", "1/foo", (2n ** 256n).toString()]) assert.throws(() => entryId(value));
  assert.equal(entryId("9007199254740993"), 9007199254740993n);
  assert.throws(() => parseStudentPage({ students: [], nextCursor: {}, syncedAt: null }));
});
test("raw deleted page does not terminate pagination; reads share block snapshot", async () => {
  const blocks = [];
  const service = createReadService({ ...chain, studentPage: async (_student, offset, _limit, block) => {
    blocks.push(block);
    return offset === 0n ? Array.from({ length: 50 }, (_, i) => entry(BigInt(i + 1), true)) : [entry(51n)];
  } }, api, deployment);
  const result = await service.studentEntries(wallet, wallet, "student");
  assert.equal(result.entries.length, 51);
  assert.equal(result.entries.filter(({ chain }) => !chain.isDeleted).length, 1);
  assert.deepEqual(blocks, [123n, 123n]);
});
test("role, ownership and supervisor checks run before requesting private content", async () => {
  let requested = false;
  const privateApi = { content: async () => { requested = true; return content(); } };
  await assert.rejects(createReadService(chain, privateApi, deployment).entry(1n, supervisor, "student"));
  await assert.rejects(createReadService(chain, privateApi, deployment).entry(1n, wallet, "supervisor"));
  await assert.rejects(createReadService({ ...chain, hasRole: async () => false }, privateApi, deployment).entry(1n, wallet, "student"));
  assert.equal(requested, false);
});
test("reassigned students are excluded; repeated API cursors fail clearly", async () => {
  const student = { studentAddress: wallet, name: null, studentNumber: null, thesisTitle: null };
  const studentsApi = { ...api, students: async () => ({ students: [student], nextCursor: null, syncedAt: null }) };
  assert.equal((await createReadService({ ...chain, supervisorOf: async () => wallet }, studentsApi, deployment).students(supervisor)).students.length, 0);
  await assert.rejects(createReadService(chain, { ...studentsApi, students: async () => ({ students: [], nextCursor: "same", syncedAt: null }) }, deployment).students(supervisor), /Pagination/);
});
test("aborted request does not request content", async () => {
  const controller = new AbortController(); controller.abort();
  let requested = false;
  await assert.rejects(createReadService(chain, { content: async () => { requested = true; return content(); } }, deployment).entry(1n, wallet, "student", controller.signal));
  assert.equal(requested, false);
});
