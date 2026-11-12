"use client";
import { useCallback, useEffect, useState } from "react";
import { useReadIntegration } from "@/providers/read-integration-provider";
import { address, entryId } from "@/lib/read-api";
import { readErrorMessage } from "@/lib/read-errors";
import type { ReadEntry, StudentProfile } from "@/types/integration";

type Result = { kind: "entry"; entry: ReadEntry } | { kind: "entries"; entries: ReadEntry[]; blockNumber: bigint } | { kind: "students"; students: StudentProfile[]; syncedAt: string | null; blockNumber: bigint };
type Resource = { key: string; state: "loading" | "success" | "error"; data: Result | null; error: string | null };
export function useLogbookRead(role: "student" | "supervisor", studentAddress?: string, id?: string) {
  const { wallet, service, unavailable } = useReadIntegration();
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  const [result, setResult] = useState<Resource | null>(null);
  const key = JSON.stringify([role, studentAddress, id, wallet?.account, wallet?.sessionAccount, wallet?.chainId, wallet?.authenticated, wallet?.sessionKey, revision]);
  useEffect(() => {
    if (!service || !wallet?.account || unavailable) return;
    const controller = new AbortController();
    const account = wallet.account;
    async function load(): Promise<Result> {
      if (!service) throw new Error("Reader belum siap.");
      if (id) return { kind: "entry", entry: await service.entry(entryId(id), account, role, controller.signal) };
      if (role === "supervisor" && !studentAddress) return { kind: "students", ...await service.students(account, controller.signal) };
      return { kind: "entries", ...await service.studentEntries(address(studentAddress ?? account), account, role, controller.signal) };
    }
    load().then((data) => { if (!controller.signal.aborted) setResult({ key, state: "success", data, error: null }); })
      .catch((error) => { if (!controller.signal.aborted) setResult({ key, state: "error", data: null, error: readErrorMessage(error) }); });
    return () => controller.abort();
  }, [key, service, unavailable]);
  // Discard old data synchronously when identity/route/session changes, before effects run.
  const current = result?.key === key ? result : null;
  return { state: unavailable ? "unavailable" as const : current?.state ?? "loading", data: unavailable ? null : current?.data ?? null,
    error: unavailable ?? current?.error ?? null, refresh };
}
