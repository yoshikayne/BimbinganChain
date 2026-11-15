import { isAddressEqual, recoverMessageAddress } from "viem";
import { createSiweMessage, generateSiweNonce, parseSiweMessage, validateSiweMessage } from "viem/siwe";
import { ApiError, badRequest, forbidden, unauthorized } from "./http.ts";
import type { Queryable } from "./db.ts";
import type { Address } from "../types/integration.ts";

/**
 * Sign-In with Ethereum (EIP-4361) verification, part 4.
 * Output of verifySiwe() is a verified wallet address; the caller then calls
 * issueSession() from session.ts (part 5). No role is stored in the session.
 *
 * Checks: single-use nonce with expiry, domain + URI origin, chain id, version,
 * issuedAt/expirationTime window, canonical message form, EOA signature.
 */

export const NONCE_TTL_SECONDS = 5 * 60;
export const MAX_MESSAGE_LENGTH = 2048;
const MAX_LIVE_NONCES = 5000;
const MAX_MESSAGE_LIFETIME_MS = 10 * 60 * 1000;
const CLOCK_SKEW_MS = 60 * 1000;
const SIGNATURE_RE = /^0x[0-9a-fA-F]{130}$/;

export async function createNonce(db: Queryable, now: Date) {
  await db.query("delete from siwe_nonces where expires_at <= $1", [now]);
  const [{ count }] = await db.query<{ count: string | number }>("select count(*) as count from siwe_nonces");
  if (Number(count) >= MAX_LIVE_NONCES) throw new ApiError(429, "TOO_MANY_REQUESTS", "Terlalu banyak permintaan login. Coba lagi sebentar.");
  const nonce = generateSiweNonce();
  const expiresAt = new Date(now.getTime() + NONCE_TTL_SECONDS * 1000);
  await db.query("insert into siwe_nonces (nonce, created_at, expires_at) values ($1, $2, $3)", [nonce, now, expiresAt]);
  return { nonce, expiresAt };
}

/** Atomically deletes the nonce; true only the first time and only before expiry. */
async function consumeNonce(db: Queryable, nonce: string, now: Date) {
  const rows = await db.query("delete from siwe_nonces where nonce = $1 and expires_at > $2 returning nonce", [nonce, now]);
  return rows.length === 1;
}

export interface SiweExpectation {
  /** Host (with port) the message must be bound to, e.g. "bimbinganchain.vercel.app". */
  domain: string;
  /** Origin the message URI must match, e.g. "https://bimbinganchain.vercel.app". */
  origin: string;
  chainId: number;
}

export function expectationFor(request: Request, appOrigin: string | null, chainId: number): SiweExpectation {
  const origin = appOrigin ?? new URL(request.url).origin;
  return { domain: new URL(origin).host, origin, chainId };
}

export async function verifySiwe(
  db: Queryable, input: { message: unknown; signature: unknown }, expected: SiweExpectation, now: Date,
): Promise<Address> {
  const { message, signature } = input;
  if (typeof message !== "string" || message.length === 0 || message.length > MAX_MESSAGE_LENGTH) throw badRequest("Pesan SIWE tidak valid.", "INVALID_SIWE");
  if (typeof signature !== "string" || !SIGNATURE_RE.test(signature)) throw badRequest("Signature tidak valid.", "INVALID_SIGNATURE");

  const fields = parseSiweMessage(message);
  const { address, nonce, issuedAt, expirationTime, notBefore } = fields;
  if (!address || !nonce || !fields.uri || !fields.domain) throw badRequest("Pesan SIWE tidak lengkap.", "INVALID_SIWE");
  if (fields.version !== "1") throw badRequest("Versi SIWE tidak didukung.", "INVALID_SIWE");
  if (fields.chainId !== expected.chainId) throw forbidden("Jaringan tidak sesuai. Gunakan Sepolia.");
  if (fields.domain !== expected.domain) throw forbidden("Domain pesan tidak sesuai.");
  let uriOrigin: string;
  try { uriOrigin = new URL(fields.uri).origin; } catch { throw badRequest("URI pesan tidak valid.", "INVALID_SIWE"); }
  if (uriOrigin !== expected.origin) throw forbidden("URI pesan tidak sesuai.");

  // Message must carry a bounded lifetime.
  if (!issuedAt || !expirationTime) throw badRequest("Pesan harus memiliki issuedAt dan expirationTime.", "INVALID_SIWE");
  const issued = issuedAt.getTime();
  const expires = expirationTime.getTime();
  if (Number.isNaN(issued) || Number.isNaN(expires)) throw badRequest("Waktu pesan tidak valid.", "INVALID_SIWE");
  if (issued > now.getTime() + CLOCK_SKEW_MS) throw unauthorized();
  if (expires - issued > MAX_MESSAGE_LIFETIME_MS) throw badRequest("Masa berlaku pesan terlalu panjang.", "INVALID_SIWE");
  if (notBefore && notBefore.getTime() > now.getTime()) throw unauthorized();
  if (!validateSiweMessage({ message: fields as never, domain: expected.domain, nonce, time: now })) throw unauthorized();

  // Signed text must be exactly the canonical rendering of the parsed fields.
  let canonical: string;
  try { canonical = createSiweMessage(fields as never); } catch { throw badRequest("Pesan SIWE tidak valid.", "INVALID_SIWE"); }
  if (canonical !== message) throw badRequest("Format pesan SIWE tidak kanonik.", "INVALID_SIWE");

  // Burn the nonce before the (cheap) signature check: a replay can never succeed twice.
  if (!(await consumeNonce(db, nonce, now))) throw unauthorized();

  let signer: Address;
  try { signer = (await recoverMessageAddress({ message, signature: signature as `0x${string}` })) as Address; } catch { throw unauthorized(); }
  if (!isAddressEqual(signer, address)) throw unauthorized();
  return signer.toLowerCase() as Address;
}
