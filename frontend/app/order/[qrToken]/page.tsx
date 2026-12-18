import { PublicTableMenu } from "@/features/restaurant-ordering/public-table-menu";

export default async function PublicTableOrderPage({ params }: { params: Promise<{ qrToken: string }> }) {
  const { qrToken } = await params;
  return <PublicTableMenu qrToken={qrToken} />;
}
