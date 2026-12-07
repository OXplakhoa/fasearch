"use client";
import { useCallback, useEffect, useState } from "react";
import { AdminShellB } from "@/components/admin-b/admin-shell";
import { AdminModal } from "@/components/admin-b/modal";
import { PageHeader } from "@/components/admin-b/page-header";
import { ConfirmDialog } from "@/components/admin-b/confirm-dialog";
import { useToast } from "@/components/admin-b/toast";
import { useAdminCan, useIsDemo } from "@/components/admin-b/use-admin-role";
import { useT } from "@/i18n/provider";
import { getCategories, type Category } from "@/lib/admin-catalog-client";
import { fetchCatalogBrands, type CatalogBrand } from "@/lib/customer-catalog";
import { MEASUREMENTS } from "@/lib/catalog-enrichment";
import { createSizeChart, deleteSizeChart, listSizeCharts, updateSizeChart, type SizeChartAdmin, type SizeChartRowInput } from "@/lib/admin-enrichment-client";
import "@/components/admin-b/enrich.css";

type RowDraft = { sizeLabel: string } & Record<(typeof MEASUREMENTS)[number][0], string>;
type Draft = { id: number | null; brandId: string; categoryId: string; title: string; note: string; rows: RowDraft[] };

const emptyRow = (): RowDraft => ({ sizeLabel: "", chestCm: "", waistCm: "", hipCm: "", lengthCm: "", shoulderCm: "", sleeveCm: "", inseamCm: "" });
const emptyDraft = (): Draft => ({ id: null, brandId: "", categoryId: "", title: "", note: "", rows: [emptyRow()] });
const fromChart = (c: SizeChartAdmin): Draft => ({
  id: c.id, brandId: String(c.brandId), categoryId: String(c.categoryId), title: c.title ?? "", note: c.note ?? "",
  rows: c.rows.map((r) => ({ ...emptyRow(), sizeLabel: r.sizeLabel, ...Object.fromEntries(MEASUREMENTS.map(([k]) => [k, r[k] == null ? "" : String(r[k])])) })),
});
function toRows(rows: RowDraft[]): SizeChartRowInput[] {
  return rows.filter((r) => r.sizeLabel.trim()).map((r) => ({
    sizeLabel: r.sizeLabel.trim(),
    ...Object.fromEntries(MEASUREMENTS.map(([k]) => [k, r[k].trim() === "" ? null : Number(r[k])])),
  }));
}

