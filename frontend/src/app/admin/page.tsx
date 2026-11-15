"use client";
import { useAccount } from "wagmi";
import { AdminPanel } from "@/components/admin/admin-panel";
import { RoleGate } from "@/components/auth/role-gate";

export default function AdminPage() {
  const { address } = useAccount();
  return <RoleGate allow={["ADMIN"]}><AdminPanel account={address} /></RoleGate>;
}
