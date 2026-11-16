import type { Address } from "@/types/integration";

// Same-origin client for the part 4 auth routes. Cookies are HttpOnly: JS never sees the token.
export interface SessionInfo { address: Address; chainId: number; sessionKey: string }

async function call(path: string, init: RequestInit = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    return await fetch(path, { ...init, credentials: "same-origin", cache: "no-store", redirect: "error", signal: controller.signal });
  } finally { clearTimeout(timer); }
}
async function parse(response: Response) {
  try { return (await response.json()) as { data?: unknown; error?: { message?: string } }; } catch { return {}; }
}

export async function fetchNonce(): Promise<string> {
  const response = await call("/api/auth/nonce");
  const body = await parse(response);
  const nonce = (body.data as { nonce?: unknown } | undefined)?.nonce;
  if (!response.ok || typeof nonce !== "string") throw new Error(body.error?.message ?? "Gagal mengambil nonce login.");
  return nonce;
}

export async function verifySignedMessage(message: string, signature: string): Promise<SessionInfo> {
  const response = await call("/api/auth/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message, signature }) });
  const body = await parse(response);
  if (!response.ok) throw new Error(body.error?.message ?? "Verifikasi login gagal.");
  return readSession(body.data);
}

/** null when there is no valid session (401). Other failures throw. */
export async function fetchSession(): Promise<SessionInfo | null> {
  const response = await call("/api/auth/session");
  if (response.status === 401) return null;
  const body = await parse(response);
  if (!response.ok) throw new Error(body.error?.message ?? "Gagal membaca sesi.");
  return readSession(body.data);
}

export async function logoutRequest(): Promise<void> {
  await call("/api/auth/logout", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
}

function readSession(value: unknown): SessionInfo {
  const data = value as Partial<SessionInfo> | undefined;
  if (!data || typeof data.address !== "string" || typeof data.sessionKey !== "string" || typeof data.chainId !== "number" || !/^0x[0-9a-fA-F]{40}$/.test(data.address)) {
    throw new Error("Respons sesi tidak valid.");
  }
  return { address: data.address.toLowerCase() as Address, chainId: data.chainId, sessionKey: data.sessionKey };
}
