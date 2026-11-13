// Unit tests for part 5 server modules (no chain needed).
import assert from "node:assert/strict";
import test from "node:test";
import { createTestDb } from "./helpers/pglite.mjs";
import { issueSession, requireSession, revokeSession, sessionCookie, SESSION_COOKIE } from "../../.test-build/server/frontend/src/server/session.js";
import { readJsonBody, ApiError, errorResponse, json } from "../../.test-build/server/frontend/src/server/http.js";

const SECRET = "x".repeat(40);
const ALICE = "0x00000000000000000000000000000000000000a1";


const withCookie = (token) => new Request("http://app.test/api/me", { headers: { cookie: `other=1; ${SESSION_COOKIE}=${token}` } });

test("session: valid cookie, revoked, expired, wrong chain, tampered", async () => {
  const db = await createTestDb();
  let now = new Date("2026-11-13T00:00:00Z");
  const deps = { db, sessionSecret: SECRET, chainId: 11155111, now: () => now };
  const { token, session } = await issueSession(db, SECRET, ALICE.toUpperCase().replace("0X", "0x"), 11155111, now);
  assert.equal(session.address, ALICE);
  assert.deepEqual(await requireSession(withCookie(token), deps), { id: session.id, address: ALICE, chainId: 11155111 });

  await assert.rejects(requireSession(new Request("http://app.test/"), deps), (e) => e instanceof ApiError && e.status === 401);
  await assert.rejects(requireSession(withCookie(token.slice(0, -2) + "aa"), deps), (e) => e.status === 401);
  await assert.rejects(requireSession(withCookie(token), { ...deps, chainId: 1 }), (e) => e.status === 401);
  await assert.rejects(requireSession(withCookie(token), { ...deps, sessionSecret: "y".repeat(40) }), (e) => e.status === 401);

  now = new Date("2026-11-13T09:00:00Z"); // > 8h TTL
  await assert.rejects(requireSession(withCookie(token), deps), (e) => e.status === 401);
  now = new Date("2026-11-13T01:00:00Z");
  await revokeSession(db, session.id);
  await assert.rejects(requireSession(withCookie(token), deps), (e) => e.status === 401, "logout must invalidate immediately");
});

test("session cookie is HttpOnly, SameSite=Lax, Secure in production", () => {
  assert.match(sessionCookie("t", true), /HttpOnly; SameSite=Lax; Max-Age=\d+; Secure$/);
  assert.doesNotMatch(sessionCookie("t", false), /Secure/);
});

test("write requests need same Origin, JSON content type and bounded body", async () => {
  const make = (headers, body = "{}") => new Request("http://app.test/api/logbook-drafts", { method: "POST", headers, body });
  const ok = { origin: "http://app.test", "content-type": "application/json", "sec-fetch-site": "same-origin" };
  assert.deepEqual(await readJsonBody(make(ok, '{"a":1}'), "http://app.test"), { a: 1 });
  for (const headers of [{ ...ok, origin: "http://evil.test" }, { "content-type": "application/json" }, { ...ok, "sec-fetch-site": "cross-site" }]) {
    await assert.rejects(readJsonBody(make(headers), "http://app.test"), (e) => e.status === 403);
  }
  await assert.rejects(readJsonBody(make({ ...ok, "content-type": "text/plain" }), "http://app.test"), (e) => e.status === 415);
  await assert.rejects(readJsonBody(make(ok, JSON.stringify({ notes: "x".repeat(70_000) })), "http://app.test"), (e) => e.status === 413);
  await assert.rejects(readJsonBody(make(ok, "[1]"), "http://app.test"), (e) => e.status === 400);
});

test("responses use the agreed envelope and private no-store caching", async () => {
  const ok = json({ a: null });
  assert.deepEqual(await ok.json(), { data: { a: null } });
  assert.match(ok.headers.get("cache-control"), /no-store/);
  assert.match(ok.headers.get("cache-control"), /private/);
  const err = errorResponse(new ApiError(403, "FORBIDDEN", "Akses tidak diizinkan."));
  assert.equal(err.status, 403);
  assert.deepEqual(await err.json(), { error: { code: "FORBIDDEN", message: "Akses tidak diizinkan." } });
  const hidden = errorResponse(new Error("password=secret at db"));
  assert.equal(hidden.status, 500);
  assert.doesNotMatch(await hidden.text(), /secret/);
});

test("schema refuses non-canonical data and duplicate tx processing", async () => {
  const db = await createTestDb();
  await assert.rejects(db.query("insert into profiles (wallet_address) values ('0xABC')"));
  const key = [11155111, "0x" + "1".repeat(40), "1"];
  const h = "0x" + "a".repeat(64);
  await db.query("insert into logbooks (chain_id, contract_address, entry_id, student_address, hash_version, title, title_hash, created_tx_hash) values ($1,$2,$3,$4,'text-v1','Judul',$5,$5)", [...key, ALICE, h]);
  const note = "insert into logbook_note_versions (chain_id, contract_address, entry_id, operation, hash_version, notes, notes_hash, session_date, draft_id, tx_hash, block_number) values ($1,$2,$3,'create','text-v1','n',$4,'1794416400','d',$4,1)";
  await db.query(note, [...key, h]);
  await assert.rejects(db.query(note, [...key, h]), /duplicate|unique/i);
  // Rejecting without feedback is impossible to store.
  await assert.rejects(db.query("insert into logbook_reviews (chain_id, contract_address, entry_id, reviewer_address, approve, hash_version, feedback, feedback_hash, expected_notes_hash, reviewed_notes_hash, draft_id, tx_hash, block_number) values ($1,$2,$3,$4,false,'text-v1',null,$5,$6,$6,'d',$6,1)",
    [...key, ALICE, "0x" + "0".repeat(64), h]));
});
