import { StudentOverview } from "@/components/dosen/student-overview";
export default async function StudentPage({ params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  return <StudentOverview key={address} address={address} />;
}
