// Shared HTTP helpers for the part 5 API (envelope, errors, no-store, CSRF).
// Response shape follows handoff §9: success = { data }, error = { error: { code, message } }.

export class ApiError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string) {
    super(message);
    this.name = "ApiError";
  }
}

export const badRequest = (message = "Permintaan tidak valid.", code = "BAD_REQUEST") => new ApiError(400, code, message);
export const unprocessable = (message: string, code = "INVALID_INPUT") => new ApiError(422, code, message);
export const unauthorized = () => new ApiError(401, "UNAUTHENTICATED", "Belum login atau sesi telah berakhir.");
export const forbidden = (message = "Akses tidak diizinkan.") => new ApiError(403, "FORBIDDEN", message);
export const notFound = (message = "Data tidak ditemukan.") => new ApiError(404, "NOT_FOUND", message);
export const conflict = (message: string, code = "CONFLICT") => new ApiError(409, code, message);

// Private data: never in a shared cache, and the response depends on the cookie.
const PRIVATE_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store, private, max-age=0",
  Vary: "Cookie",
  "X-Content-Type-Options": "nosniff",
};

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify({ data }), { status, headers: PRIVATE_HEADERS });
}

export function errorResponse(error: unknown): Response {
  if (error instanceof ApiError) {
    return new Response(JSON.stringify({ error: { code: error.code, message: error.message } }), { status: error.status, headers: PRIVATE_HEADERS });
  }
  // Do not leak stack traces, SQL or RPC URLs to the client.
  console.error("[api] unexpected error", error);
  return new Response(JSON.stringify({ error: { code: "INTERNAL", message: "Terjadi kesalahan pada server." } }), { status: 500, headers: PRIVATE_HEADERS });
}

export async function handle(run: () => Promise<Response>): Promise<Response> {
  try { return await run(); } catch (error) { return errorResponse(error); }
}

export const MAX_BODY_BYTES = 64 * 1024;

/**
 * CSRF + payload checks for state-changing requests.
 * - Origin must be present and equal to the configured app origin
 *   (or the request's own origin when APP_ORIGIN is not set, development only).
 * - Sec-Fetch-Site, when the browser sends it, must be same-origin.
 * - Content-Type must be JSON (blocks simple cross-site form posts).
 * - Body is capped before parsing.
 */
export async function readJsonBody(request: Request, appOrigin: string | null): Promise<Record<string, unknown>> {
  const origin = request.headers.get("origin");
  const expected = appOrigin ?? new URL(request.url).origin;
  if (!origin || origin !== expected) throw forbidden("Origin permintaan tidak diizinkan.");
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") throw forbidden("Permintaan lintas situs ditolak.");
  const type = request.headers.get("content-type") ?? "";
  if (!/^application\/json(\s*;|$)/i.test(type)) throw new ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "Gunakan Content-Type application/json.");
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY_BYTES) throw new ApiError(413, "PAYLOAD_TOO_LARGE", "Ukuran permintaan terlalu besar.");
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) throw new ApiError(413, "PAYLOAD_TOO_LARGE", "Ukuran permintaan terlalu besar.");
  let body: unknown;
  try { body = JSON.parse(text); } catch { throw badRequest("Body bukan JSON yang valid."); }
  if (!body || typeof body !== "object" || Array.isArray(body)) throw badRequest("Body harus berupa objek JSON.");
  return body as Record<string, unknown>;
}

// ---- small input validators (never trust browser types) ----
export const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;
export const HASH_RE = /^0x[0-9a-fA-F]{64}$/;
export const ENTRY_ID_RE = /^[1-9]\d{0,77}$/;

export function parseEntryId(value: unknown): string {
  if (typeof value !== "string" || !ENTRY_ID_RE.test(value) || BigInt(value) >= 2n ** 256n) throw badRequest("ID logbook tidak valid.", "INVALID_ID");
  return value;
}
export function parseAddress(value: unknown, label = "Alamat wallet"): `0x${string}` {
  if (typeof value !== "string" || !ADDRESS_RE.test(value)) throw badRequest(`${label} tidak valid.`, "INVALID_ADDRESS");
  return value.toLowerCase() as `0x${string}`;
}
export function parseHash(value: unknown, label = "Hash"): `0x${string}` {
  if (typeof value !== "string" || !HASH_RE.test(value)) throw badRequest(`${label} tidak valid.`, "INVALID_HASH");
  return value.toLowerCase() as `0x${string}`;
}
