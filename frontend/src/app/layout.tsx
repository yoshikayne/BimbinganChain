import type { Metadata } from "next";
import { AppShell } from "@/components/layout/app-shell";
import { AppProviders } from "@/providers/app-providers";
import { isDemo } from "@/lib/demo";
import "@rainbow-me/rainbowkit/styles.css";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "BimbinganChain", template: "%s | BimbinganChain" },
  description: "Workspace logbook bimbingan untuk mahasiswa dan dosen pembimbing.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="id"><body><AppProviders><AppShell demo={isDemo}>{children}</AppShell></AppProviders></body></html>;
}
