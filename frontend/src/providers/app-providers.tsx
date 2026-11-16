"use client";

import { useState, type ReactNode } from "react";
import { RainbowKitProvider, lightTheme } from "@rainbow-me/rainbowkit";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WagmiProvider } from "wagmi";
import { wagmiConfig } from "@/lib/wagmi";
import { AuthProvider } from "@/providers/auth-provider";
import { RoleProvider } from "@/providers/role-provider";
import { WalletBridge } from "@/providers/wallet-bridge";
import { TransactionProvider } from "@/providers/transaction-provider";

// Part 4: single wallet connection (RainbowKit/wagmi/viem) + SIWE session + on-chain roles,
// handed to the part 3 boundary through WalletBridge.
export function AppProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } } }));
  return <WagmiProvider config={wagmiConfig}>
    <QueryClientProvider client={queryClient}>
      <RainbowKitProvider modalSize="compact" theme={lightTheme({ accentColor: "#172f54", accentColorForeground: "#ffffff", borderRadius: "medium" })}>
        <AuthProvider>
          <RoleProvider>
            <WalletBridge><TransactionProvider>{children}</TransactionProvider></WalletBridge>
          </RoleProvider>
        </AuthProvider>
      </RainbowKitProvider>
    </QueryClientProvider>
  </WagmiProvider>;
}
