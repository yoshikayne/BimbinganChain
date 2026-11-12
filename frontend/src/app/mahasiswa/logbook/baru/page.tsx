import type { Metadata } from "next";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { LogbookForm } from "@/components/logbook/logbook-form";
import { isDemo } from "@/lib/demo";
export const metadata: Metadata = { title: "Buat logbook" };
export default function NewLogbookPage() {
  return <><ButtonLink href="/mahasiswa" secondary>← Kembali ke dashboard</ButtonLink><div className="page-heading"><p className="eyebrow">CATATAN BARU</p><h1>Mulai dari<br />hasil diskusi.</h1><p>Catat pembahasan dan rencana tindak lanjut bimbingan.</p></div>{isDemo ? <LogbookForm /> : <EmptyState title="Integrasi belum tersedia" description="Pembuatan logbook tersedia setelah koneksi wallet dan API siap." />}</>;
}
