# BimbinganChain — Backend bagian 5 (DB/API/Integrity)

Implementasi bagian 5 sesuai *Handoff Frontend Phase 1–8* (§6, §9, §10, §13). API berjalan
**same-origin** sebagai route handler Next.js di aplikasi `frontend/` yang sama, jadi client
bagian 3 (`read-api.ts`, `write-api.ts`) langsung bisa dipakai tanpa perubahan.

## Isi

| Path | Fungsi |
| --- | --- |
| `supabase/migrations/offchain_schema.sql` | Skema Postgres/Supabase |
| `src/server/session.ts` | `requireSession()` + helper `issueSession()`/`revokeSession()` untuk bagian 4 |
| `src/server/read-service.ts` | Logika 4 GET API |
| `src/server/draft-service.ts` | Draft + asosiasi/verifikasi transaksi |
| `src/server/assignment-index.ts` | Indexer `SupervisorAssigned` + `RoleGranted/RoleRevoked` (STUDENT_ROLE) |
| `src/server/chain.ts` | Pembaca kontrak read-only (viem), tanpa private key |
| `src/server/http.ts` | Envelope `{data}`/`{error}`, no-store, cek Origin/CSRF, limit body |
| `src/app/api/**/route.ts` | 6 endpoint (lihat bawah) |
| `tests/server/*.test.mjs` | Unit test + E2E dengan kontrak asli di chain lokal |

Normalisasi, hash text-v1, batas teks, aturan tanggal dan aturan status **memakai helper yang
sama** dengan frontend (`src/lib/logbook-rules.ts`, `src/lib/content-integrity.ts`). ABI dan
alamat dibaca dari `abi/` dan `deployments/` di root lewat `src/lib/contracts.ts`.

## Endpoint

| Method & path | Otorisasi (dicek di server, per request) |
| --- | --- |
| `GET /api/me` | Sesi valid |
| `GET /api/students/:address` | Mahasiswa itu sendiri, atau dosen yang `supervisorOf(student)` saat ini |
| `GET /api/supervisor/students?cursor=` | `SUPERVISOR_ROLE`; daftar dari indeks assignment, maks 100/halaman |
| `GET /api/logbooks/:entryId?chainId=&contract=` | Pemilik entry, atau dosen assigned saat ini |
| `POST /api/logbook-drafts` | create/update/delete: `STUDENT_ROLE` + pemilik + status; review: dosen assigned + Pending aktif |
| `POST /api/logbook-drafts/:draftId/transaction` | Pemilik draft; tx diverifikasi mandiri |

Bentuk request/response persis mengikuti handoff §9–§10. Ringkasan perilaku penting:

- Semua respons privat: `Cache-Control: no-store, private` dan `Vary: Cookie`.
- 401 = belum login/sesi berakhir; 403 = tidak berhak; 404 = teks off-chain belum ada;
  400/422 = input salah; 409 = status berubah (mis. logbook sudah Approved, catatan berubah
  sebelum review, judul tidak cocok); 5xx tidak pernah diam-diam jadi data kosong.
- POST wajib `Origin` = `APP_ORIGIN`, `Content-Type: application/json`, body ≤ 64 KB.
- Server **selalu menghitung ulang hash**; hash dari browser hanya dibandingkan.
- GET logbook mengembalikan versi teks yang hash-nya cocok dengan state on-chain saat ini,
  bukan draft terbaru. Status/role tidak pernah diambil dari DB.
- Asosiasi transaksi idempotent: aman dipanggil sebelum receipt (`202 pending`), sesudah
  konfirmasi, dan diulang. Server memeriksa sender, kontrak, value 0, calldata, receipt sukses,
  2 konfirmasi, serta event dan hash-nya. `entryId` create diambil dari `EntryCreated`.
  Hash pengganti (speed-up) hanya diterima jika hash lama belum pernah masuk blok.
- Riwayat tidak dihapus: setiap versi catatan dan setiap review (termasuk feedback lama)
  tetap tersimpan. Review juga mencatat `reviewed_notes_hash`, yaitu hash catatan yang
  benar-benar direview pada blok transaksi (lihat risiko §13 handoff).

## Kontrak sesi dengan bagian 4 (usulan, perlu disepakati)

Route SIWE (nonce, verify, logout) adalah bagian 4. Agar API bagian 5 bisa memverifikasi sesi:

1. Setelah signature SIWE valid, route verify memanggil
   `issueSession(db, SIWE_SESSION_SECRET, address, 11155111)` lalu memasang
   `Set-Cookie: sessionCookie(token, secure)`.
2. Logout memanggil `revokeSession(db, session.id)` + `clearSessionCookie(secure)`.
3. Cookie: `bc_session`, HttpOnly, SameSite=Lax, Secure di production, 8 jam. Isinya JWT HS256
   (alamat, chainId, id sesi). Role tidak disimpan di sesi.
4. Untuk `ReadWalletState.sessionKey` di frontend, bagian 4 bisa memakai id sesi atau
   waktu login; jangan memakai token.

Jika bagian 4 memakai mekanisme lain, cukup ganti isi `requireSession()`; route bagian 5 tidak
perlu diubah.

## Menjalankan

1. Buat project Supabase, buka SQL Editor, jalankan file migration di atas sekali.
2. Salin `.env.example` ke `.env.local`, isi bagian *Part 5 backend*:
   `DATABASE_URL`, `SIWE_SESSION_SECRET`, `APP_ORIGIN`, `CONTRACT_DEPLOY_BLOCK` (dari bagian 2).
   Opsional: `SEPOLIA_RPC_URL` server (boleh berisi API key, tidak terlihat browser).
3. `npm --prefix frontend run dev`.

Profil mahasiswa (nama, NIM, judul skripsi) untuk sementara diisi lewat SQL, contoh:

```sql
insert into profiles (wallet_address, name, student_number, thesis_title)
values (lower('0xALAMAT_WALLET'), 'Nadia', '2602001234', 'Judul skripsi');
```

## Pengujian

```bash
npm --prefix frontend run test:server
```

Tanpa variabel tambahan, yang berjalan unit test (sesi, CSRF, envelope, constraint skema).
E2E berjalan bila `E2E_RPC_URL` (node lokal dengan chainId 11155111) dan `E2E_ARTIFACT`
(hasil compile `BimbinganChain`, berisi `abi` + `bytecode`) diisi. E2E men-deploy kontrak,
memberi role, lalu menjalankan **client frontend bagian 3 apa adanya** (`createTransactionController`,
`createWriteGateway`, `createDraftApi`, `createReadApi`, `createReadService`) terhadap API ini.

## Keputusan yang masih terbuka

| Hal | Status sekarang |
| --- | --- |
| Akses Viewer ke teks off-chain | Ditolak (403) sampai tim memutuskan |
| Route/format SIWE | Usulan di atas; menunggu bagian 4 |
| Pengisian profil | Lewat SQL; endpoint/Admin belum ada (bagian 4 atau tambahan bagian 5) |
| Reorg setelah tersinkron | Tampilan aman karena teks dipilih berdasarkan hash on-chain; belum ada job pembersihan |
| Draft tanpa hash, kedaluwarsa | Draft tanpa tx kedaluwarsa 24 jam; belum ada job pemantau otomatis |
| Review vs edit bersamaan | Dicatat lewat `reviewed_notes_hash`; jaminan atomic tetap butuh perubahan kontrak |
