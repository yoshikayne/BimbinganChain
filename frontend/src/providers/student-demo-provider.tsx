"use client";

import { createContext, useContext, useRef, useState, type ReactNode } from "react";
import { getDemoLogbooks, isDemo } from "@/lib/demo";
import { canDelete, canEdit, jakartaToday, normalizeText, validateLogbook, type LogbookInput } from "@/lib/logbook-rules";
import type { StudentLogbook } from "@/types/logbook";

function initialEntries(): StudentLogbook[] {
  return getDemoLogbooks().map((entry) => ({ ...entry,
    notes: entry.status === "Approved" ? "Mendiskusikan topik penelitian dan ruang lingkup sistem. Tahap berikutnya adalah menyusun rumusan masalah." : entry.status === "Rejected" ? "Merumuskan masalah integritas catatan bimbingan dan menentukan batasan penelitian." : "Membahas rancangan alur mahasiswa dan dosen, pembagian data off-chain, serta pencatatan persetujuan pada smart contract.",
    feedback: entry.status === "Rejected" ? "Perjelas indikator masalah dan tambahkan referensi pendukung sebelum dikirim ulang." : entry.status === "Approved" ? "Topik dapat dilanjutkan. Susun rumusan masalah untuk pertemuan berikutnya." : null,
    history: [],
  }));
}
interface DemoContext {
  entries: StudentLogbook[]; busy: boolean;
  save: (input: LogbookInput, id?: string) => Promise<string>;
  remove: (id: string) => Promise<void>;
}
const Context = createContext<DemoContext | null>(null);
export function StudentDemoProvider({ children }: { children: ReactNode }) {
  const [entries, setEntries] = useState(initialEntries);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const locked = useRef(false);
  async function run<T,>(action: () => T): Promise<T> {
    if (!isDemo) throw new Error("Simulasi hanya tersedia dalam development lokal.");
    if (locked.current) throw new Error("Tunggu simulasi sebelumnya selesai.");
    locked.current = true; setBusy(true);
    try { await new Promise((resolve) => setTimeout(resolve, 450)); return action(); }
    finally { locked.current = false; setBusy(false); }
  }
  function save(input: LogbookInput, id?: string) {
    return run(() => {
      const errors = validateLogbook(input, jakartaToday());
      if (Object.keys(errors).length) throw new Error(Object.values(errors)[0]);
      const existing = id ? entries.find((entry) => entry.id === id) : undefined;
      if (id && (!existing || !canEdit(existing))) throw new Error("Logbook ini tidak dapat diedit.");
      if (existing && normalizeText(input.title) !== existing.title) throw new Error("Judul tidak dapat diubah setelah dibuat.");
      const newId = existing?.id ?? (entries.reduce((max, entry) => BigInt(entry.id) > max ? BigInt(entry.id) : max, 0n) + 1n).toString();
      const saved: StudentLogbook = { id: newId, title: existing?.title ?? normalizeText(input.title), notes: normalizeText(input.notes), sessionDate: input.sessionDate, status: "Pending", feedback: null, isDeleted: false,
        history: existing ? [...existing.history, { notes: existing.notes, feedback: existing.feedback, status: existing.status }] : [] };
      setEntries((current) => existing ? current.map((entry) => entry.id === id ? saved : entry) : [saved, ...current]);
      setNotice(existing ? "Simulasi tersimpan. Logbook kembali menunggu review." : "Logbook demo dibuat dan berstatus menunggu review.");
      return newId;
    });
  }
  function remove(id: string) {
    return run(() => {
      const existing = entries.find((entry) => entry.id === id);
      if (!existing || !canDelete(existing)) throw new Error("Hanya logbook Pending yang aktif dapat dihapus.");
      setEntries((current) => current.map((entry) => entry.id === id ? { ...entry, isDeleted: true } : entry));
      setNotice("Soft-delete demo berhasil. Catatan dipindahkan ke daftar dihapus.");
    });
  }
  return <Context.Provider value={{ entries, busy, save, remove }}>
    {isDemo && <p className="demo-session-note">Simulasi UI · Perubahan hanya tersimpan selama workspace Mahasiswa terbuka. Refresh atau keluar workspace mengembalikan data contoh.</p>}
    {notice && <div className="toast" role="status"><span>{notice}</span><button type="button" aria-label="Tutup pemberitahuan" onClick={() => setNotice(null)}>×</button></div>}
    {children}
  </Context.Provider>;
}
export function useStudentDemo() {
  const context = useContext(Context);
  if (!context) throw new Error("StudentDemoProvider belum terpasang.");
  return context;
}
