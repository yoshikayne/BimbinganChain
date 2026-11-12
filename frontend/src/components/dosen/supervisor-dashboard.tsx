"use client";
import { useState } from "react";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { useSupervisorDemo } from "@/providers/supervisor-demo-provider";
import { isDemo } from "@/lib/demo";

export function SupervisorDashboard() {
  const { students, entries } = useSupervisorDemo();
  const [query, setQuery] = useState("");
  const [onlyPending, setOnlyPending] = useState(false);
  const [page, setPage] = useState(1);
  const pending = entries.filter((entry) => !entry.isDeleted && entry.status === "Pending");
  const filtered = students.filter((student) => [student.name, student.studentNumber, student.address].some((value) => value?.toLowerCase().includes(query.toLowerCase())) && (!onlyPending || pending.some((entry) => entry.studentAddress === student.address)));
  const pages = Math.max(1, Math.ceil(filtered.length / 5));
  const currentPage = Math.min(page, pages);
  return <>
    <div className="page-heading"><p className="eyebrow">WORKSPACE DOSEN PEMBIMBING</p><h1>Arahkan ide.<br />Dampingi proses.</h1><p>Tinjau catatan dan berikan arahan untuk langkah berikutnya.</p></div>
    <div className="supervisor-overview"><div><span>Mahasiswa bimbingan</span><strong>{students.length}</strong></div><div><span>Logbook menunggu review</span><strong>{pending.length}</strong></div></div>
    <section aria-labelledby="students-heading"><div className="section-heading"><h2 id="students-heading">Mahasiswa bimbingan</h2><span>{filtered.length} hasil</span></div>
      <div className="filter-bar"><label className="field">Cari mahasiswa<input type="search" placeholder="Nama, NIM, atau alamat wallet…" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} /></label><label className="checkbox-field"><input type="checkbox" checked={onlyPending} onChange={(event) => { setOnlyPending(event.target.checked); setPage(1); }} />Ada logbook menunggu review</label></div>
      {filtered.length ? <div className="student-list">{filtered.slice((currentPage - 1) * 5, currentPage * 5).map((student) => {
        const items = entries.filter((entry) => entry.studentAddress === student.address && !entry.isDeleted);
        const approved = items.filter((entry) => entry.status === "Approved").length;
        const waiting = items.filter((entry) => entry.status === "Pending").length;
        return <article className="student-card" key={student.address}><span className="avatar" aria-hidden="true">{student.name ? student.name.split(" ").slice(0, 2).map((word) => word[0]).join("") : "?"}</span><div><p className="eyebrow">{student.studentNumber ?? "NIM belum tersedia"}</p><h3>{student.name ?? student.address}</h3><p>{student.thesisTitle ?? "Judul skripsi belum tersedia"}</p><p className="student-stat">{items.length ? `${approved}/${items.length} disetujui · ${waiting} menunggu review` : "Belum ada logbook"}</p></div><ButtonLink href={`/dosen/mahasiswa/${student.address}`} secondary>Lihat mahasiswa ↗<span className="sr-only"> {student.name ?? student.address}</span></ButtonLink></article>;
      })}</div> : <EmptyState title={isDemo ? "Tidak ada mahasiswa yang cocok" : "Data belum tersedia"} description={isDemo ? "Ubah pencarian atau nonaktifkan filter menunggu review." : "Daftar mahasiswa tersedia setelah integrasi wallet dan API."} />}
      {filtered.length > 0 && <div className="pagination"><span>Halaman {currentPage} dari {pages}</span><div><button className="button button-secondary" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>Sebelumnya</button><button className="button button-secondary" disabled={currentPage >= pages} onClick={() => setPage(currentPage + 1)}>Berikutnya</button></div></div>}
    </section>
  </>;
}
