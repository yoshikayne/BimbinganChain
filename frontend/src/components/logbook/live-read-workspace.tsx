"use client";
import Link from "next/link";
import { useEffect } from "react";
import { useParams, usePathname } from "next/navigation";
import { useLogbookRead } from "@/hooks/use-logbook-read";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { ProgressTracker } from "@/components/logbook/progress-tracker";
import type { VerifiedField } from "@/types/integration";
import { LiveWriteActions } from "@/components/logbook/live-write-actions";
import { TransactionStatus } from "@/components/logbook/transaction-status";
import { useLogbookTransaction } from "@/providers/transaction-provider";

function ContentField({ field, empty }: { field: VerifiedField; empty: string }) {
  if (field.integrity === "missing") return <p className="info-note">Teks off-chain belum tersedia.</p>;
  if (field.integrity === "mismatch") return <p className="form-error" role="alert">Integritas tidak cocok. Teks disembunyikan karena hash atau identitas record berbeda dari data on-chain.</p>;
  return <p className="prose-text">{field.value || empty}</p>;
}
export function LiveReadWorkspace({ role }: { role: "student" | "supervisor" }) {
  const params = useParams<{ address?: string; id?: string }>();
  const pathname = usePathname();
  const resource = useLogbookRead(role, params.address, params.id);
  const { state: transaction } = useLogbookTransaction();
  useEffect(() => { if (transaction.phase === "success") resource.refresh(); }, [transaction.phase, transaction.pending?.txHash, resource.refresh]);
  const writingRoute = pathname.endsWith("/baru") || pathname.endsWith("/edit");
  const base = role === "student" ? "/mahasiswa" : "/dosen";
  return <>
    <div className="page-heading"><p className="eyebrow">DATA ASLI · SEPOLIA</p><h1 className="entry-title">{role === "student" ? "Logbook mahasiswa" : "Bimbingan dosen"}</h1><p>Data status dari kontrak, teks dari API dengan pemeriksaan hash text-v1.</p></div>
    <div className="form-actions"><Link className="button button-secondary" href={base}>Ke dashboard</Link><Button onClick={resource.refresh}>Muat ulang data</Button></div>
    <TransactionStatus />
    {role === "student" && !writingRoute && !params.id && resource.state === "success" && <Link className="button" href="/mahasiswa/logbook/baru">+ Buat logbook</Link>}
    {role === "student" && pathname.endsWith("/baru") && resource.state === "success" && <LiveWriteActions role={role} mode="create" />}
    {resource.data?.kind === "entry" && <LiveWriteActions key={`${params.id}:${writingRoute}`} role={role} entry={resource.data.entry} mode={pathname.endsWith("/edit") ? "update" : "detail"} />}
    {resource.state === "unavailable" && <p className="info-note" role="status">{resource.error} Mode ini tidak memakai data demo.</p>}
    {resource.state === "loading" && <p role="status">Memuat data kontrak dan API…</p>}
    {resource.state === "error" && <p className="form-error" role="alert">{resource.error}</p>}
    {resource.data?.kind === "students" && <section className="read-results"><h2>Mahasiswa bimbingan</h2><p className="field-help">Sinkronisasi API: {resource.data.syncedAt ?? "belum tersedia"} · Snapshot blok {resource.data.blockNumber.toString()}</p>{!resource.data.students.length && <p>Belum ada mahasiswa bimbingan yang ditemukan pada snapshot ini.</p>}{resource.data.students.map((student) => <article className="student-card" key={student.studentAddress}><div><h3>{student.name ?? student.studentAddress}</h3><p>{student.thesisTitle ?? "Judul belum tersedia"}</p></div><Link className="button button-secondary" href={`/dosen/mahasiswa/${student.studentAddress}`}>Lihat logbook</Link></article>)}</section>}
    {resource.data?.kind === "entries" && <section className="read-results"><ProgressTracker entries={resource.data.entries.map(({ chain }) => ({ id: chain.id.toString(), title: "", sessionDate: "", status: (["Pending", "Approved", "Rejected"] as const)[chain.status], isDeleted: chain.isDeleted }))} /><h2>Logbook</h2><p className="field-help">Snapshot blok {resource.data.blockNumber.toString()} · Termasuk soft-deleted, yang tidak dihitung dalam progres.</p>{!resource.data.entries.length && <p>Belum ada logbook.</p>}{resource.data.entries.map(({ chain, content }) => <article className="student-card" key={chain.id.toString()}><div><h3>{content.title.integrity === "verified" ? content.title.value : `Logbook #${chain.id} — judul ${content.title.integrity === "missing" ? "belum tersedia" : "tidak cocok"}`}</h3><p>{chain.isDeleted ? "Dihapus" : <StatusBadge status={(["Pending", "Approved", "Rejected"] as const)[chain.status]} />}</p></div><Link className="button button-secondary" href={`${base}/logbook/${chain.id}`}>Detail</Link></article>)}</section>}
    {resource.data?.kind === "entry" && <section className="read-results"><h2>Logbook #{resource.data.entry.chain.id.toString()}</h2><p>{resource.data.entry.chain.isDeleted ? "Dihapus" : <StatusBadge status={(["Pending", "Approved", "Rejected"] as const)[resource.data.entry.chain.status]} />}</p><div className="detail-panel"><h3>Judul</h3><ContentField field={resource.data.entry.content.title} empty="Judul kosong" /><h3>Catatan</h3><ContentField field={resource.data.entry.content.notes} empty="Catatan kosong" /><h3>Feedback</h3><ContentField field={resource.data.entry.content.feedback} empty="Belum ada feedback" /></div></section>}
  </>;
}
