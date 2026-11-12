"use client";
import { useState } from "react";
import Link from "next/link";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusBadge } from "@/components/ui/status-badge";
import { ProgressTracker } from "@/components/logbook/progress-tracker";
import { useSupervisorDemo } from "@/providers/supervisor-demo-provider";
import { formatSessionDate } from "@/lib/logbook-rules";

export function StudentOverview({ address }: { address: string }) {
  const { students, entries } = useSupervisorDemo();
  const [filter, setFilter] = useState("active");
  const [page, setPage] = useState(1);
  const student = students.find((item) => item.address.toLowerCase() === address.toLowerCase());
  if (!student) return <><ButtonLink href="/dosen" secondary>← Kembali ke daftar mahasiswa</ButtonLink><EmptyState title="Mahasiswa tidak tersedia" description="Alamat ini tidak ada dalam daftar mahasiswa bimbingan demo. Akses asli akan diperiksa oleh API dan kontrak." /></>;
  const items = entries.filter((entry) => entry.studentAddress === student.address);
  const filtered = items.filter((entry) => filter === "deleted" ? entry.isDeleted : !entry.isDeleted && (filter === "active" || entry.status === filter));
  const pages = Math.max(1, Math.ceil(filtered.length / 5));
  const currentPage = Math.min(page, pages);
  return <>
    <ButtonLink href="/dosen" secondary>← Kembali ke daftar mahasiswa</ButtonLink>
    <div className="page-heading"><p className="eyebrow">MAHASISWA BIMBINGAN · {student.studentNumber ?? "NIM BELUM TERSEDIA"}</p><h1 className="entry-title">{student.name ?? "Profil belum dilengkapi"}</h1><p>{student.thesisTitle ?? "Judul skripsi belum tersedia"}</p><p className="wallet-address">{student.address}</p></div>
    <ProgressTracker entries={items} />
    <section aria-labelledby="student-logbooks"><div className="section-heading"><h2 id="student-logbooks">Logbook mahasiswa</h2><label className="field">Tampilkan<select value={filter} onChange={(event) => { setFilter(event.target.value); setPage(1); }}><option value="active">Semua aktif</option><option value="Pending">Menunggu review</option><option value="Approved">Disetujui</option><option value="Rejected">Perlu revisi</option><option value="deleted">Dihapus</option></select></label></div>
      {filtered.length ? <div className="table-scroll"><table><thead><tr><th scope="col">Judul</th><th scope="col">Tanggal</th><th scope="col">Status</th><th scope="col">Aksi</th></tr></thead><tbody>{filtered.slice((currentPage - 1) * 5, currentPage * 5).map((entry) => <tr key={entry.id}><td><Link className="text-link" href={`/dosen/logbook/${entry.id}`}>{entry.title}</Link></td><td>{formatSessionDate(entry.sessionDate)}</td><td>{entry.isDeleted ? <span className="status status-deleted">Dihapus</span> : <StatusBadge status={entry.status} />}</td><td><Link className="text-link" href={`/dosen/logbook/${entry.id}`}>{entry.status === "Pending" && !entry.isDeleted ? "Review" : "Detail"}<span className="sr-only"> {entry.title}</span> ↗</Link></td></tr>)}</tbody></table></div> : <EmptyState title="Belum ada logbook untuk ditampilkan" description="Mahasiswa belum mengirim catatan atau tidak ada catatan sesuai filter." />}
      {filtered.length > 0 && <div className="pagination"><span>{filtered.length} hasil · Halaman {currentPage} dari {pages}</span><div><button className="button button-secondary" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>Sebelumnya</button><button className="button button-secondary" disabled={currentPage >= pages} onClick={() => setPage(currentPage + 1)}>Berikutnya</button></div></div>}
    </section>
  </>;
}
