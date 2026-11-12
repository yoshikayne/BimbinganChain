import type { LogbookPreview } from "@/types/logbook";
export function ProgressTracker({ entries }: { entries: LogbookPreview[] }) {
  const active = entries.filter((entry) => !entry.isDeleted);
  const approved = active.filter((entry) => entry.status === "Approved").length;
  const percentage = active.length ? Math.round(approved / active.length * 100) : null;
  return <section className="progress-panel" aria-label="Progres logbook mahasiswa"><div><p className="eyebrow">RINGKASAN BIMBINGAN</p><h2>Persentase logbook disetujui</h2><p>{active.length ? `${approved} dari ${active.length} logbook aktif disetujui` : "Belum ada logbook"}</p></div><div className="progress-value">{percentage === null ? "—" : `${percentage}%`}</div>{percentage !== null && <progress aria-label="Persentase logbook disetujui" max={100} value={percentage} />}</section>;
}
