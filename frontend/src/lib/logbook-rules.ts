export const TEXT_LIMITS = { title: 150, notes: 10_000, feedback: 5_000 } as const;
export function normalizeText(value: string) { return value.normalize("NFC").replace(/\r\n?/g, "\n").trim(); }
export function textLength(value: string) { return [...normalizeText(value)].length; }
export function jakartaToday(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const get = (type: string) => parts.find((part) => part.type === type)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}
export function formatSessionDate(value: string) {
  return new Intl.DateTimeFormat("id-ID", { dateStyle: "long", timeZone: "Asia/Jakarta" }).format(new Date(`${value}T00:00:00+07:00`));
}
export interface LogbookInput { title: string; notes: string; sessionDate: string }
export type FormErrors = Partial<Record<keyof LogbookInput, string>>;
export function validateLogbook(input: LogbookInput, today: string): FormErrors {
  const errors: FormErrors = {};
  for (const field of ["title", "notes"] as const) {
    const label = field === "title" ? "Judul" : "Catatan";
    if (!textLength(input[field])) errors[field] = `${label} wajib diisi.`;
    else if (textLength(input[field]) > TEXT_LIMITS[field]) errors[field] = `${label} maksimal ${TEXT_LIMITS[field].toLocaleString("id-ID")} karakter.`;
  }
  const date = input.sessionDate;
  const parsed = new Date(`${date}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) errors.sessionDate = "Pilih tanggal bimbingan yang valid.";
  else if (date <= "1970-01-01" || date > today) errors.sessionDate = "Pilih tanggal setelah 1 Januari 1970 sampai hari ini (WIB).";
  return errors;
}
export function canEdit(entry: { status: string; isDeleted: boolean }) { return !entry.isDeleted && (entry.status === "Pending" || entry.status === "Rejected"); }
export function canDelete(entry: { status: string; isDeleted: boolean }) { return !entry.isDeleted && entry.status === "Pending"; }

export function canReview(entry: { status: string; isDeleted: boolean }, assignedSupervisor: string | undefined, reviewer: string) {
  return entry.status === "Pending" && !entry.isDeleted && !!assignedSupervisor && assignedSupervisor.toLowerCase() === reviewer.toLowerCase();
}

export function validateFeedback(feedback: string, approve: boolean): string | null {
  if (!approve && textLength(feedback) === 0) return "Feedback wajib diisi untuk menolak logbook.";
  if (textLength(feedback) > TEXT_LIMITS.feedback) return "Feedback maksimal 5.000 karakter.";
  return null;
}
