"use client";
import { useState } from "react";
import { useLogbookTransaction } from "@/providers/transaction-provider";
import { Button } from "@/components/ui/button";
import type { Hash } from "@/types/integration";

export function TransactionStatus() {
  const { controller, state, busy } = useLogbookTransaction();
  const [hash, setHash] = useState("");
  const [dismissed, setDismissed] = useState("");
  const notificationKey = `${state.phase}:${state.pending?.txHash ?? state.message}`;
  const recovery = state.phase === "confirmation-unknown" || state.phase === "sync-pending";
  if (state.phase === "idle") return null;
  return <section className="transaction-status" aria-label="Status transaksi"><p role={state.phase === "error" ? "alert" : "status"}>{state.message}</p>
    {["success", "error", "sync-pending"].includes(state.phase) && dismissed !== notificationKey && <div className="toast" role={state.phase === "error" ? "alert" : "status"}><span>{state.message}</span><button aria-label="Tutup pemberitahuan transaksi" onClick={() => setDismissed(notificationKey)}>×</button></div>}
    {state.pending?.txHash && <a className="text-link" href={`https://sepolia.etherscan.io/tx/${state.pending.txHash}`} target="_blank" rel="noreferrer">Lihat transaksi di Sepolia Etherscan ↗</a>}
    {recovery && !state.pending?.txHash && <label className="field">Hash transaksi dari wallet<input value={hash} onChange={(event) => setHash(event.target.value)} placeholder="0x…" /><span className="field-help">Jika belum mengirim, periksa aktivitas wallet dan draft bersama backend. Jangan mengirim ulang secara otomatis.</span></label>}
    {recovery && <Button disabled={busy || !state.pending?.txHash && !/^0x[\da-fA-F]{64}$/.test(hash)} onClick={() => controller?.resume(hash as Hash)}>{state.phase === "sync-pending" ? "Coba sinkronisasi lagi" : "Periksa transaksi kembali"}</Button>}
  </section>;
}
