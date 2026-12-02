"use client";

import "@/components/admin-b/b8.css";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AdminShellB } from "@/components/admin-b/admin-shell";
import { PageHeader } from "@/components/admin-b/page-header";
import { TableSkeleton } from "@/components/admin-b/skeleton";
import { useToast } from "@/components/admin-b/toast";
import { useAdminCan, useIsDemo } from "@/components/admin-b/use-admin-role";
import { useT } from "@/i18n/provider";
import { formatDateTime, formatNumber } from "@/lib/admin-format";
import { deleteDraft, draftVariantsOf, listDrafts, type AdminDraft } from "@/lib/admin-catalog-client";

const PAGE_SIZE = 20;
const text = (value: unknown) => (typeof value === "string" && value.trim() ? value : null);

export default function DraftsPage() {
  const can = useAdminCan();
  const demo = useIsDemo();
  const t = useT();
  const toast = useToast();
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState<AdminDraft[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { setRows(await listDrafts(`page=${page}&size=${PAGE_SIZE}`)); }
    catch (e) { setError(e instanceof Error ? e.message : "Không tải được bản nháp."); }
    finally { setLoading(false); }
  }, [page]);
  useEffect(() => { let active = true; void Promise.resolve().then(() => { if (active) void load(); }); return () => { active = false; }; }, [load]);
  const canEdit = can("PRODUCT_EDIT") && !demo;
  async function discard(draft: AdminDraft) {
    if (busy || !window.confirm(`${t("Xóa")} #${draft.draftId}?`)) return;
    setBusy(true); setError("");
    try { await deleteDraft(draft.draftId); toast.success(`${t("Xóa")} #${draft.draftId}`); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : "Không xóa được bản nháp."); }
    finally { setBusy(false); }
  }
  return <AdminShellB active="products" title="Bản nháp">
    <Link className="back-link" href="/quan-tri/san-pham">← {t("Sản phẩm")}</Link>
    <PageHeader title="Bản nháp" />
    {error ? <p role="alert" className="catalog-error">{error} <button type="button" className="secondary btn-sm" onClick={() => void load()}>{t("Thử lại")}</button></p> : null}
    {loading ? <TableSkeleton rows={5} columns={4} /> : null}
    {!loading && !error && rows.length === 0 ? <div className="order-empty"><strong>{t("Chưa có bản nháp.")}</strong></div> : null}
    {!loading && rows.length ? <div className="table-scroll table-cards dw-table" tabIndex={0} aria-label={t("Bản nháp")}>
      <table className="review-orders-table">
        <thead><tr><th>{t("Sản phẩm")}</th><th>{t("Loại")}</th><th>{t("Cập nhật")}</th><th className="num"><span className="sr-only">{t("Thao tác")}</span></th></tr></thead>
        <tbody>{rows.map((draft) => {
          const name = text(draft.productName) ?? `Draft #${draft.draftId}`;
          const category = text(draft.categoryName);
          const price = typeof draft.price === "number" ? draft.price : null;
          const skus = draftVariantsOf(draft).length;
          const linked = typeof draft.productId === "number" ? draft.productId : null;
          return <tr key={draft.draftId}>
            <td data-label={t("Sản phẩm")} className="cell-title"><Link className="cell-main" href={`/quan-tri/san-pham/nhap/${draft.draftId}`}>{name}</Link>
              <small className="meta">{[category, price !== null ? `${formatNumber(price)}đ` : null, `${skus} SKU`].filter(Boolean).join(" · ")}</small></td>
            <td data-label={t("Loại")}>{linked ? <Link className="badge t-blue" href={`/quan-tri/san-pham/${linked}`}>{t("Sản phẩm")} #{linked}</Link> : <span className="badge t-gray">{t("Sản phẩm mới")}</span>}</td>
            <td data-label={t("Cập nhật")} className="cell-date">{draft.updatedAt ? formatDateTime(String(draft.updatedAt)) : "—"} · v{draft.version}</td>
            <td data-label={t("Thao tác")} className="num"><div className="row-actions end">
              <Link className="primary btn-sm" href={`/quan-tri/san-pham/nhap/${draft.draftId}`}>{canEdit ? t("Tiếp tục sửa") : t("Mở")}</Link>
              <Link className="secondary btn-sm" href={`/quan-tri/san-pham/${linked ?? draft.draftId}/xem-truoc?draftId=${draft.draftId}`}>{t("Xem trước")}</Link>
              {canEdit ? <button type="button" className="secondary btn-sm" disabled={busy} onClick={() => void discard(draft)}>{t("Xóa")}</button> : null}
            </div></td>
          </tr>;
        })}</tbody>
      </table>
    </div> : null}
    {rows.length || page > 0 ? <div className="dw-pager"><button type="button" className="secondary btn-sm" disabled={page === 0 || loading} onClick={() => setPage((n) => n - 1)}>{t("Trước")}</button><span>{page + 1}</span><button type="button" className="secondary btn-sm" disabled={rows.length < PAGE_SIZE || loading} onClick={() => setPage((n) => n + 1)}>{t("Tiếp")}</button></div> : null}
  </AdminShellB>;
}
