import type { ReactNode } from "react";
import { SupervisorDemoProvider } from "@/providers/supervisor-demo-provider";
import { LiveReadWorkspace } from "@/components/logbook/live-read-workspace";
import { isDemo } from "@/lib/demo";
export default function SupervisorLayout({ children }: { children: ReactNode }) {
  return isDemo ? <SupervisorDemoProvider>{children}</SupervisorDemoProvider> : <LiveReadWorkspace role="supervisor" />;
}
