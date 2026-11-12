import type { Metadata } from "next";
import { SupervisorDashboard } from "@/components/dosen/supervisor-dashboard";

export const metadata: Metadata = { title: "Dosen Pembimbing" };
export default function SupervisorPage() { return <SupervisorDashboard />; }
