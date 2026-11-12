"use client";
import { useEffect, useId, useRef, type ReactNode } from "react";
export function Modal({ title, children, onClose, busy = false }: { title: string; children: ReactNode; onClose: () => void; busy?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  useEffect(() => {
    const dialog = ref.current;
    const previous = document.activeElement;
    dialog?.showModal();
    return () => { dialog?.close(); if (previous instanceof HTMLElement) previous.focus(); };
  }, []);
  return <dialog ref={ref} className="modal" aria-labelledby={headingId} aria-busy={busy} onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}><div className="modal-header"><h2 id={headingId}>{title}</h2><button type="button" className="icon-button" aria-label="Tutup dialog" onClick={onClose} disabled={busy}>×</button></div>{children}</dialog>;
}
