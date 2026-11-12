"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, ButtonLink } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Modal } from "@/components/ui/modal";
import { LogbookForm } from "@/components/logbook/logbook-form";
import { useStudentDemo } from "@/providers/student-demo-provider";
import { canEdit, canDelete, formatSessionDate } from "@/lib/logbook-rules";
import { isDemo } from "@/lib/demo";

export function StudentEntry({ id, edit = false }: { id: string; edit?: boolean }) {
  const { entries, remove, busy } = useStudentDemo();
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const entry = entries.find((item) => item.id === id);
  if (!entry) return <><ButtonLink href="/mahasiswa" secondary>← Kembali ke dashboard</ButtonLink><EmptyState title={isDemo ? "Logbook tidak ditemukan" : "Integrasi belum tersedia"} description={isDemo ? "ID tidak tersedia dalam sesi demo. Data baru hilang setelah refresh atau keluar workspace." : "Detail tersedia setelah integrasi wallet dan API."} /></>;
  if (edit && !canEdit(entry)) return <><ButtonLink href={`/mahasiswa/logbook/${id}`} secondary>← Kembali ke detail</ButtonLink><EmptyState title="Logbook tidak dapat diedit" description={entry.isDeleted ? "Logbook ini sudah dihapus." : "Logbook yang sudah disetujui terkunci."} /></>;
  async function deleteEntry() {
    setFailure(null);
    try { await remove(id); setConfirm(false); router.push("/mahasiswa"); }
    catch (error) { setFailure(error instanceof Error ? error.message : "Soft-delete gagal. Coba lagi."); }
  }
  return <>
    <ButtonLink href="/mahasiswa" secondary>← Kembali ke dashboard</ButtonLink>
    <div className="page-heading"><p className="eyebrow">LOGBOOK #{entry.id} · {edit ? "EDIT CATATAN" : "DETAIL BIMBINGAN"}</p><h1 className="entry-title">{entry.title}</h1><p>{formatSessionDate(entry.sessionDate)} · {entry.isDeleted ? "Dihapus" : <StatusBadge status={entry.status} />}</p></div>
    {edit ? <LogbookForm entry={entry} /> : <>
      <div className="detail-grid"><article className="detail-panel"><h2>Catatan bimbingan</h2><p className="prose-text">{entry.notes}</p></article><aside className="detail-panel"><h2>Feedback dosen</h2>{entry.feedback ? <p className="prose-text">{entry.feedback}</p> : <p className="field-help">Belum ada feedback dosen.</p>}<p className="field-help">Data contoh · integritas hash belum diperiksa.</p></aside></div>
      <p className="info-note">{entry.isDeleted ? "Logbook sudah di-soft-delete. Catatan tetap dapat dilihat dalam demo dan tidak bisa diedit atau dikirim ulang." : entry.status === "Approved" ? "Logbook disetujui. Catatan dan tanggal terkunci, serta tidak dapat dihapus." : entry.status === "Rejected" ? "Revisi catatan sesuai feedback, lalu kirim ulang untuk review. Logbook Rejected belum dapat dihapus." : "Menunggu review dosen. Kamu masih bisa mengedit catatan/tanggal atau melakukan soft-delete."}</p>
      <div className="form-actions">{canEdit(entry) && <ButtonLink href={`/mahasiswa/logbook/${id}/edit`}>{entry.status === "Rejected" ? "Revisi & kirim ulang" : "Edit logbook"}</ButtonLink>}{canDelete(entry) && <Button className="button-danger" onClick={() => setConfirm(true)} disabled={busy}>Hapus logbook</Button>}</div>
      {entry.history.length > 0 && <section className="history"><h2>Riwayat versi demo</h2>{entry.history.map((version, index) => <details key={index}><summary>Versi {index + 1} · {version.status}</summary><p className="prose-text">{version.notes}</p>{version.feedback && <><h3>Feedback saat itu</h3><p className="prose-text">{version.feedback}</p></>}</details>)}</section>}
    </>}
    {confirm && <Modal title="Hapus logbook ini?" busy={busy} onClose={() => { setConfirm(false); setFailure(null); }}><p><strong>{entry.title}</strong> akan dipindahkan ke daftar dihapus. Soft-delete tidak menghapus riwayat blockchain.</p>{failure && <p className="form-error" role="alert">{failure}</p>}<div className="form-actions"><Button className="button-secondary" onClick={() => setConfirm(false)} disabled={busy} autoFocus>Batal</Button><Button className="button-danger" onClick={deleteEntry} disabled={busy}>{busy ? "Menghapus simulasi…" : "Ya, soft-delete (demo)"}</Button></div></Modal>}
  </>;
}
