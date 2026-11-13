import { SignJWT, jwtVerify } from "jose";
import { unauthorized } from "./http.ts";
import type { Db, Queryable } from "./db.ts";
import type { Address } from "../types/integration.ts";

/**
 * Server session shared by part 4 (SIWE) and part 5 (data API).
 *
 * KONTRAK DENGAN BAGIAN 4 (usulan, lihat docs bagian 5):
 * - Route SIWE milik bagian 4 memverifikasi pesan EIP-4361 (nonce sekali pakai,
 *   domain/URI/chain, expiry, signature), lalu memanggil issueSession() dan
 *   memasang cookie dari sessionCookie(). Logout memanggil revokeSession().
 * - Semua route data bagian 5 memanggil requireSession(request).
 * - Cookie HttpOnly berisi JWT HS256 yang hanya membawa id sesi, alamat dan chain.
 *   Role TIDAK disimpan di sesi; role selalu dibaca dari kontrak per request.
 * - Baris auth_sessions membuat logout/invalidasi berlaku segera.
 */

export const SESSION_COOKIE = "bc_session";
export const SESSION_TTL_SECONDS = 8 * 60 * 60;
const ISSUER = "bimbinganchain";
const AUDIENCE = "bimbinganchain-api";

export interface Session {
  id: string;
  address: Address; // lowercase
  chainId: number;
}

const key = (secret: string) => {
  if (secret.length < 32) throw new Error("SIWE_SESSION_SECRET must be at least 32 characters");
  return new TextEncoder().encode(secret);
};

function randomId() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return Buffer.from(bytes).toString("base64url");
}

/** For part 4: call only after a fully verified SIWE signature. */
export async function issueSession(db: Queryable, secret: string, address: Address, chainId: number, now = new Date()) {
  const id = randomId();
  const expires = new Date(now.getTime() + SESSION_TTL_SECONDS * 1000);
  const wallet = address.toLowerCase() as Address;
  await db.query("insert into auth_sessions (id, wallet_address, chain_id, created_at, expires_at) values ($1, $2, $3, $4, $5)", [id, wallet, chainId, now, expires]);
  const token = await new SignJWT({ chainId, sid: id })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(wallet).setIssuer(ISSUER).setAudience(AUDIENCE)
    .setIssuedAt(Math.floor(now.getTime() / 1000)).setExpirationTime(Math.floor(expires.getTime() / 1000))
    .sign(key(secret));
  return { token, session: { id, address: wallet, chainId } satisfies Session, expiresAt: expires };
}

/** For part 4 logout. */
export async function revokeSession(db: Queryable, sessionId: string) {
  await db.query("update auth_sessions set revoked_at = now() where id = $1 and revoked_at is null", [sessionId]);
}

export function sessionCookie(token: string, secure: boolean) {
  return [`${SESSION_COOKIE}=${token}`, "Path=/", "HttpOnly", "SameSite=Lax", `Max-Age=${SESSION_TTL_SECONDS}`, secure ? "Secure" : ""].filter(Boolean).join("; ");
}
export function clearSessionCookie(secure: boolean) {
  return [`${SESSION_COOKIE}=`, "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=0", secure ? "Secure" : ""].filter(Boolean).join("; ");
}

function readCookie(request: Request, name: string) {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index > 0 && part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return null;
}

/** Throws 401 unless the cookie holds a valid, unexpired, unrevoked session for this chain. */
export async function requireSession(request: Request, deps: { db: Db; sessionSecret: string; chainId: number; now: () => Date }): Promise<Session> {
  const token = readCookie(request, SESSION_COOKIE);
  if (!token || token.length > 2048) throw unauthorized();
  let payload: Record<string, unknown>;
  try {
    ({ payload } = await jwtVerify(token, key(deps.sessionSecret), { algorithms: ["HS256"], issuer: ISSUER, audience: AUDIENCE, currentDate: deps.now() }));
  } catch { throw unauthorized(); }
  const { sub, sid, chainId } = payload;
  if (typeof sub !== "string" || !/^0x[0-9a-f]{40}$/.test(sub) || typeof sid !== "string" || chainId !== deps.chainId) throw unauthorized();
  const rows = await deps.db.query<{ wallet_address: string; chain_id: number }>(
    "select wallet_address, chain_id from auth_sessions where id = $1 and revoked_at is null and expires_at > $2", [sid, deps.now()]);
  const row = rows[0];
  if (!row || row.wallet_address !== sub || Number(row.chain_id) !== deps.chainId) throw unauthorized();
  return { id: sid, address: sub as Address, chainId: deps.chainId };
}
