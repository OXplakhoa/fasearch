import { getT } from "@/i18n/server";
import { StorefrontShell } from "@/components/storefront/storefront-shell";
import { VerifyEmailPanel } from "@/components/customer-auth/verify-email-panel";

export async function generateMetadata() {
  const t = await getT();
 return {
  title: t("Xác nhận email | FaSearch"),
  description: t("Xác nhận địa chỉ email tài khoản FaSearch."),
};
}

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const params = await searchParams;
  const token = typeof params.token === "string" ? params.token : "";
  return (
    <StorefrontShell active="/xac-thuc-email" themed palette="customer" header="customer-focused" footer="none">
      <VerifyEmailPanel token={token} />
    </StorefrontShell>
  );
}
