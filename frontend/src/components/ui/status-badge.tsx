import type { LogbookStatus } from "@/types/logbook";

const labels: Record<LogbookStatus, string> = {
  Pending: "Menunggu review", Approved: "Disetujui", Rejected: "Perlu revisi",
};

export function StatusBadge({ status }: { status: LogbookStatus }) {
  return <span className={`status status-${status.toLowerCase()}`}>{labels[status]}</span>;
}
