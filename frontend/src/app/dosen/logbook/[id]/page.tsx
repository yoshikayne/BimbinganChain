import { ReviewEntry } from "@/components/dosen/review-entry";
export default async function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ReviewEntry key={id} id={id} />;
}
