import { getT } from "@/i18n/server";
import { StorefrontShell } from "@/components/storefront/storefront-shell";
import { safeCustomerAuthReturn } from "@/lib/customer-auth-return";
import { LoginPanel } from "@/components/customer-auth/login-panel";

export async function generateMetadata() {
  const t = await getT();
  return {
    title: t("Đăng nhập | FaSearch"),
    description: t("Đăng nhập tài khoản FaSearch."),
  };
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const { next } = await searchParams;
  return (
    <StorefrontShell active="/dang-nhap" themed palette="customer" header="customer-focused" footer="none">
      <LoginPanel returnTo={safeCustomerAuthReturn(next)} />
    </StorefrontShell>
  );
}
