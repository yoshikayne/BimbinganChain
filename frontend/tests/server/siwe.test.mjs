// Part 4: SIWE verification, nonce handling and auth routes (no chain, no network).
import assert from "node:assert/strict";
import test from "node:test";
import { privateKeyToAccount } from "viem/accounts";
import { createSiweMessage } from "viem/siwe";
import { createTestDb } from "./helpers/pglite.mjs";
import { createNonce, verifySiwe, expectationFor } from "../../.test-build/server/frontend/src/server/siwe.js";
import { requireSession } from "../../.test-build/server/frontend/src/server/session.js";
import { setApiContextForTests } from "../../.test-build/server/frontend/src/server/context.js";
import { POST as verifyRoute } from "../../.test-build/server/frontend/src/app/api/auth/verify/route.js";
import { POST as logoutRoute } from "../../.test-build/server/frontend/src/app/api/auth/logout/route.js";
import { GET as nonceRoute } from "../../.test-build/server/frontend/src/app/api/auth/nonce/route.js";
import { GET as sessionRoute } from "../../.test-build/server/frontend/src/app/api/auth/session/route.js";

const ORIGIN = "http://app.test";
const CHAIN = 11155111;
const SECRET = "s".repeat(40);
const account = privateKeyToAccount("0x" + "11".repeat(32));
const other = privateKeyToAccount("0x" + "22".repeat(32));
const NOW = new Date("2026-11-13T10:00:00Z");
const expected = expectationFor(new Request(`${ORIGIN}/x`), ORIGIN, CHAIN);

async function signed(nonce, overrides = {}, signer = account) {
  const message = createSiweMessage({
    address: account.address, chainId: CHAIN, domain: "app.test", uri: ORIGIN, version: "1", nonce,
    statement: "Masuk ke BimbinganChain.", issuedAt: NOW, expirationTime: new Date(NOW.getTime() + 5 * 60_000), ...overrides,
  });
  return { message, signature: await signer.signMessage({ message }) };
}
const status = async (promise) => promise.then(() => 0, (e) => e.status ?? -1);

test("verify: valid message returns the lowercase signer address", async () => {
  const db = await createTestDb();
  const { nonce } = await createNonce(db, NOW);
  assert.equal(await verifySiwe(db, await signed(nonce), expected, NOW), account.address.toLowerCase());
});

test("verify: nonce is single use (replay rejected)", async () => {
  const db = await createTestDb();
  const { nonce } = await createNonce(db, NOW);
  const input = await signed(nonce);
  await verifySiwe(db, input, expected, NOW);
  assert.equal(await status(verifySiwe(db, input, expected, NOW)), 401);
});

test("verify: unknown, expired and tampered nonce are rejected", async () => {
  const db = await createTestDb();
  assert.equal(await status(verifySiwe(db, await signed("a".repeat(32)), expected, NOW)), 401);
  const { nonce } = await createNonce(db, NOW);
  const later = new Date(NOW.getTime() + 6 * 60_000);
  assert.equal(await status(verifySiwe(db, await signed(nonce, { expirationTime: new Date(later.getTime() + 60_000) }), expected, later)), 401);
});

test("verify: wrong signer, wrong domain, uri, chain, and bad signature shape", async () => {
  const db = await createTestDb();
  let { nonce } = await createNonce(db, NOW);
  assert.equal(await status(verifySiwe(db, await signed(nonce, {}, other), expected, NOW)), 401); // signed by another key
  ({ nonce } = await createNonce(db, NOW));
  assert.equal(await status(verifySiwe(db, await signed(nonce, { domain: "evil.test" }), expected, NOW)), 403);
  ({ nonce } = await createNonce(db, NOW));
  assert.equal(await status(verifySiwe(db, await signed(nonce, { uri: "http://evil.test" }), expected, NOW)), 403);
  ({ nonce } = await createNonce(db, NOW));
  assert.equal(await status(verifySiwe(db, await signed(nonce, { chainId: 1 }), expected, NOW)), 403);
  ({ nonce } = await createNonce(db, NOW));
  const input = await signed(nonce);
  assert.equal(await status(verifySiwe(db, { ...input, signature: "0x1234" }, expected, NOW)), 400);
  assert.equal(await status(verifySiwe(db, { message: 5, signature: input.signature }, expected, NOW)), 400);
});

