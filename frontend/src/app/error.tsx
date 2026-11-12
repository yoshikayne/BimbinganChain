"use client";

import { Button } from "@/components/ui/button";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <div className="empty-state" role="alert"><h1>Halaman belum bisa dimuat.</h1><p>Coba muat ulang workspace.</p><Button onClick={reset}>Coba lagi</Button></div>;
}
