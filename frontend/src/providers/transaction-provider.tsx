"use client";
import { createContext, useContext, useEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from "react";
import { useReadIntegration, useWriterWallet } from "@/providers/read-integration-provider";
import { bimbinganAbi, bimbinganDeployment } from "@/lib/contracts";
import { createWriteGateway } from "@/lib/write-gateway";
import { createDraftApi } from "@/lib/write-api";
import { createTransactionController, type TransactionController } from "@/lib/transaction-controller";
import { createTransactionJournal } from "@/lib/transaction-journal";
import { ReadError, readErrorMessage } from "@/lib/read-errors";
import type { WriteState } from "@/types/transactions";

const Context = createContext<{ controller: TransactionController | null; unavailable: string | null }>({ controller: null, unavailable: "Provider transaksi belum siap." });
export function TransactionProvider({ children }: { children: ReactNode }) {
  const integration = useReadIntegration();
  const writer = useWriterWallet();
  const identity = useRef(integration.wallet);
  identity.current = integration.wallet;
  const wallet = integration.wallet;
  const value = useMemo(() => {
    if (integration.unavailable || !wallet?.account || !writer) return { controller: null, unavailable: integration.unavailable ?? "Wallet client dari bagian 4 belum tersedia untuk transaksi." };
    const account = wallet.account;
    const sessionKey = wallet.sessionKey;
    try {
      const journal = createTransactionJournal(bimbinganDeployment, account, {
        getItem: (key) => typeof window === "undefined" ? null : window.sessionStorage.getItem(key),
        setItem: (key, value) => window.sessionStorage.setItem(key, value),
        removeItem: (key) => window.sessionStorage.removeItem(key),
      });
      function assertIdentity() {
          const current = identity.current;
          if (!current?.authenticated || current.account?.toLowerCase() !== account.toLowerCase() || current.sessionAccount?.toLowerCase() !== account.toLowerCase() || current.chainId !== bimbinganDeployment.chainId || current.sessionKey !== sessionKey) throw new ReadError("IDENTITY_CHANGED", "Akun, jaringan, atau sesi berubah. Login kembali dengan akun transaksi tersebut.");
      }
      const controller = createTransactionController({ account, deployment: bimbinganDeployment,
        gateway: createWriteGateway(process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL!, bimbinganDeployment, bimbinganAbi, writer, account, assertIdentity),
        api: createDraftApi(bimbinganDeployment), journal, assertIdentity,
      });
      return { controller, unavailable: null };
    } catch (error) { return { controller: null, unavailable: readErrorMessage(error) }; }
  }, [integration.unavailable, wallet?.account, wallet?.sessionAccount, wallet?.chainId, wallet?.authenticated, wallet?.sessionKey, writer]);
  useEffect(() => { value.controller?.restore(); }, [value.controller]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
const idle: WriteState = { phase: "idle", pending: null, message: null };
const emptySubscribe = () => () => {};
const getIdle = () => idle;
export function useLogbookTransaction() {
  const context = useContext(Context);
  const state = useSyncExternalStore(context.controller?.subscribe ?? emptySubscribe, context.controller?.getSnapshot ?? getIdle, getIdle);
  return { ...context, state, busy: ["preparing", "simulating", "awaiting-wallet", "confirming", "syncing"].includes(state.phase), blocked: state.phase === "recovery-blocked" || !!state.pending && state.phase !== "success" };
}
