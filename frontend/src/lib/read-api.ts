import { ReadError } from "./read-errors.ts";
import type { Address, Deployment, Hash, LogbookContent, Profile, StudentPage, StudentProfile } from "../types/integration.ts";

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new ReadError("INVALID_RESPONSE", "Format data API tidak sesuai kesepakatan.");
  return value as Record<string, unknown>;
}
function string(value: unknown, max = 10_000): string {
  if (typeof value !== "string" || [...value].length > max) throw new ReadError("INVALID_RESPONSE", "Teks API tidak valid atau melebihi batas.");
  return value;
}
function nullable(value: unknown, max: number) { return value === null ? null : string(value, max); }
export function address(value: unknown): Address {
  if (typeof value !== "string" || !/^0x[\da-fA-F]{40}$/.test(value)) throw new ReadError("INVALID_ADDRESS", "Alamat wallet tidak valid.");
  return value as Address;
}
function hash(value: unknown): Hash {
  if (typeof value !== "string" || !/^0x[\da-fA-F]{64}$/.test(value)) throw new ReadError("INVALID_RESPONSE", "Format hash API tidak valid.");
  return value as Hash;
}
export function entryId(value: string): bigint {
  if (!/^[1-9]\d*$/.test(value) || value.length > 78 || BigInt(value) >= 2n ** 256n) throw new ReadError("INVALID_ID", "ID logbook tidak valid.");
  return BigInt(value);
}
export function parseContent(value: unknown): LogbookContent {
  const data = object(value);
  const id = string(data.entryId, 78); entryId(id);
  if (data.hashVersion !== "text-v1" || !Number.isSafeInteger(data.chainId) || Number(data.chainId) <= 0) throw new ReadError("INVALID_RESPONSE", "Versi hash atau chain API tidak didukung.");
  return { entryId: id, chainId: data.chainId as number, contractAddress: address(data.contractAddress), hashVersion: "text-v1",
    title: string(data.title, 150), notes: string(data.notes), feedback: nullable(data.feedback, 5_000),
    titleHash: hash(data.titleHash), notesHash: hash(data.notesHash), feedbackHash: data.feedbackHash === null ? null : hash(data.feedbackHash),
  };
}
function student(value: unknown): StudentProfile {
  const data = object(value);
  return { studentAddress: address(data.studentAddress), name: nullable(data.name, 200), studentNumber: nullable(data.studentNumber, 100), thesisTitle: nullable(data.thesisTitle, 500) };
}
export function parseStudentPage(value: unknown): StudentPage {
  const data = object(value);
  if (!Array.isArray(data.students) || data.students.length > 100) throw new ReadError("INVALID_RESPONSE", "Daftar mahasiswa API tidak valid.");
  const syncedAt = nullable(data.syncedAt, 100);
  if (syncedAt !== null && !Number.isFinite(Date.parse(syncedAt))) throw new ReadError("INVALID_RESPONSE", "Waktu sinkronisasi API tidak valid.");
  return { students: data.students.map(student), nextCursor: nullable(data.nextCursor, 500), syncedAt };
}
export function createReadApi(deployment: Deployment, request: typeof fetch = fetch) {
  async function get(path: string, signal?: AbortSignal): Promise<unknown> {
    const timeout = AbortSignal.timeout(15_000);
    const response = await request(path, { method: "GET", credentials: "same-origin", redirect: "error", cache: "no-store", signal: signal ? AbortSignal.any([signal, timeout]) : timeout, headers: { Accept: "application/json" } });
    if (response.status === 401) throw new ReadError("UNAUTHENTICATED", "Sesi berakhir atau belum login. Silakan login ulang.");
    if (response.status === 403) throw new ReadError("FORBIDDEN", "Kamu tidak memiliki akses ke data ini.");
    if (response.status === 404) throw new ReadError("NOT_FOUND", "Data off-chain belum tersedia.");
    if (!response.ok) throw new ReadError("API_UNAVAILABLE", "API belum tersedia atau sedang bermasalah.");
    try { return object(await response.json()).data; }
    catch (error) { if (error instanceof ReadError) throw error; throw new ReadError("INVALID_RESPONSE", "Respons API bukan JSON yang valid."); }
  }
  return {
    async me(signal?: AbortSignal): Promise<Profile> {
      const data = object(await get("/api/me", signal));
      return { walletAddress: address(data.walletAddress), name: nullable(data.name, 200), studentNumber: nullable(data.studentNumber, 100), thesisTitle: nullable(data.thesisTitle, 500) };
    },
    async student(wallet: Address, signal?: AbortSignal) {
      const profile = student(await get(`/api/students/${address(wallet)}`, signal));
      if (profile.studentAddress.toLowerCase() !== wallet.toLowerCase()) throw new ReadError("INVALID_RESPONSE", "Profil API tidak cocok dengan mahasiswa yang diminta.");
      return profile;
    },
    async students(cursor: string | null, signal?: AbortSignal) { return parseStudentPage(await get(`/api/supervisor/students${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`, signal)); },
    async content(id: bigint, signal?: AbortSignal): Promise<LogbookContent | null> {
      const query = new URLSearchParams({ chainId: deployment.chainId.toString(), contract: deployment.address });
      try { return parseContent(await get(`/api/logbooks/${entryId(id.toString())}?${query}`, signal)); }
      catch (error) { if (error instanceof ReadError && error.code === "NOT_FOUND") return null; throw error; }
    },
  };
}
export type ReadApi = ReturnType<typeof createReadApi>;
