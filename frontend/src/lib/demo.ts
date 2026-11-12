import type { LogbookPreview, StudentPreview } from "@/types/logbook";

// Development-only fixtures. These never represent a wallet, session, or API authorization.
export const isDemo = process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_DATA_MODE !== "live";

export function getDemoLogbooks(): LogbookPreview[] {
  if (!isDemo) return [];
  return [
    { id: "3", title: "Evaluasi rancangan sistem", sessionDate: "2026-11-12", status: "Pending", isDeleted: false },
    { id: "2", title: "Revisi rumusan masalah", sessionDate: "2026-11-09", status: "Rejected", isDeleted: false },
    { id: "1", title: "Diskusi topik penelitian", sessionDate: "2026-11-05", status: "Approved", isDeleted: false },
  ];
}

export function getDemoStudents(): StudentPreview[] {
  if (!isDemo) return [];
  return [{
    address: "0x0000000000000000000000000000000000000001",
    name: "Nadia Putri (contoh)",
    studentNumber: "2023001001",
    thesisTitle: "Integritas logbook bimbingan berbasis blockchain",
  }];
}
