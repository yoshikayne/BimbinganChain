"use client";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { useAccount } from "wagmi";
import { sepolia } from "wagmi/chains";
import { useRolesOf } from "@/hooks/use-roles-of";
import { NO_ROLES, primaryRole, type RoleName, type RoleSet } from "@/lib/roles";
import { useAuth } from "./auth-provider";

interface RoleState { roles: RoleSet; loading: boolean; error: Error | null; primary: RoleName | null; ready: boolean }
const RoleContext = createContext<RoleState>({ roles: NO_ROLES, loading: false, error: null, primary: null, ready: false });

/** On-chain roles of the signed-in wallet. Only resolved after a valid session for the active account. */
export function RoleProvider({ children }: { children: ReactNode }) {
  const { address, chainId } = useAccount();
  const { session } = useAuth();
  const enabled = Boolean(address && chainId === sepolia.id && session && session.address === address?.toLowerCase());
  const { roles, loading, error } = useRolesOf(address, enabled);
  const value = useMemo<RoleState>(() => {
    const effective = enabled ? roles : NO_ROLES;
    return { roles: effective, loading: enabled && loading, error: enabled ? error : null, primary: primaryRole(effective), ready: enabled && !loading && !error };
  }, [enabled, roles, loading, error]);
  return <RoleContext.Provider value={value}>{children}</RoleContext.Provider>;
}
export const useRoles = () => useContext(RoleContext);
