"use client";
import { RoleGate } from "@/components/auth/role-gate";
import { ViewerDashboard } from "@/components/viewer/viewer-dashboard";

export default function ViewerPage() {
  return <RoleGate allow={["VIEWER", "ADMIN"]}><ViewerDashboard /></RoleGate>;
}
