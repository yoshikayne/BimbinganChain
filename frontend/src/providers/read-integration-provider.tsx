"use client";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { bimbinganAbi, bimbinganDeployment } from "@/lib/contracts";
import { createChainReader } from "@/lib/read-chain";
import { createReadApi, address } from "@/lib/read-api";
import { createReadService, type ReadService } from "@/lib/read-service";
import { readErrorMessage } from "@/lib/read-errors";
import type { Address } from "@/types/integration";
import type { WalletClient } from "viem";

// Part 4 supplies this from its real wallet and verified SIWE session.
// sessionKey changes on login/logout/renewal; do not place the session token here.
export interface ReadWalletState {
  account: Address | null;
  sessionAccount: Address | null;
  chainId: number | null;
  authenticated: boolean;
  sessionKey: string;
}
interface Integration {
  wallet: ReadWalletState | null; service: ReadService | null; unavailable: string | null;
}
const Context = createContext<Integration>({ wallet: null, service: null, unavailable: "Provider wallet dan sesi dari bagian 4 belum terpasang." });
const WriterContext = createContext<WalletClient | null>(null);
export function ReadIntegrationProvider({ wallet = null, walletClient = null, children }: { wallet?: ReadWalletState | null; walletClient?: WalletClient | null; children: ReactNode }) {
  const value = useMemo<Integration>(() => {
    if (!wallet?.account) return { wallet, service: null, unavailable: "Hubungkan wallet melalui provider bagian 4 terlebih dahulu." };
    if (wallet.chainId !== bimbinganDeployment.chainId) return { wallet, service: null, unavailable: "Pindahkan wallet ke jaringan Sepolia." };
    if (!wallet.authenticated || wallet.sessionAccount?.toLowerCase() !== wallet.account.toLowerCase()) return { wallet, service: null, unavailable: "Login SIWE dengan akun wallet aktif untuk mengakses catatan." };
    try {
      address(wallet.account);
      const rpc = process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL;
      if (!rpc) return { wallet, service: null, unavailable: "RPC Sepolia belum dikonfigurasi untuk mode data asli." };
      return { wallet, unavailable: null, service: createReadService(createChainReader(rpc, bimbinganDeployment, bimbinganAbi), createReadApi(bimbinganDeployment), bimbinganDeployment) };
    } catch (error) { return { wallet, service: null, unavailable: readErrorMessage(error) }; }
  }, [wallet?.account, wallet?.sessionAccount, wallet?.chainId, wallet?.authenticated, wallet?.sessionKey]);
  return <Context.Provider value={value}><WriterContext.Provider value={walletClient}>{children}</WriterContext.Provider></Context.Provider>;
}
export function useReadIntegration() { return useContext(Context); }
export function useWriterWallet() { return useContext(WriterContext); }
