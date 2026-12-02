import { getT } from "@/i18n/server";
import { StorefrontShell } from "@/components/storefront/storefront-shell";
import { ForgotPasswordPanel } from "@/components/customer-auth/forgot-password-panel";

export async function generateMetadata() {
  const t = await getT();
  return {
    title: t("Quên mật khẩu | FaSearch"),
    description: t("Nhận mã xác nhận qua email để đặt lại mật khẩu FaSearch."),
  };
}

export default function ForgotPasswordPage() {
  return (
    <StorefrontShell active="/quen-mat-khau" themed palette="customer" header="customer-focused" footer="none">
      <ForgotPasswordPanel />
    </StorefrontShell>
  );
}
