import { getT } from "@/i18n/server";
import { StorefrontShell } from "@/components/storefront/storefront-shell";
import { RegisterPanel } from "@/components/customer-auth/register-panel";
import { safeCustomerAuthReturn } from "@/lib/customer-auth-return";

export async function generateMetadata() {
  const t = await getT();
 return {
  title: t("Tạo tài khoản | FaSearch"),
  description: t("Tạo tài khoản khách hàng FaSearch."),
};
}

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const { next } = await searchParams;
  return (
    <StorefrontShell active="/dang-ky" themed palette="customer" header="customer-focused" footer="none">
      <RegisterPanel returnTo={safeCustomerAuthReturn(next)} />
    </StorefrontShell>
  );
}
