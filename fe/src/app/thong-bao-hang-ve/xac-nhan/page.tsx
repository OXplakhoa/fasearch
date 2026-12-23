import { getT } from "@/i18n/server";
import { StorefrontShell } from "@/components/storefront/storefront-shell";
import { BackInStockTokenPanel } from "@/components/customer-notifications/back-in-stock-token-panel";

export async function generateMetadata() {
  const t = await getT();
  return {
    title: t("Xác nhận thông báo có hàng | FaSearch"),
    description: t("Xác nhận đăng ký nhận thông báo khi sản phẩm có hàng trở lại."),
  };
}

export default async function ConfirmBackInStockPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const params = await searchParams;
  const token = typeof params.token === "string" ? params.token : "";
  return (
    <StorefrontShell active="/thong-bao-hang-ve/xac-nhan" themed palette="customer" header="customer-focused" footer="none">
      <BackInStockTokenPanel mode="confirm" token={token} />
    </StorefrontShell>
  );
}
