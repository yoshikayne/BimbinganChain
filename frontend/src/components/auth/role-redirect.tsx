"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { ROLE_HOME } from "@/lib/roles";
import { useAuth } from "@/providers/auth-provider";
import { useRoles } from "@/providers/role-provider";

/** Sends the user to their dashboard once, right after a fresh SIWE login. Renders nothing. */
export function RoleRedirect() {
  const router = useRouter();
  const { freshLogin, consumeFreshLogin } = useAuth();
  const { ready, primary } = useRoles();
  useEffect(() => {
    if (!freshLogin || !ready) return;
    consumeFreshLogin();
    if (primary) router.replace(ROLE_HOME[primary]);
  }, [freshLogin, ready, primary, consumeFreshLogin, router]);
  return null;
}
