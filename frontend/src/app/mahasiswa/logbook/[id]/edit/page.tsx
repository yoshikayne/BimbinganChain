import { StudentEntry } from "@/components/logbook/student-entry";
export default async function EditEntryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <StudentEntry key={id} id={id} edit />;
}
