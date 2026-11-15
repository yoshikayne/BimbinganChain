"use client";
import { useMemo, type ReactNode } from "react";
import type { WalletClient } from "viem";
import { useAccount, useWalletClient } from "wagmi";
import { sepolia } from "wagmi/chains";
import { ReadIntegrationProvider, type ReadWalletState } from "./read-integration-provider";
import { useAuth } from "./auth-provider";

/**
 * Feeds the real wallet + verified session into the part 3 boundary.
 * sessionKey is the server session id (not a secret): it changes on login, logout and renewal.
 */
export function WalletBridge({ children }: { children: ReactNode }) {
  const { address, chainId } = useAccount();
  const { data: walletClient } = useWalletClient({ chainId: sepolia.id });
  const { session } = useAuth();
  const wallet = useMemo<ReadWalletState>(() => ({
    account: address ?? null,
    sessionAccount: session ? (session.address as `0x${string}`) : null,
    chainId: chainId ?? null,
    authenticated: Boolean(session),
    sessionKey: session?.sessionKey ?? "",
  }), [address, chainId, session]);
  return <ReadIntegrationProvider wallet={wallet} walletClient={(walletClient ?? null) as unknown as WalletClient | null}>{children}</ReadIntegrationProvider>;
}
