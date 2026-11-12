"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useReadIntegration } from "@/providers/read-integration-provider";

const navigation = [
  { href: "/", label: "Mulai" },
  { href: "/mahasiswa", label: "Mahasiswa" },
  { href: "/dosen", label: "Dosen pembimbing" },
];

export function AppShell({ children, demo }: { children: ReactNode; demo: boolean }) {
  const pathname = usePathname();
  const { wallet } = useReadIntegration();
  return <div className="app-shell">
    <a className="skip-link" href="#main-content">Lewati ke konten</a>
    <aside className="sidebar">
      <Link href="/" className="brand"><span className="brand-mark" aria-hidden="true">B.</span><span>Bimbingan<span className="brand-light">Chain</span></span></Link>
      <p className="sidebar-caption">RUANG BIMBINGAN</p>
      <nav aria-label="Navigasi utama">
        {navigation.map(({ href, label }, index) => {
          const active = href === "/" ? pathname === href : pathname.startsWith(href);
          return <Link key={href} href={href} className={`nav-link ${active ? "active" : ""}`} aria-current={active ? "page" : undefined}>
            <span className="nav-number" aria-hidden="true">0{index + 1}</span>{label}
          </Link>;
        })}
      </nav>
      <div className="sidebar-note"><span className="network-dot" />Sepolia Testnet<p>Catatan terhubung.<br />Bimbingan lebih terarah.</p></div>
    </aside>
    <div className="workspace">
      <header className="topbar"><span>Workspace / <strong>Bimbingan</strong></span><span className="connection-label">{wallet?.account ? `${wallet.account.slice(0, 6)}…${wallet.account.slice(-4)}` : "Wallet belum terhubung"}</span></header>
      <div className="environment-note" role="note"><span className="demo-tag">{demo ? "DEMO LOKAL" : "DATA ASLI · SEPOLIA"}</span>{demo ? "Data contoh untuk pengembangan UI. Belum terhubung ke wallet, API, atau blockchain." : "Integrasi memerlukan provider wallet, sesi, RPC, dan API asli. Setiap transaksi meminta persetujuan wallet; data demo dinonaktifkan."}</div>
      <main id="main-content" tabIndex={-1}>{children}</main>
      <footer>BimbinganChain <span>Logbook akademik · Sepolia</span></footer>
    </div>
  </div>;
}
