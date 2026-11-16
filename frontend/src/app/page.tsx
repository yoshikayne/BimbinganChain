import { RoleRedirect } from "@/components/auth/role-redirect";
import { ButtonLink } from "@/components/ui/button";

export default function Home() {
  return <>
    <RoleRedirect />
    <section className="welcome">
      <p className="eyebrow">CATAT PROSES. LIHAT KEMAJUAN.</p>
      <h1>Setiap bimbingan,<br /><span>satu langkah ke depan.</span></h1>
      <p className="lead">Satu ruang untuk mencatat diskusi, meninjau hasil bimbingan, dan menjaga jejak persetujuan.</p>
      <div className="welcome-meta"><span>01 / Catatan</span><span>02 / Umpan balik</span><span>03 / Persetujuan</span></div>
    </section>
    <section aria-labelledby="workspace-heading">
      <div className="section-heading"><h2 id="workspace-heading">Jelajahi workspace</h2><span>Pratinjau dua alur pengguna</span></div>
      <div className="role-grid">
        <article className="role-card"><span className="role-index">01 — MAHASISWA</span><h3>Bimbinganmu,<br />tersusun rapi.</h3><p>Pantau status catatan dan tindak lanjuti masukan dosen dalam satu dashboard.</p><ButtonLink href="/mahasiswa">Lihat dashboard mahasiswa <span aria-hidden="true">↗</span></ButtonLink></article>
        <article className="role-card role-card-muted"><span className="role-index">02 — DOSEN PEMBIMBING</span><h3>Dampingi proses,<br />arahkan langkah.</h3><p>Temukan mahasiswa bimbingan dan ikuti perkembangan catatan mereka.</p><ButtonLink href="/dosen" secondary>Lihat dashboard dosen <span aria-hidden="true">↗</span></ButtonLink></article>
      </div>
      <p className="section-footnote">Pilihan workspace ini hanya navigasi pratinjau. Akses sebenarnya akan mengikuti wallet, sesi, dan role pengguna.</p>
    </section>
  </>;
}
