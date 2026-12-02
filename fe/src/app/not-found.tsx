import Link from "next/link";
import { getT } from "@/i18n/server";
import { StorefrontShell } from "@/components/storefront/storefront-shell";

export async function generateMetadata() {
  const t = await getT();
  return { title: `${t("Không tìm thấy trang")} | FaSearch` };
}
export default async function NotFound() {
  const t = await getT();
  return <StorefrontShell themed palette="customer" header="customer">
    <div className="commerce-empty" style={{ padding: "100px 24px", textAlign: "center" }}>
      <h1>{t("Không tìm thấy trang")}</h1>
      <p>{t("Trang bạn tìm không tồn tại hoặc đã được chuyển đi.")}</p>
      <Link href="/" style={{ color: "var(--st-brand-text)", textDecoration: "underline", textUnderlineOffset: 3 }}>{t("Về trang chủ")}</Link>
    </div>
  </StorefrontShell>;
}
