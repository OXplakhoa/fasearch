import { getT } from "@/i18n/server";
import { StorefrontShell } from "@/components/storefront/storefront-shell";
import { ResetPasswordPanel } from "@/components/customer-auth/reset-password-panel";

export async function generateMetadata() {
  const t = await getT();
 return {
  title: t("Đặt lại mật khẩu | FaSearch"),
  description: t("Tạo mật khẩu mới cho tài khoản FaSearch."),
};
}

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const params = await searchParams;
  const token = typeof params.token === "string" ? params.token : "";
  return (
    <StorefrontShell active="/dat-lai-mat-khau" themed palette="customer" header="customer-focused" footer="none">
      <ResetPasswordPanel token={token} />
    </StorefrontShell>
  );
}
