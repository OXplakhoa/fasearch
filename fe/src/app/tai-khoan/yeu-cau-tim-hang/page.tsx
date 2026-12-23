import { getT } from "@/i18n/server";
import { CustomerSourcingList } from "@/components/sourcing/customer-sourcing-list";

export async function generateMetadata() {
  const t = await getT();
  return {
    title: t("Yêu cầu tìm hàng | FaSearch"),
    description: t("Danh sách yêu cầu tìm hàng theo ảnh và mô tả."),
  };
}

export default function CustomerSourcingListPage() {
  return <CustomerSourcingList />;
}
