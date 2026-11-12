"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useLogbookTransaction } from "@/providers/transaction-provider";
import { canDelete, canEdit, jakartaToday, textLength } from "@/lib/logbook-rules";
import { prepareWrite } from "@/lib/write-plan";
import { readErrorMessage } from "@/lib/read-errors";
import type { ReadEntry } from "@/types/integration";
import type { WriteIntent } from "@/types/transactions";

export function LiveWriteActions({ role, entry, mode }: { role: "student" | "supervisor"; entry?: ReadEntry; mode: "create" | "update" | "detail" }) {
  const { controller, unavailable, busy, blocked, state } = useLogbookTransaction();
  const router = useRouter();
  const [title, setTitle] = useState(entry?.content.title.value ?? "");
  const [notes, setNotes] = useState(entry?.content.notes.value ?? "");
  const [date, setDate] = useState(entry ? jakartaToday(new Date(Number(entry.chain.sessionDate) * 1000)) : "");
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<WriteIntent | null>(null);
  const submitted = useRef(false);
  useEffect(() => {
    if (submitted.current && state.phase === "success") {
      submitted.current = false;
      if (state.pending?.operation === "create" && state.pending.entryId) router.push(`/mahasiswa/logbook/${state.pending.entryId}`);
    }
  }, [state.phase, state.pending, router]);
  const view = entry ? { status: (["Pending", "Approved", "Rejected"] as const)[entry.chain.status], isDeleted: entry.chain.isDeleted } : null;
  const verified = entry?.content.title.integrity === "verified" && entry?.content.notes.integrity === "verified";
  if (unavailable || !controller) return <p className="info-note">{unavailable ?? "Provider transaksi belum tersedia."}</p>;
  const disabled = busy || blocked;
  function prepare(intent: WriteIntent) {
    try { prepareWrite(intent); setError(null); setConfirmation(intent); }
    catch (error) { setError(readErrorMessage(error)); }
  }
  async function send() {
    if (!confirmation || !controller || disabled) return;
    const intent = confirmation; setConfirmation(null); submitted.current = true;
    try { await controller.execute(intent); }
    catch (error) { setError(readErrorMessage(error)); }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    prepare(mode === "update" && entry ? { operation: "update", entryId: entry.chain.id.toString(), title, notes, sessionDate: date } : { operation: "create", title, notes, sessionDate: date });
  }
  const editor = role === "student" && (mode === "create" || mode === "update");
  if (mode === "update" && (!view || !canEdit(view) || !verified)) return <p className="info-note">Edit tidak tersedia: status terkunci atau teks belum lolos pemeriksaan integritas.</p>;
  return <section className="review-panel" aria-label="Aksi transaksi logbook">
    {error && <p className="form-error" role="alert">{error}</p>}
    {editor && <form className="logbook-form" onSubmit={submit} noValidate><h2>{mode === "create" ? "Buat logbook" : "Edit dan kirim ulang"}</h2><fieldset disabled={disabled}><label className="field">Judul bimbingan<input value={title} readOnly={mode === "update"} onChange={(event) => setTitle(event.target.value)} required /><span className="field-help">{textLength(title)}/150 karakter. Judul dikunci setelah dibuat.</span></label><label className="field date-field">Tanggal bimbingan (WIB)<input type="date" min="1970-01-02" max={jakartaToday()} value={date} onChange={(event) => setDate(event.target.value)} required /></label><label className="field">Catatan bimbingan<textarea rows={8} value={notes} onChange={(event) => setNotes(event.target.value)} required /><span className="field-help">{textLength(notes).toLocaleString("id-ID")}/10.000 karakter.</span></label></fieldset><Button type="submit" disabled={disabled}>Tinjau {mode === "create" ? "logbook baru" : "perubahan"}</Button></form>}
    {role === "student" && mode === "detail" && entry && view && <div className="form-actions">{canEdit(view) && verified && <Link className="button" href={`/mahasiswa/logbook/${entry.chain.id}/edit`}>Edit logbook</Link>}{canDelete(view) && <Button className="button-danger" disabled={disabled} onClick={() => prepare({ operation: "delete", entryId: entry.chain.id.toString() })}>Soft-delete logbook</Button>}</div>}
    {role === "supervisor" && entry && !entry.chain.isDeleted && entry.chain.status === 0 && (verified ? <><h2>Review logbook</h2><label className="field">Feedback dosen<textarea rows={6} value={feedback} disabled={disabled} onChange={(event) => setFeedback(event.target.value)} /><span className="field-help">{textLength(feedback).toLocaleString("id-ID")}/5.000 karakter. Wajib untuk reject.</span></label><div className="form-actions"><Button disabled={disabled} onClick={() => prepare({ operation: "review", entryId: entry.chain.id.toString(), approve: true, feedback, expectedNotesHash: entry.chain.notesHash })}>Setujui logbook</Button><Button className="button-danger" disabled={disabled} onClick={() => prepare({ operation: "review", entryId: entry.chain.id.toString(), approve: false, feedback, expectedNotesHash: entry.chain.notesHash })}>Tolak & beri revisi</Button></div></> : <p className="info-note">Review diblokir sampai judul dan catatan cocok dengan hash on-chain.</p>)}
    {confirmation && <Modal title="Konfirmasi transaksi Sepolia" onClose={() => setConfirmation(null)}><p>Aksi: <strong>{({ create: "Buat logbook", update: "Edit dan kirim ulang", delete: "Soft-delete logbook", review: confirmation.operation === "review" && confirmation.approve ? "Setujui logbook" : "Tolak logbook" })[confirmation.operation]}</strong></p><p>Wallet akan meminta persetujuan. Transaksi memakai gas ETH testnet Sepolia. Periksa kembali akun, jaringan, dan detail di wallet.</p><p className="field-help">Teks disimpan sebagai draft terlebih dahulu. Keberhasilan hanya ditampilkan setelah konfirmasi kontrak dan sinkronisasi API.</p><div className="form-actions"><Button className="button-secondary" onClick={() => setConfirmation(null)}>Batal</Button><Button disabled={disabled} onClick={send}>Lanjutkan ke wallet</Button></div></Modal>}
  </section>;
}
