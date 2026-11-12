import { ReadError, readErrorMessage } from "./read-errors.ts";
import { prepareWrite } from "./write-plan.ts";
import type { Address, Deployment, Hash } from "../types/integration.ts";
import type { DraftApi, PendingWrite, TransactionJournal, WriteGateway, WriteIntent, WriteState } from "../types/transactions.ts";

export function createTransactionController(options: {
  account: Address; deployment: Deployment; gateway: WriteGateway; api: DraftApi;
  journal: TransactionJournal; assertIdentity: () => void;
}) {
  const { gateway, api, journal, assertIdentity } = options;
  let state: WriteState = { phase: "idle", message: null, pending: null };
  let locked = false;
  let recoveryError: string | null = null;
  const listeners = new Set<() => void>();
  const set = (patch: Partial<WriteState>) => { state = { ...state, ...patch }; for (const listener of listeners) listener(); };
  const save = (pending: PendingWrite) => { set({ pending }); journal.save(pending); };
  async function synchronize(pending: PendingWrite) {
    assertIdentity(); set({ phase: "syncing", message: "Menyinkronkan hasil ke backend…" });
    const outcome = await api.associate(pending);
    if (outcome !== "synced") throw new ReadError("SYNC_PENDING", "Backend masih memverifikasi transaksi.");
    journal.clear(); set({ phase: "success", message: "Transaksi terkonfirmasi dan data backend tersinkron.", pending });
  }
  async function monitor(pending: PendingWrite) {
    set({ phase: "confirming", message: "Menunggu konfirmasi blockchain…" });
    let confirmed: Awaited<ReturnType<WriteGateway["confirm"]>>;
    try { confirmed = await gateway.confirm(pending); }
    catch (error) {
      if (error instanceof ReadError && error.code === "TX_REVERTED") { journal.clear(); set({ phase: "error", pending: null, message: "Transaksi gagal di blockchain. Tidak ada perubahan yang diaktifkan." }); }
      else set({ phase: "confirmation-unknown", message: "Hasil transaksi belum dapat dipastikan. Periksa kembali; jangan kirim transaksi baru." });
      return;
    }
    pending = { ...pending, txHash: confirmed.txHash, entryId: confirmed.entryId };
    save(pending);
    try { await synchronize(pending); }
    catch { set({ phase: "sync-pending", message: "Transaksi berhasil, sinkronisasi data tertunda. Coba sinkronisasi lagi tanpa mengirim transaksi ulang." }); }
  }
  return {
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    getSnapshot: () => state,
    async execute(intent: WriteIntent) {
      if (locked) throw new ReadError("BUSY", "Selesaikan atau pulihkan transaksi sebelumnya terlebih dahulu.");
      if (recoveryError) throw new ReadError("RECOVERY_INVALID", recoveryError);
      if (!state.pending || state.phase === "success") {
        let previous: PendingWrite | null;
        try { previous = journal.load(); }
        catch (error) {
          recoveryError = readErrorMessage(error);
          set({ phase: "recovery-blocked", message: recoveryError });
          throw new ReadError("RECOVERY_INVALID", recoveryError);
        }
        if (previous) { set({ pending: previous, phase: "confirmation-unknown", message: "Pulihkan transaksi sebelumnya terlebih dahulu." }); throw new ReadError("BUSY", "Ada transaksi sebelumnya yang perlu diperiksa."); }
      }
      if (locked || state.pending && state.phase !== "success") throw new ReadError("BUSY", "Selesaikan atau pulihkan transaksi sebelumnya terlebih dahulu.");
      locked = true;
      let walletRequested = false;
      try {
        assertIdentity(); set({ phase: "preparing", pending: null, message: "Memvalidasi dan menyimpan draft…" });
        const plan = prepareWrite(intent);
        await gateway.preflight(plan); assertIdentity();
        const draftId = await api.prepare(plan); assertIdentity();
        // Draft preparation can take long enough for permissions/content to change.
        await gateway.preflight(plan); assertIdentity();
        set({ phase: "simulating", message: "Memeriksa apakah kontrak menerima transaksi…" });
        await gateway.simulate(plan.call); assertIdentity();
        await gateway.preflight(plan); assertIdentity();
        let pending: PendingWrite = { version: 1, ...options.deployment, account: options.account, draftId, operation: plan.operation, call: plan.call, txHash: null, entryId: plan.entryId };
        // Save public recovery metadata before the wallet opens; never store notes or tokens.
        save(pending); walletRequested = true;
        set({ phase: "awaiting-wallet", message: "Periksa detail lalu setujui transaksi di wallet." });
        const txHash = await gateway.send(plan.call);
        pending = { ...pending, txHash }; save(pending);
        // Best effort: backend can track the hash if the tab closes while confirming.
        try { assertIdentity(); await api.associate(pending); } catch { /* receipt and later reconciliation remain available */ }
        await monitor(pending);
      } catch (error) {
        const rejected = error instanceof ReadError && error.code === "WALLET_REJECTED";
        if (!walletRequested || rejected) {
          journal.clear(); set({ phase: "error", pending: null, message: rejected ? "Transaksi dibatalkan di wallet." : readErrorMessage(error) });
        } else set({ phase: "confirmation-unknown", message: "Status pengiriman belum pasti. Periksa wallet dan pulihkan draft sebelum mencoba lagi." });
      } finally { locked = false; }
    },
    restore() {
      if (locked || state.pending) return;
      try {
        const pending = journal.load();
        if (pending) set({ pending, phase: "confirmation-unknown", message: "Ada transaksi/draft yang belum selesai. Lanjutkan pemeriksaan tanpa mengirim transaksi baru." });
      } catch (error) {
        recoveryError = readErrorMessage(error);
        set({ phase: "recovery-blocked", message: recoveryError });
      }
    },
    async resume(hash?: Hash) {
      if (locked || !state.pending) return;
      locked = true;
      try {
        assertIdentity();
        const pending = { ...state.pending, txHash: state.pending.txHash ?? hash ?? null };
        if (!pending.txHash || !/^0x[\da-fA-F]{64}$/.test(pending.txHash)) throw new ReadError("HASH_MISSING", "Masukkan hash transaksi dari wallet untuk memeriksa draft ini.");
        save(pending); await monitor(pending);
      } catch (error) { set({ phase: "confirmation-unknown", message: readErrorMessage(error) }); }
      finally { locked = false; }
    },
  };
}
export type TransactionController = ReturnType<typeof createTransactionController>;
