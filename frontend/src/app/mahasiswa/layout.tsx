import type { ReactNode } from "react";
import { StudentDemoProvider } from "@/providers/student-demo-provider";
import { LiveReadWorkspace } from "@/components/logbook/live-read-workspace";
import { isDemo } from "@/lib/demo";
export default function StudentLayout({ children }: { children: ReactNode }) {
  return isDemo ? <StudentDemoProvider>{children}</StudentDemoProvider> : <LiveReadWorkspace role="student" />;
}
