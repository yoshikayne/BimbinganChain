import type { Metadata } from "next";
import { StudentDashboard } from "@/components/mahasiswa/student-dashboard";

export const metadata: Metadata = { title: "Mahasiswa" };
export default function StudentPage() { return <StudentDashboard />; }
