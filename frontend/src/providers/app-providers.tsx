"use client";

import type { ReactNode } from "react";
import { ReadIntegrationProvider } from "@/providers/read-integration-provider";
import { TransactionProvider } from "@/providers/transaction-provider";

// Part 4 will install the shared wallet/query/auth providers here.
// This boundary does not grant a wallet connection or an authenticated session.
export function AppProviders({ children }: { children: ReactNode }) {
  return <ReadIntegrationProvider><TransactionProvider>{children}</TransactionProvider></ReadIntegrationProvider>;
}
