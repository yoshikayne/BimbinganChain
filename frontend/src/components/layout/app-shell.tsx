"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { ConnectControls } from "@/components/auth/connect-controls";
import { ROLE_HOME, ROLE_LABELS, ROLE_NAMES } from "@/lib/roles";
import { useAuth } from "@/providers/auth-provider";
import { useRoles } from "@/providers/role-provider";

const preview = [
  { href: "/", label: "Mulai" },
  { href: "/mahasiswa", label: "Mahasiswa" },
  { href: "/dosen", label: "Dosen pembimbing" },
];

export function AppShell({ children, demo }: { children: ReactNode; demo: boolean }) {
  const pathname = usePathname();
  const { status } = useAuth();
  const { roles, ready } = useRoles();
  // After login the menu follows the on-chain roles; before login (or in demo) both previews stay visible.
  const navigation = !demo && status === "signed-in" && ready
    ? [{ href: "/", label: "Mulai" }, ...ROLE_NAMES.filter((role) => roles[role]).map((role) => ({ href: ROLE_HOME[role], label: ROLE_LABELS[role] }))]
    : demo ? [...preview, { href: "/admin", label: "Admin" }, { href: "/viewer", label: "Viewer" }] : preview;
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
      <header className="topbar"><span>Workspace / <strong>Bimbingan</strong></span><ConnectControls /></header>
      <div className="environment-note" role="note"><span className="demo-tag">{demo ? "DEMO LOKAL" : "DATA ASLI · SEPOLIA"}</span>{demo ? "Data contoh untuk pengembangan UI. Belum terhubung ke wallet, API, atau blockchain." : "Integrasi memerlukan provider wallet, sesi, RPC, dan API asli. Setiap transaksi meminta persetujuan wallet; data demo dinonaktifkan."}</div>
      <main id="main-content" tabIndex={-1}>{children}</main>
      <footer>BimbinganChain <span>Logbook akademik · Sepolia</span></footer>
    </div>
  </div>;
}
