import { verifyContent } from "./content-integrity.ts";
import { ReadError } from "./read-errors.ts";
import type { ReadApi } from "./read-api.ts";
import type { Address, ChainReader, Deployment, ReadEntry, StudentProfile } from "../types/integration.ts";

export function createReadService(chain: ChainReader, api: ReadApi, deployment: Deployment) {
  const check = (signal?: AbortSignal) => signal?.throwIfAborted();
  async function requireRole(viewer: Address, role: "student" | "supervisor", block: bigint, signal?: AbortSignal) {
    check(signal);
    if (!await chain.hasRole(role === "student" ? "STUDENT_ROLE" : "SUPERVISOR_ROLE", viewer, block)) throw new ReadError("FORBIDDEN", "Wallet tidak memiliki role yang dibutuhkan pada kontrak.");
    check(signal);
  }
  async function attach(entry: Awaited<ReturnType<ChainReader["entry"]>>, signal?: AbortSignal): Promise<ReadEntry> {
    check(signal); return verifyContent(entry, await api.content(entry.id, signal), deployment);
  }
  return {
    async entry(id: bigint, viewer: Address, role: "student" | "supervisor", signal?: AbortSignal) {
      const block = await chain.snapshot(); check(signal);
      await requireRole(viewer, role, block, signal);
      const entry = await chain.entry(id, block); check(signal);
      if (role === "student" ? entry.student.toLowerCase() !== viewer.toLowerCase() : (await chain.supervisorOf(entry.student, block)).toLowerCase() !== viewer.toLowerCase()) throw new ReadError("FORBIDDEN", "Logbook tidak termasuk akses pengguna ini.");
      return attach(entry, signal);
    },
    async studentEntries(student: Address, viewer: Address, role: "student" | "supervisor", signal?: AbortSignal) {
      const block = await chain.snapshot(); check(signal);
      await requireRole(viewer, role, block, signal);
      if (role === "student" ? student.toLowerCase() !== viewer.toLowerCase() : (await chain.supervisorOf(student, block)).toLowerCase() !== viewer.toLowerCase()) throw new ReadError("FORBIDDEN", "Mahasiswa tidak termasuk akses pengguna ini.");
      const items: ReadEntry[] = [];
      const seen = new Set<string>();
      for (let page = 0; page < 100; page++) {
        check(signal);
        const entries = await chain.studentPage(student, BigInt(page * 50), 50n, block);
        if (entries.length > 50) throw new ReadError("INVALID_CHAIN_DATA", "Ukuran halaman kontrak tidak konsisten.");
        for (const entry of entries) {
          if (entry.student.toLowerCase() !== student.toLowerCase() || seen.has(entry.id.toString())) throw new ReadError("INVALID_CHAIN_DATA", "Daftar kontrak tidak konsisten.");
          seen.add(entry.id.toString());
        }
        for (let i = 0; i < entries.length; i += 5) items.push(...await Promise.all(entries.slice(i, i + 5).map((entry) => attach(entry, signal))));
        // Deleted entries count toward the raw page; never stop on an empty filtered page.
        if (entries.length < 50) return { entries: items, blockNumber: block };
      }
      throw new ReadError("TOO_MANY_ENTRIES", "Data terlalu banyak untuk dimuat sekaligus. Diperlukan pagination backend sebelum menghitung progres lengkap.");
    },
    async students(viewer: Address, signal?: AbortSignal) {
      const block = await chain.snapshot(); check(signal);
      await requireRole(viewer, "supervisor", block, signal);
      const result: StudentProfile[] = [];
      const cursors = new Set<string>();
      const seen = new Set<string>();
      let cursor: string | null = null;
      let syncedAt: string | null = null;
      for (let page = 0; page < 100; page++) {
        check(signal);
        const response = await api.students(cursor, signal);
        syncedAt = response.syncedAt;
        for (const student of response.students) {
          check(signal);
          const key = student.studentAddress.toLowerCase();
          if (!seen.has(key) && (await chain.supervisorOf(student.studentAddress, block)).toLowerCase() === viewer.toLowerCase()) { seen.add(key); result.push(student); }
        }
        if (response.nextCursor === null) return { students: result, syncedAt, blockNumber: block };
        if (cursors.has(response.nextCursor)) throw new ReadError("INVALID_RESPONSE", "Pagination API berulang. Coba lagi setelah API diperbaiki.");
        cursors.add(response.nextCursor); cursor = response.nextCursor;
      }
      throw new ReadError("TOO_MANY_STUDENTS", "Daftar mahasiswa belum dapat dimuat lengkap.");
    },
  };
}
export type ReadService = ReturnType<typeof createReadService>;
