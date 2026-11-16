# Bagian 4 — Wallet, SIWE, Role, Admin, Viewer

## Alur login
Connect wallet (RainbowKit) → Sepolia → `GET /api/auth/nonce` → tanda tangan pesan EIP-4361
→ `POST /api/auth/verify` → cookie `bc_session` (HttpOnly, SameSite=Lax, Secure di production)
→ baca role on-chain (`hasRole`) → dashboard sesuai role.

## Endpoint
| Route | Fungsi |
| --- | --- |
| GET /api/auth/nonce | Nonce sekali pakai, berlaku 5 menit, disimpan di tabel `siwe_nonces` |
| POST /api/auth/verify | Cek Origin/CSRF, domain, URI, chain 11155111, expiry, nonce, signature; lalu `issueSession()` |
| GET /api/auth/session | `{address, chainId, sessionKey}`; 401 jika tidak ada sesi |
| POST /api/auth/logout | Revoke baris `auth_sessions` (berlaku segera) + hapus cookie |

Bagian 5 cukup memakai `requireSession(request)` / `sessionFor(context, request)` yang sudah ada.
Sesi 8 jam (`SESSION_TTL_SECONDS`). Role tidak disimpan di sesi.

## Aturan verifikasi SIWE (server)
Pesan maks 2048 karakter; wajib `issuedAt` dan `expirationTime` (maks 10 menit); domain dan URI
harus sama dengan `APP_ORIGIN` (atau origin request saat development); pesan harus identik dengan
bentuk kanonik; nonce dihapus saat dipakai (replay ditolak); signer harus sama dengan alamat di pesan.
Hanya wallet EOA (MetaMask dll). Smart-contract wallet (EIP-1271) belum didukung.

## Frontend
- `providers/app-providers.tsx`: Wagmi → React Query → RainbowKit → Auth → Role → WalletBridge → TransactionProvider.
- `WalletBridge` mengisi `ReadWalletState` + `WalletClient` untuk boundary bagian 3.
- Ganti akun / disconnect wallet → sesi di-logout otomatis. Jaringan selain Sepolia → muncul "Wrong network".
- Role routing: `ADMIN` → /admin, `SUPERVISOR` → /dosen, `STUDENT` → /mahasiswa, `VIEWER` → /viewer.
  Prioritas jika punya banyak role: Admin > Dosen > Mahasiswa > Viewer (usulan, perlu disetujui tim).
  Menu samping hanya menampilkan role yang dimiliki setelah login.
- `/admin`: grant/revoke role dan `assignSupervisor` (simulate → wallet → receipt). Menambah/mencabut ADMIN butuh centang konfirmasi.
- `/viewer`: hanya baca, ringkasan dan 20 logbook terbaru dari kontrak. Teks off-chain tidak ditampilkan.
- Guard di UI (`RoleGate`) hanya mengatur tampilan; kontrak dan API tetap menegakkan akses sendiri.

## Setup
1. `npm --prefix frontend ci`
2. Jalankan `supabase/migrations/siwe_nonces.sql` di Supabase (setelah `offchain_schema.sql`).
3. `.env.local`: `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID`, `NEXT_PUBLIC_SEPOLIA_RPC_URL`, `DATABASE_URL`,
   `SIWE_SESSION_SECRET` (min. 32 karakter acak), `APP_ORIGIN=http://127.0.0.1:3000`, `CONTRACT_DEPLOY_BLOCK`, `NEXT_PUBLIC_DATA_MODE=live`.
4. Pastikan wallet admin memegang `DEFAULT_ADMIN_ROLE` (pemegang kontrak yang memberi).

## Catatan
- Role ADMIN di UI = `DEFAULT_ADMIN_ROLE` OpenZeppelin (kontrak tidak punya ADMIN_ROLE terpisah).
- `@x402/*` dipasang hanya agar build lolos (dependensi opsional RainbowKit/Coinbase SDK).
- Belum diuji dengan wallet dan Sepolia sungguhan; yang sudah lolos: typecheck, build, 28 test lama, 7 test SIWE baru.
