import { ButtonLink } from "@/components/ui/button";

export default function NotFound() {
  return <div className="empty-state"><p className="eyebrow">404</p><h1>Halaman tidak ditemukan.</h1><p>Kembali ke workspace untuk melanjutkan.</p><ButtonLink href="/">Ke halaman awal</ButtonLink></div>;
}
