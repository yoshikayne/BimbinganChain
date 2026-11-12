"use client";
import { createContext, useContext, useRef, useState, type ReactNode } from "react";
import { isDemo } from "@/lib/demo";
import { DEMO_SUPERVISOR, getSupervisorEntries, getSupervisorStudents } from "@/lib/supervisor-demo";
import { canReview, normalizeText, validateFeedback } from "@/lib/logbook-rules";
import type { StudentPreview, SupervisorLogbook } from "@/types/logbook";

interface SupervisorContext {
  students: StudentPreview[];
  entries: SupervisorLogbook[];
  busy: boolean;
  review: (id: string, approve: boolean, feedback: string) => Promise<void>;
}
const Context = createContext<SupervisorContext | null>(null);
export function SupervisorDemoProvider({ children }: { children: ReactNode }) {
  const [students] = useState(getSupervisorStudents);
  const [entries, setEntries] = useState(getSupervisorEntries);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const locked = useRef(false);
  async function review(id: string, approve: boolean, feedback: string) {
    if (!isDemo) throw new Error("Simulasi hanya tersedia pada development lokal.");
    if (locked.current) throw new Error("Tunggu review sebelumnya selesai.");
    locked.current = true; setBusy(true);
    try {
      const entry = entries.find((item) => item.id === id);
      const assigned = entry && students.some((student) => student.address.toLowerCase() === entry.studentAddress.toLowerCase());
      if (!entry || !canReview(entry, assigned ? DEMO_SUPERVISOR : undefined, DEMO_SUPERVISOR)) throw new Error("Logbook tidak tersedia untuk direview oleh dosen ini.");
      const error = validateFeedback(feedback, approve);
      if (error) throw new Error(error);
      await new Promise((resolve) => setTimeout(resolve, 450));
      setEntries((current) => current.map((item) => item.id === id ? { ...item,
        status: approve ? "Approved" : "Rejected", feedback: normalizeText(feedback) || null,
        reviewer: DEMO_SUPERVISOR, reviewedAt: new Date().toISOString(),
      } : item));
      setNotice(approve ? "Simulasi berhasil: logbook disetujui." : "Simulasi berhasil: logbook ditolak dengan feedback.");
    } finally { locked.current = false; setBusy(false); }
  }
  return <Context.Provider value={{ students, entries, busy, review }}>
    {isDemo && <p className="demo-session-note">Simulasi Dosen · Data terpisah dari demo Mahasiswa. Refresh atau keluar workspace mengembalikan data contoh; belum ada transaksi blockchain.</p>}
    {notice && <div className="toast" role="status"><span>{notice}</span><button type="button" aria-label="Tutup pemberitahuan" onClick={() => setNotice(null)}>×</button></div>}
    {children}
  </Context.Provider>;
}
export function useSupervisorDemo() {
  const context = useContext(Context);
  if (!context) throw new Error("SupervisorDemoProvider belum terpasang.");
  return context;
}
