import { getT } from "@/i18n/server";
import { CustomerSourcingDetail } from "@/components/sourcing/customer-sourcing-detail";

export async function generateMetadata() {
  const t = await getT();
  return {
    title: t("Chi tiết yêu cầu tìm hàng | FaSearch"),
    description: t("Trao đổi và báo giá cho yêu cầu tìm hàng."),
  };
}

export default async function CustomerSourcingDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <CustomerSourcingDetail requestId={id} />;
}
