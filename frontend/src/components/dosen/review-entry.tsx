"use client";
import { useState } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusBadge } from "@/components/ui/status-badge";
import { Modal } from "@/components/ui/modal";
import { useSupervisorDemo } from "@/providers/supervisor-demo-provider";
import { canReview, formatSessionDate, normalizeText, textLength, validateFeedback } from "@/lib/logbook-rules";
import { DEMO_SUPERVISOR } from "@/lib/supervisor-demo";

export function ReviewEntry({ id }: { id: string }) {
  const { students, entries, busy, review } = useSupervisorDemo();
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [decision, setDecision] = useState<boolean | null>(null);
  const entry = entries.find((item) => item.id === id);
  const student = entry && students.find((item) => item.address === entry.studentAddress);
  if (!entry || !student) return <><ButtonLink href="/dosen" secondary>← Kembali ke dashboard</ButtonLink><EmptyState title="Logbook tidak tersedia" description="Logbook tidak ditemukan dalam bimbingan demo. Akses sebenarnya akan diperiksa oleh API dan kontrak." /></>;
  const reviewable = canReview(entry, DEMO_SUPERVISOR, DEMO_SUPERVISOR);
  function prepare(approve: boolean) {
    const message = validateFeedback(feedback, approve);
    setError(message);
    if (message) { document.getElementById("review-feedback")?.focus(); return; }
    setDecision(approve);
  }
  async function confirm() {
    if (decision === null || busy) return;
    try { await review(id, decision, feedback); setDecision(null); setFeedback(""); setError(null); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Review gagal. Coba lagi."); }
  }
  return <>
    <ButtonLink href={`/dosen/mahasiswa/${student.address}`} secondary>← Kembali ke mahasiswa</ButtonLink>
    <div className="page-heading"><p className="eyebrow">LOGBOOK #{entry.id} · {student.name ?? "PROFIL BELUM LENGKAP"}</p><h1 className="entry-title">{entry.title}</h1><p>{formatSessionDate(entry.sessionDate)} · {entry.isDeleted ? <span className="status status-deleted">Dihapus</span> : <StatusBadge status={entry.status} />}</p></div>
    <article className="detail-panel"><h2>Catatan bimbingan</h2><p className="prose-text">{entry.notes}</p><p className="field-help">Data demo · integritas hash belum diverifikasi.</p></article>
    {reviewable ? <section className="review-panel" aria-labelledby="review-heading"><h2 id="review-heading">Review logbook</h2><p className="field-help">Feedback wajib saat menolak, opsional saat menyetujui. Keputusan hanya dapat diberikan satu kali untuk pengajuan ini.</p><label className="field" htmlFor="review-feedback">Feedback dosen<textarea id="review-feedback" rows={6} value={feedback} disabled={busy} aria-invalid={!!error} aria-describedby="feedback-help feedback-error" placeholder="Tuliskan arahan atau hal yang perlu diperbaiki…" onChange={(event) => { setFeedback(event.target.value); setError(null); }} /></label><span className="field-help" id="feedback-help">{textLength(feedback).toLocaleString("id-ID")}/5.000 karakter setelah normalisasi.</span>{error && <p id="feedback-error" className="form-error" role="alert">{error}</p>}<div className="form-actions"><Button disabled={busy} onClick={() => prepare(true)}>Setujui logbook</Button><Button className="button-danger" disabled={busy} onClick={() => prepare(false)}>Tolak & beri revisi</Button></div></section> : <section className="review-panel"><h2>Hasil review</h2><p className="info-note">{entry.isDeleted ? "Logbook sudah dihapus dan tidak dapat direview." : entry.status === "Approved" ? "Logbook telah disetujui dan tidak dapat direview ulang." : "Menunggu mahasiswa merevisi dan mengirim ulang sebelum dapat direview lagi."}</p>{entry.feedback && <p className="prose-text">{entry.feedback}</p>}{entry.reviewedAt && <p className="field-help">Direview pada {new Intl.DateTimeFormat("id-ID", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Jakarta" }).format(new Date(entry.reviewedAt))} WIB</p>}</section>}
    {decision !== null && <Modal title={decision ? "Setujui logbook ini?" : "Tolak dan minta revisi?"} busy={busy} onClose={() => setDecision(null)}><p><strong>{entry.title}</strong></p><p>{decision ? "Logbook yang disetujui akan terkunci dari edit/hapus mahasiswa." : "Mahasiswa dapat memperbaiki catatan dan mengirimkannya kembali."}</p><p className="prose-text confirmation-feedback">{normalizeText(feedback) || "Tanpa feedback tambahan."}</p>{error && <p className="form-error" role="alert">{error}</p>}<div className="form-actions"><Button className="button-secondary" disabled={busy} onClick={() => setDecision(null)}>Batal</Button><Button className={decision ? "" : "button-danger"} disabled={busy} onClick={confirm}>{busy ? "Memproses simulasi…" : decision ? "Ya, setujui (demo)" : "Ya, tolak (demo)"}</Button></div><p className="field-help">Simulasi lokal, tanpa transaksi atau biaya gas.</p></Modal>}
  </>;
}
