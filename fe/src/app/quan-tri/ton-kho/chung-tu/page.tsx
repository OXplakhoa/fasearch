"use client";

import Link from "next/link";
import { AdminShellB } from "@/components/admin-b/admin-shell";
import { PageHeader } from "@/components/admin-b/page-header";
import { useT } from "@/i18n/provider";

const DOCUMENTS = [
  { href: "/quan-tri/phieu-nhap", label: "Phiếu nhập" },
  { href: "/quan-tri/phieu-xuat", label: "Phiếu xuất" },
  { href: "/quan-tri/kiem-ke", label: "Kiểm kê" },
] as const;

export default function StockDocumentsPage() {
  const t = useT();
  return <AdminShellB active="stock" title={t("Chứng từ kho")}>
    <Link className="back-link" href="/quan-tri/ton-kho">← {t("Tồn kho")}</Link>
    <PageHeader title={t("Chứng từ kho")} />
    <div className="catalog-actions">
      {DOCUMENTS.map(({ href, label }) => <Link key={href} href={href} className="secondary">{t(label)}</Link>)}
    </div>
  </AdminShellB>;
}