test("verify: message without expiry or with a long lifetime is rejected", async () => {
  const db = await createTestDb();
  let { nonce } = await createNonce(db, NOW);
  assert.equal(await status(verifySiwe(db, await signed(nonce, { expirationTime: undefined }), expected, NOW)), 400);
  ({ nonce } = await createNonce(db, NOW));
  assert.equal(await status(verifySiwe(db, await signed(nonce, { expirationTime: new Date(NOW.getTime() + 24 * 3600_000) }), expected, NOW)), 400);
});

function context(db) {
  return { db, chain: {}, deployment: { chainId: CHAIN, address: "0x1fA71D70C8AC40C87CaFba6D0eba4C8E3eAf55B1" }, abi: [], sessionSecret: SECRET, appOrigin: ORIGIN, deployBlock: null, logBlockRange: 5000n, confirmations: 2, draftTtlSeconds: 60, now: () => new Date() };
}
const post = (path, body, headers = {}) => new Request(`${ORIGIN}${path}`, { method: "POST", headers: { origin: ORIGIN, "content-type": "application/json", ...headers }, body: JSON.stringify(body) });

test("routes: nonce -> verify sets HttpOnly cookie -> session -> logout revokes", async () => {
  const db = await createTestDb();
  setApiContextForTests(context(db));
  try {
    const nonceRes = await nonceRoute();
    assert.equal(nonceRes.status, 200);
    assert.match(nonceRes.headers.get("cache-control"), /no-store/);
    const { nonce } = (await nonceRes.json()).data;
    const now = new Date();
    const message = createSiweMessage({ address: account.address, chainId: CHAIN, domain: "app.test", uri: ORIGIN, version: "1", nonce, issuedAt: now, expirationTime: new Date(now.getTime() + 60_000) });
    const signature = await account.signMessage({ message });

    // CSRF: missing / foreign Origin rejected before anything else.
    assert.equal((await verifyRoute(post("/api/auth/verify", { message, signature }, { origin: "http://evil.test" }))).status, 403);

    const ok = await verifyRoute(post("/api/auth/verify", { message, signature }));
    assert.equal(ok.status, 200);
    const cookie = ok.headers.get("set-cookie");
    assert.match(cookie, /bc_session=/); assert.match(cookie, /HttpOnly/); assert.match(cookie, /SameSite=Lax/);
    assert.doesNotMatch(JSON.stringify(await ok.clone().json()), /bc_session|eyJ/); // token never in the body
    const cookieHeader = cookie.split(";")[0];

    const me = await sessionRoute(new Request(`${ORIGIN}/api/auth/session`, { headers: { cookie: cookieHeader } }));
    assert.equal(me.status, 200);
    assert.equal((await me.json()).data.address, account.address.toLowerCase());
    assert.equal((await sessionRoute(new Request(`${ORIGIN}/api/auth/session`))).status, 401);

    // Replaying the same signed message fails (nonce consumed).
    assert.equal((await verifyRoute(post("/api/auth/verify", { message, signature }))).status, 401);

    const out = await logoutRoute(post("/api/auth/logout", {}, { cookie: cookieHeader }));
    assert.equal(out.status, 200);
    assert.match(out.headers.get("set-cookie"), /Max-Age=0/);
    assert.equal((await sessionRoute(new Request(`${ORIGIN}/api/auth/session`, { headers: { cookie: cookieHeader } }))).status, 401);
    await assert.rejects(requireSession(new Request(ORIGIN, { headers: { cookie: cookieHeader } }), { db, sessionSecret: SECRET, chainId: CHAIN, now: () => new Date() }));
  } finally { setApiContextForTests(null); }
});
