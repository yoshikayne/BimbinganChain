# BimbinganChain

Aplikasi logbook bimbingan akademik berbasis Ethereum Sepolia untuk mahasiswa, dosen pembimbing, admin, dan viewer.

## Menjalankan secara lokal

Siapkan Node.js minimal 20.9, npm, MetaMask, dan wallet pengujian dengan ETH Sepolia. Jalankan perintah dari root repository.

1. Install dependency:

   ```bash
   npm --prefix frontend ci --ignore-scripts
   ```

2. Salin `frontend/.env.example` menjadi `frontend/.env.local`, lalu isi sesuai komentar pada file example. Gunakan `NEXT_PUBLIC_DATA_MODE=live` untuk integrasi asli.
3. Buat database Supabase/PostgreSQL **terpisah untuk pengujian**, lalu jalankan SQL berikut secara berurutan:
   - `frontend/supabase/migrations/offchain_schema.sql`
   - `frontend/supabase/migrations/siwe_nonces.sql`
4. Minta admin kontrak memberikan role pada alamat publik wallet pengujian dan menghubungkan mahasiswa dengan dosen pembimbing. Kontrak Sepolia yang tercantum pada konfigurasi dapat dipakai tanpa deployment ulang.
5. Jalankan aplikasi:

   ```bash
   npm --prefix frontend run dev
   ```

Buka **http://127.0.0.1:3000** sesuai `APP_ORIGIN`. Restart server setelah mengubah environment. Mode `demo` hanya untuk pratinjau UI mahasiswa/dosen dengan data contoh sementara.

## Login

Klik **Hubungkan wallet**, pilih jaringan **Ethereum Sepolia**, lalu klik **Masuk dengan Ethereum** dan tandatangani pesan login. Menu mengikuti role wallet. Saat berganti akun, login kembali dengan akun tersebut.

## Penggunaan

| Pengguna | Alur utama |
| --- | --- |
| Mahasiswa | Buka Mahasiswa → buat logbook → isi judul, tanggal, dan catatan → tinjau → konfirmasi di wallet. Buka Detail untuk melihat status, mengedit, atau soft-delete jika tersedia. |
| Dosen pembimbing | Buka Dosen pembimbing → pilih mahasiswa → buka logbook → isi feedback → setujui atau tolak → konfirmasi di wallet. Feedback wajib untuk penolakan. |
| Admin | Buka Admin untuk memberikan/mencabut role dan menghubungkan mahasiswa ke dosen. Setiap perubahan memerlukan konfirmasi wallet. |
| Viewer | Buka Viewer untuk melihat ringkasan logbook on-chain tanpa mengubah data. |

Logbook Pending dapat diedit atau soft-delete. Logbook Rejected dapat diperbaiki dan dikirim ulang. Logbook Approved tidak dapat diedit atau dihapus. Judul dikunci setelah pembuatan. Progres dihitung dari logbook Approved dibanding seluruh logbook aktif.

Tunggu konfirmasi transaksi dan sinkronisasi aplikasi sebelum menganggap aksi selesai. Jika sinkronisasi tertunda, gunakan tombol pemeriksaan/sinkronisasi ulang yang tersedia sebelum mengirim transaksi baru.

Database baru tidak memiliki teks catatan lama pada kontrak bersama; buat logbook baru melalui aplikasi untuk pengujian. Profil mahasiswa dapat diisi melalui tabel `profiles`.
