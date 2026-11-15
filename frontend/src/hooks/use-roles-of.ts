"use client";
import { useReadContracts } from "wagmi";
import { sepolia } from "wagmi/chains";
import { bimbinganAbi, bimbinganDeployment } from "@/lib/contracts";
import { NO_ROLES, ROLE_IDS, ROLE_NAMES, type RoleSet } from "@/lib/roles";

/**
 * Reads hasRole() on-chain for an address. UI routing only: the contract and the API
 * enforce every action themselves, a role shown here never authorizes anything.
 */
export function useRolesOf(account: `0x${string}` | undefined, enabled = true) {
  const query = useReadContracts({
    contracts: ROLE_NAMES.map((role) => ({
      address: bimbinganDeployment.address, abi: bimbinganAbi, functionName: "hasRole", args: [ROLE_IDS[role], account as `0x${string}`], chainId: sepolia.id,
    })),
    query: { enabled: Boolean(account) && enabled, staleTime: 5_000 },
  });
  const roles: RoleSet = { ...NO_ROLES };
  ROLE_NAMES.forEach((role, index) => { roles[role] = query.data?.[index]?.result === true; });
  const failed = query.data?.some((item) => item.status === "failure") ?? false;
  return { roles, loading: Boolean(account) && enabled && (query.isLoading || query.isFetching && !query.data), error: query.error ?? (failed ? new Error("Gagal membaca role dari kontrak.") : null), refetch: query.refetch };
}
