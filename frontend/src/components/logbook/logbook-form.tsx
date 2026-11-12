"use client";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button, ButtonLink } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useStudentDemo } from "@/providers/student-demo-provider";
import { jakartaToday, normalizeText, textLength, TEXT_LIMITS, validateLogbook, type FormErrors } from "@/lib/logbook-rules";
import type { StudentLogbook } from "@/types/logbook";

export function LogbookForm({ entry }: { entry?: StudentLogbook }) {
  const router = useRouter();
  const { save, busy } = useStudentDemo();
  const [title, setTitle] = useState(entry?.title ?? "");
  const [notes, setNotes] = useState(entry?.notes ?? "");
  const [date, setDate] = useState(entry?.sessionDate ?? "");
  const [errors, setErrors] = useState<FormErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const back = entry ? `/mahasiswa/logbook/${entry.id}` : "/mahasiswa";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    const input = { title, notes, sessionDate: date };
    const nextErrors = validateLogbook(input, jakartaToday());
    setErrors(nextErrors); setFailure(null);
    if (Object.keys(nextErrors).length) { document.getElementById(Object.keys(nextErrors)[0])?.focus(); return; }
    try { const id = await save(input, entry?.id); router.push(`/mahasiswa/logbook/${id}`); }
    catch (error) { setFailure(error instanceof Error ? error.message : "Simulasi gagal. Coba lagi."); }
  }
  return <>
    <form className="logbook-form" onSubmit={submit} noValidate aria-busy={busy}>
      {failure && <p className="form-error" role="alert">{failure}</p>}
      {Object.keys(errors).length > 0 && <p className="form-error" role="alert">Periksa kembali kolom yang ditandai.</p>}
      <fieldset disabled={busy}>
        <label className="field" htmlFor="title">Judul bimbingan *<input id="title" required value={title} readOnly={!!entry} aria-invalid={!!errors.title} aria-describedby="title-help title-error" onChange={(event) => { setTitle(event.target.value); setDirty(true); }} /><span id="title-help" className="field-help">{entry ? "Judul dikunci setelah logbook dibuat." : "Judul singkat yang menggambarkan diskusi."} {textLength(title)}/{TEXT_LIMITS.title}</span><span className="form-error" id="title-error">{errors.title}</span></label>
        <label className="field date-field" htmlFor="sessionDate">Tanggal bimbingan (WIB) *<input id="sessionDate" type="date" required min="1970-01-02" max={jakartaToday()} value={date} aria-invalid={!!errors.sessionDate} aria-describedby="date-help date-error" onChange={(event) => { setDate(event.target.value); setDirty(true); }} /><span className="field-help" id="date-help">Pilih hari ini atau sebelumnya, sesuai waktu Jakarta.</span><span className="form-error" id="date-error">{errors.sessionDate}</span></label>
        <label className="field" htmlFor="notes">Catatan bimbingan *<textarea id="notes" rows={10} required value={notes} placeholder="Tuliskan topik, hasil diskusi, dan rencana tindak lanjut…" aria-invalid={!!errors.notes} aria-describedby="notes-help notes-error" onChange={(event) => { setNotes(event.target.value); setDirty(true); }} /><span className="field-help" id="notes-help">Teks biasa · {textLength(notes).toLocaleString("id-ID")}/{TEXT_LIMITS.notes.toLocaleString("id-ID")} karakter setelah normalisasi.</span><span className="form-error" id="notes-error">{errors.notes}</span></label>
      </fieldset>
      {entry?.status === "Rejected" && <p className="info-note">Kirim ulang mengubah status menjadi Pending. Feedback sebelumnya tetap tersedia dalam riwayat demo.</p>}
      {normalizeText(notes) && <details className="text-preview"><summary>Pratinjau catatan setelah normalisasi</summary><p className="prose-text">{normalizeText(notes)}</p></details>}
      <div className="form-actions"><Button type="submit" disabled={busy}>{busy ? "Menyimpan simulasi…" : entry ? "Simpan & kirim ulang (demo)" : "Buat logbook (demo)"}</Button><Button type="button" className="button-secondary" disabled={busy} onClick={() => dirty ? setCancelOpen(true) : router.push(back)}>Batal</Button></div>
      <p className="field-help">Simulasi tidak membuka wallet, menyimpan ke database, atau mengirim transaksi.</p>
    </form>
    {cancelOpen && <Modal title="Batalkan perubahan?" onClose={() => setCancelOpen(false)}><p>Perubahan form yang belum disimpan akan hilang.</p><div className="form-actions"><Button className="button-secondary" onClick={() => setCancelOpen(false)}>Lanjut mengisi</Button><ButtonLink href={back}>Buang perubahan</ButtonLink></div></Modal>}
  </>;
}
