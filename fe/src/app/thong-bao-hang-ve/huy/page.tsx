import { getT } from "@/i18n/server";
import { StorefrontShell } from "@/components/storefront/storefront-shell";
import { BackInStockTokenPanel } from "@/components/customer-notifications/back-in-stock-token-panel";

export async function generateMetadata() {
  const t = await getT();
  return {
    title: t("Hủy thông báo có hàng | FaSearch"),
    description: t("Hủy đăng ký nhận thông báo khi sản phẩm có hàng trở lại."),
  };
}

export default async function UnsubscribeBackInStockPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const params = await searchParams;
  const token = typeof params.token === "string" ? params.token : "";
  return (
    <StorefrontShell active="/thong-bao-hang-ve/huy" themed palette="customer" header="customer-focused" footer="none">
      <BackInStockTokenPanel mode="unsubscribe" token={token} />
    </StorefrontShell>
  );
}
