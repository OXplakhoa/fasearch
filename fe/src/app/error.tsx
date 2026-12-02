"use client";

import Link from "next/link";
import { useT } from "@/i18n/provider";
import { StorefrontShell } from "@/components/storefront/storefront-shell";

export default function ErrorPage({ reset }: { reset: () => void }) {
  const t = useT();
  return <StorefrontShell themed palette="customer" header="customer">
    <div className="commerce-empty" style={{ padding: "100px 24px", textAlign: "center" }}>
      <h1>{t("Đã xảy ra lỗi")}</h1>
      <p>{t("Vui lòng thử lại hoặc quay về trang chủ.")}</p>
      <button type="button" onClick={reset}>{t("Thử lại")}</button>{" "}
      <Link href="/" style={{ color: "var(--st-brand-text)", textDecoration: "underline", textUnderlineOffset: 3 }}>{t("Về trang chủ")}</Link>
    </div>
  </StorefrontShell>;
}
