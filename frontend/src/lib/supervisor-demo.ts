import { getDemoLogbooks, getDemoStudents, isDemo } from "@/lib/demo";
import type { StudentPreview, SupervisorLogbook } from "@/types/logbook";

// These addresses are fixtures, never wallet/session identities or proof of on-chain roles.
export const DEMO_SUPERVISOR = "0x0000000000000000000000000000000000000010" as const;
export function getSupervisorStudents(): StudentPreview[] {
  if (!isDemo) return [];
  return [...getDemoStudents(),
    { address: "0x0000000000000000000000000000000000000002", name: "Raka Pratama (contoh)", studentNumber: "2023001002", thesisTitle: "Verifikasi dokumen akademik dengan smart contract" },
    { address: "0x0000000000000000000000000000000000000003", name: null, studentNumber: null, thesisTitle: null },
  ];
}
export function getSupervisorEntries(): SupervisorLogbook[] {
  if (!isDemo) return [];
  const students = getSupervisorStudents();
  const base = getDemoLogbooks().map((entry): SupervisorLogbook => ({ ...entry,
    studentAddress: students[0].address,
    notes: entry.status === "Pending" ? "Membahas alur mahasiswa dan dosen, pembagian data off-chain, serta pencatatan persetujuan pada kontrak." : entry.status === "Rejected" ? "Merumuskan masalah integritas catatan bimbingan dan batasan penelitian." : "Mendiskusikan topik penelitian dan ruang lingkup sistem.",
    feedback: entry.status === "Rejected" ? "Perjelas indikator masalah dan tambahkan referensi pendukung." : entry.status === "Approved" ? "Topik dapat dilanjutkan." : null,
    history: [], reviewer: entry.status === "Pending" ? null : DEMO_SUPERVISOR,
    reviewedAt: entry.status === "Pending" ? null : `${entry.sessionDate}T10:00:00+07:00`,
  }));
  return [...base,
    { id: "4", studentAddress: students[1].address, title: "Rancangan verifikasi dokumen", sessionDate: "2026-11-11", status: "Pending", isDeleted: false, notes: "Menyusun diagram proses penerbitan dan pemeriksaan dokumen akademik.", feedback: null, history: [], reviewer: null, reviewedAt: null },
    { id: "5", studentAddress: students[0].address, title: "Catatan diskusi awal (dihapus)", sessionDate: "2026-11-01", status: "Pending", isDeleted: true, notes: "Catatan contoh yang sudah di-soft-delete oleh mahasiswa.", feedback: null, history: [], reviewer: null, reviewedAt: null },
  ];
}