export default function AdminSizeChartsPage() {
  const t = useT();
  const toast = useToast();
  const can = useAdminCan();
  const demo = useIsDemo();
  const edit = !demo && can("PRODUCT_EDIT");
  const [charts, setCharts] = useState<SizeChartAdmin[] | null>(null);
  const [brands, setBrands] = useState<CatalogBrand[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [formError, setFormError] = useState("");
  const [removing, setRemoving] = useState<SizeChartAdmin | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    try { setCharts(await listSizeCharts(signal)); setError(""); }
    catch (e) { if (!signal?.aborted) setError(e instanceof Error ? e.message : t("Không tải được bảng size.")); }
  }, [t]);
  useEffect(() => {
    const c = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch
    void load(c.signal);
    fetchCatalogBrands(c.signal).then(setBrands).catch(() => {});
    getCategories(c.signal).then(setCategories).catch(() => {});
    return () => c.abort();
  }, [load]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!draft || busy) return;
    const rows = toRows(draft.rows);
    if (!draft.brandId || !draft.categoryId || !rows.length) { setFormError(t("Chọn thương hiệu, danh mục và nhập ít nhất một size.")); return; }
    if (rows.some((r) => MEASUREMENTS.some(([k]) => r[k] != null && !(Number(r[k]) > 0)))) { setFormError(t("Số đo phải lớn hơn 0.")); return; }
    setBusy(true); setFormError("");
    const input = { brandId: Number(draft.brandId), categoryId: Number(draft.categoryId), title: draft.title.trim() || undefined, note: draft.note.trim() || undefined, rows };
    try {
      if (draft.id === null) await createSizeChart(input); else await updateSizeChart(draft.id, input);
      toast.success(t("Đã lưu"));
      setDraft(null);
      await load();
    } catch (e) { setFormError(e instanceof Error ? e.message : t("Không lưu được.")); }
    finally { setBusy(false); }
  }
  async function remove() {
    if (!removing || busy) return;
    setBusy(true);
    try { await deleteSizeChart(removing.id); setRemoving(null); toast.success(t("Đã xóa")); await load(); }
    catch (e) { toast.error(e instanceof Error ? e.message : t("Không xóa được.")); }
    finally { setBusy(false); }
  }
  const setRow = (i: number, patch: Partial<RowDraft>) => setDraft((d) => d && { ...d, rows: d.rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) });

  return (
    <AdminShellB active="products" title={t("Bảng size")} eyebrow="Vận hành">
      <PageHeader title={t("Bảng size")} actions={edit ? <button className="primary" type="button" onClick={() => { setFormError(""); setDraft(emptyDraft()); }}>{t("Tạo bảng size")}</button> : null} />
      {error ? <div className="catalog-error" role="alert"><p>{error}</p><button className="secondary" type="button" onClick={() => void load()}>{t("Thử lại")}</button></div> : null}
      {charts === null && !error ? <p className="en-status" role="status">{t("Đang tải…")}</p> : null}
      {charts && charts.length === 0 ? <div className="order-empty"><strong>{t("Chưa có bảng size")}</strong></div> : null}
      {charts && charts.length > 0 ? (
        <div className="sc-scroll">
          <table className="sc-rows">
            <thead><tr><th>{t("Thương hiệu")}</th><th>{t("Danh mục")}</th><th>{t("Số size")}</th><th /></tr></thead>
            <tbody>
              {charts.map((c) => (
                <tr key={c.id}>
                  <td>{c.brandName}</td><td>{c.categoryName}</td><td>{c.rows.length}</td>
                  <td className="en-actions">
                    {edit ? (<>
                      <button className="secondary btn-sm" type="button" onClick={() => { setFormError(""); setDraft(fromChart(c)); }}>{t("Sửa")}</button>
                      <button className="secondary btn-sm" type="button" onClick={() => setRemoving(c)}>{t("Xóa")}</button>
                    </>) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <AdminModal open={draft !== null} title={draft?.id === null ? t("Tạo bảng size") : t("Sửa bảng size")} size="lg" busy={busy} onClose={() => !busy && setDraft(null)}
        footer={<><button className="secondary" type="button" disabled={busy} onClick={() => setDraft(null)}>{t("Hủy")}</button><button className="primary" type="submit" form="size-chart-form" disabled={busy}>{busy ? t("Đang lưu…") : t("Lưu")}</button></>}>
        {draft ? (
          <form id="size-chart-form" className="catalog-form" onSubmit={submit} noValidate>
            <div className="catalog-field"><label htmlFor="sc-brand">{t("Thương hiệu")}</label>
              <select id="sc-brand" className="catalog-input" value={draft.brandId} disabled={draft.id !== null} onChange={(e) => setDraft({ ...draft, brandId: e.target.value })}>
                <option value="">{t("Chọn")}</option>{brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select></div>
            <div className="catalog-field"><label htmlFor="sc-category">{t("Danh mục")}</label>
              <select id="sc-category" className="catalog-input" value={draft.categoryId} disabled={draft.id !== null} onChange={(e) => setDraft({ ...draft, categoryId: e.target.value })}>
                <option value="">{t("Chọn")}</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.categoryName}</option>)}
              </select></div>
            <div className="catalog-field"><label htmlFor="sc-title">{t("Tiêu đề")}</label>
              <input id="sc-title" className="catalog-input" maxLength={150} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></div>
            <div className="sc-scroll">
              <table className="sc-rows">
                <thead><tr><th>{t("Kích thước")}</th>{MEASUREMENTS.map(([k, label]) => <th key={k}>{t.text(label)}</th>)}<th /></tr></thead>
                <tbody>
                  {draft.rows.map((row, i) => (
                    <tr key={i}>
                      <td><input className="catalog-input" aria-label={t("Kích thước")} maxLength={30} value={row.sizeLabel} onChange={(e) => setRow(i, { sizeLabel: e.target.value })} /></td>
                      {MEASUREMENTS.map(([k, label]) => (
                        <td key={k}><input className="catalog-input" aria-label={t.text(label)} inputMode="decimal" value={row[k]} onChange={(e) => setRow(i, { [k]: e.target.value })} /></td>
                      ))}
                      <td><button className="secondary btn-sm" type="button" aria-label={t("Xóa")} disabled={draft.rows.length === 1} onClick={() => setDraft({ ...draft, rows: draft.rows.filter((_, j) => j !== i) })}>×</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button className="secondary btn-sm" type="button" onClick={() => setDraft({ ...draft, rows: [...draft.rows, emptyRow()] })}>{t("Thêm size")}</button>
            <div className="catalog-field"><label htmlFor="sc-note">{t("Ghi chú")}</label>
              <textarea id="sc-note" className="catalog-input" value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} /></div>
            {formError ? <p className="catalog-error" role="alert">{formError}</p> : null}
          </form>
        ) : null}
      </AdminModal>
      <ConfirmDialog open={removing !== null} title={t("Xóa bảng size này?")} confirmLabel={t("Xóa")} cancelLabel={t("Hủy")} tone="danger" busy={busy} onConfirm={() => void remove()} onClose={() => setRemoving(null)} />
    </AdminShellB>
  );
}
