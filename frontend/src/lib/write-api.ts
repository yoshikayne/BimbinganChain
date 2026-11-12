import { ReadError } from "./read-errors.ts";
import type { Deployment } from "../types/integration.ts";
import type { DraftApi, PreparedWrite } from "../types/transactions.ts";

export function createDraftApi(deployment: Deployment, request: typeof fetch = fetch): DraftApi {
  async function post(path: string, body: unknown) {
    const response = await request(path, { method: "POST", credentials: "same-origin", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(15_000), headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) });
    if (response.status === 401) throw new ReadError("UNAUTHENTICATED", "Login SIWE diperlukan atau sesi telah berakhir.");
    if (response.status === 403) throw new ReadError("FORBIDDEN", "Aksi ini tidak diizinkan oleh API.");
    if (!response.ok) throw new ReadError("API_UNAVAILABLE", "Backend belum dapat menyimpan atau menyinkronkan draft.");
    let result: unknown;
    try { result = await response.json(); } catch { throw new ReadError("INVALID_RESPONSE", "Format respons draft API tidak valid."); }
    if (!result || typeof result !== "object" || !("data" in result) || !result.data || typeof result.data !== "object") throw new ReadError("INVALID_RESPONSE", "Respons draft API tidak lengkap.");
    return { data: result.data as Record<string, unknown>, status: response.status };
  }
  return {
    async prepare(plan: PreparedWrite) {
      const { call: _call, ...payload } = plan;
      const { data } = await post("/api/logbook-drafts", { ...payload, chainId: deployment.chainId, contractAddress: deployment.address, ...(plan.operation === "review" ? { approve: plan.call.args[1] } : {}) });
      if (typeof data.draftId !== "string" || !/^[\w-]{1,128}$/.test(data.draftId) || data.hashVersion !== "text-v1" || data.chainId !== deployment.chainId || typeof data.contractAddress !== "string" || data.contractAddress.toLowerCase() !== deployment.address.toLowerCase() || data.operation !== plan.operation || data.entryId !== plan.entryId) throw new ReadError("DRAFT_MISMATCH", "Identitas draft tidak sesuai permintaan frontend.");
      for (const key of ["titleHash", "notesHash", "feedbackHash", "sessionDate", "expectedNotesHash"] as const) {
        if (plan[key] !== undefined && data[key] !== plan[key]) throw new ReadError("DRAFT_MISMATCH", "Hash atau tanggal draft berbeda. Transaksi tidak dikirim.");
      }
      if (plan.operation === "review" && data.approve !== plan.call.args[1]) throw new ReadError("DRAFT_MISMATCH", "Keputusan review draft berbeda dari pilihan pengguna.");
      return data.draftId;
    },
    async associate(pending) {
      if (!pending.txHash) throw new ReadError("HASH_MISSING", "Hash transaksi belum tersedia.");
      const { data, status } = await post(`/api/logbook-drafts/${encodeURIComponent(pending.draftId)}/transaction`, { txHash: pending.txHash, chainId: pending.chainId, contractAddress: pending.address });
      if (data.state === "pending") return "pending";
      if (status !== 202 && data.state === "synced" && pending.entryId !== null && data.entryId === pending.entryId && data.txHash === pending.txHash) return "synced";
      throw new ReadError("SYNC_PENDING", "Backend belum mengonfirmasi sinkronisasi record yang tepat.");
    },
  };
}
