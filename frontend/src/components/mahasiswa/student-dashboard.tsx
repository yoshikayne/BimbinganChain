"use client";

import { useState } from "react";
import Link from "next/link";
import { ButtonLink } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { useStudentDemo } from "@/providers/student-demo-provider";
import { formatSessionDate } from "@/lib/logbook-rules";
import { isDemo } from "@/lib/demo";

export function StudentDashboard() {
  const { entries } = useStudentDemo();
  const [filter, setFilter] = useState("active");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const active = entries.filter((entry) => !entry.isDeleted);
  const approved = active.filter((entry) => entry.status === "Approved").length;
  const percentage = active.length ? Math.round(approved / active.length * 100) : null;
  const filtered = entries.filter((entry) => (filter === "deleted" ? entry.isDeleted : !entry.isDeleted && (filter === "active" || entry.status === filter)) && entry.title.toLocaleLowerCase("id-ID").includes(query.toLocaleLowerCase("id-ID")));
  const pages = Math.max(1, Math.ceil(filtered.length / 5));
  const currentPage = Math.min(page, pages);
  const visible = filtered.slice((currentPage - 1) * 5, currentPage * 5);
  return <>
    <div className="page-heading heading-with-action"><div><p className="eyebrow">WORKSPACE MAHASISWA</p><h1>Catat langkah.<br />Lanjutkan proses.</h1><p>Kelola catatan dan tindak lanjuti hasil bimbinganmu.</p></div>{isDemo && <ButtonLink href="/mahasiswa/logbook/baru">+ Buat logbook</ButtonLink>}</div>
    <section className="progress-panel" aria-labelledby="progress-heading"><div><p className="eyebrow">RINGKASAN BIMBINGAN</p><h2 id="progress-heading">Persentase logbook disetujui</h2><p>{active.length ? `${approved} dari ${active.length} logbook aktif disetujui` : "Belum ada logbook"}</p></div><div className="progress-value">{percentage === null ? "—" : `${percentage}%`}</div>{percentage !== null && <progress aria-label="Persentase logbook disetujui" max={100} value={percentage} />}</section>
    <div className="summary-grid" aria-label="Ringkasan status">{(["Pending", "Approved", "Rejected"] as const).map((status) => <div className="summary-item" key={status}><StatusBadge status={status} /><strong>{active.filter((entry) => entry.status === status).length}</strong></div>)}</div>
    <section aria-labelledby="logbook-heading"><div className="section-heading"><h2 id="logbook-heading">Logbook bimbingan</h2><span>{active.length} logbook aktif</span></div>
      <div className="filter-bar"><label className="field">Cari judul<input type="search" value={query} placeholder="Cari catatan bimbingan…" onChange={(event) => { setQuery(event.target.value); setPage(1); }} /></label><label className="field">Tampilkan<select value={filter} onChange={(event) => { setFilter(event.target.value); setPage(1); }}><option value="active">Semua aktif</option><option value="Pending">Menunggu review</option><option value="Approved">Disetujui</option><option value="Rejected">Perlu revisi</option><option value="deleted">Dihapus</option></select></label></div>
      {visible.length ? <div className="table-scroll"><table><thead><tr><th scope="col">Judul bimbingan</th><th scope="col">Tanggal</th><th scope="col">Status</th><th scope="col">Aksi</th></tr></thead><tbody>{visible.map((entry) => <tr key={entry.id}><td><span className="entry-id">#{entry.id.padStart(2, "0")}</span><Link className="text-link" href={`/mahasiswa/logbook/${entry.id}`}>{entry.title}</Link></td><td>{formatSessionDate(entry.sessionDate)}</td><td>{entry.isDeleted ? <span className="status status-deleted">Dihapus</span> : <StatusBadge status={entry.status} />}</td><td><Link className="text-link" href={`/mahasiswa/logbook/${entry.id}`}>Detail<span className="sr-only"> {entry.title}</span> ↗</Link></td></tr>)}</tbody></table></div> : <EmptyState title={isDemo ? "Tidak ada logbook untuk ditampilkan" : "Data belum tersedia"} description={isDemo ? "Coba ubah pencarian atau filter, atau buat catatan bimbingan baru." : "Daftar logbook tersedia setelah integrasi wallet dan API."} />}
      {filtered.length > 0 && <div className="pagination"><span role="status">{filtered.length} hasil · Halaman {currentPage} dari {pages}</span><div><button className="button button-secondary" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>Sebelumnya</button><button className="button button-secondary" disabled={currentPage >= pages} onClick={() => setPage(currentPage + 1)}>Berikutnya</button></div></div>}
    </section>
  </>;
}
