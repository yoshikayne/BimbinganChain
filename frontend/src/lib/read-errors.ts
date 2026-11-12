export class ReadError extends Error {
  constructor(public readonly code: string, message: string) { super(message); this.name = "ReadError"; }
}
export function readErrorMessage(error: unknown): string {
  return error instanceof ReadError ? error.message : "Pembacaan data gagal. Periksa koneksi lalu coba lagi.";
}
