"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AdminShellB } from "@/components/admin-b/admin-shell";
import { CsvExportButton } from "@/components/admin-b/csv-export-button";
import { LiveSearchField } from "@/components/admin-b/live-search-field";
import { PageHeader } from "@/components/admin-b/page-header";
import { Pager } from "@/components/admin-b/pagination";
import { RowLink } from "@/components/admin-b/row-link";
import { TableSkeleton } from "@/components/admin-b/skeleton";
import { Num, StockBadge } from "@/components/admin-b/status-badge";
import { useLiveSearch } from "@/components/admin-b/use-live-search";
import { getStockPage, getStockSummary, type Page, type Stock, type StockSummary } from "@/lib/admin-stock-client";
import { stockCsvQuery } from "@/lib/admin-csv";
import { searchUrl } from "@/lib/live-search";
import { useT } from "@/i18n/provider";
import { STOCK_STATUSES, stockSort, stockStatus, type StockSort, type StockStatus } from "@/lib/stock-worklist";

type SummaryState = { kind: "loading" } | { kind: "ready"; counts: StockSummary } | { kind: "error" };
const STATUS_LABEL = {
  OUT_OF_STOCK: "Hết hàng",
  LOW_STOCK: "Sắp hết",
  HEALTHY: "Ổn định",
  ATTENTION: "Cần chú ý",
} as const;

export const availableTone = (available: number | null, threshold: number | null) =>
  available === null || available === undefined ? undefined : available <= 0 ? "red" as const : threshold !== null && threshold !== undefined && available <= threshold ? "amber" as const : "green" as const;

const none = <span className="empty-value">—</span>;

export function StockListClient({ initialKeyword, initialPage, initialStatus, initialSort }: {
  initialKeyword: string;
  initialPage: number;
  initialStatus?: StockStatus;
  initialSort?: StockSort;
}) {
  const t = useT();
  const [status, setStatus] = useState(initialStatus);
  const [sort, setSort] = useState(initialSort);
  const [summary, setSummary] = useState<SummaryState>({ kind: "loading" });
  const [summaryAttempt, setSummaryAttempt] = useState(0);
  const live = useLiveSearch<Page<Stock>>({
    initialQuery: initialKeyword,
    initialPage,
    unit: "SKU",
    filtersKey: `${status ?? ""}:${sort ?? ""}`,
    request: (query, page, signal) => {
      const params = new URLSearchParams({ page: String(page), size: "10" });
      if (query) params.set("keyword", query);
      if (status) params.set("status", status);
      if (sort) params.set("sort", sort);
      return getStockPage(params.toString(), signal);
    },
    buildUrl: (query, page) => searchUrl("/quan-tri/ton-kho", {
      keyword: query,
      status,
      sort,
      page: page > 0 ? page : null,
    }),
  });

  useEffect(() => {
    const controller = new AbortController();
    getStockSummary(controller.signal)
      .then((counts) => {
        if (!controller.signal.aborted) setSummary({ kind: "ready", counts });
      })
      .catch(() => {
        if (!controller.signal.aborted) setSummary({ kind: "error" });
      });
    return () => controller.abort();
  }, [summaryAttempt]);

  useEffect(() => {
    function restoreFilters() {
      const query = new URLSearchParams(window.location.search);
      setStatus(stockStatus(query.get("status")));
      setSort(stockSort(query.get("sort")));
    }
    window.addEventListener("popstate", restoreFilters);
    return () => window.removeEventListener("popstate", restoreFilters);
  }, []);

  const rows = live.data?.content ?? [];
  const counts = summary.kind === "ready" ? summary.counts : null;
  return <AdminShellB active="stock" title="Tồn kho">
    <PageHeader
      title="Tồn kho"
      actions={<CsvExportButton dataset="stock" query={stockCsvQuery({ keyword: live.term, status })} />}
    />
    <div className="stock-chips" aria-label={t("Tổng quan tồn kho")} aria-busy={summary.kind === "loading"}>
      {summary.kind === "error" ? <>
        <span className="meta" role="status">{t("Không tải được tổng quan tồn kho.")}</span>
        <button className="secondary" type="button" onClick={() => {
          setSummary({ kind: "loading" });
          setSummaryAttempt((attempt) => attempt + 1);
        }}>{t("Thử lại")}</button>
      </> : <>
        <span className="stock-chip"><span>Tổng SKU</span><Num tone="blue" value={counts?.totalSkus ?? null} /></span>
        <span className="stock-chip"><span>Hết hàng</span><Num tone="red" dimZero={false} value={counts?.outOfStock ?? null} /></span>
        <span className="stock-chip"><span>Sắp hết</span><Num tone="amber" dimZero={false} value={counts?.lowStock ?? null} /></span>
        <span className="stock-chip"><span>Ổn định</span><Num tone="green" dimZero={false} value={counts?.healthyStock ?? null} /></span>
      </>}
    </div>
    <form className="orders-filters l3-filters" role="search" onSubmit={(e) => { e.preventDefault(); live.searchNow(); }}>
      <LiveSearchField
        id="st-keyword"
        label="Tìm kiếm"
        placeholder="Tìm SKU, Barcode, tên, màu, cỡ"
        input={live.inputProps}
        onClear={live.clear}
        showClear={live.typed.length > 0}
      />
      <div className="catalog-field l3-select">
        <label htmlFor="st-status">{t("Trạng thái tồn kho")}</label>
        <select id="st-status" className="catalog-input" value={status ?? ""} onChange={(event) => {
          setStatus(stockStatus(event.target.value));
          live.goToPage(0);
        }}>
          <option value="">{t("Mọi trạng thái tồn kho")}</option>
          {STOCK_STATUSES.map((value) => <option key={value} value={value}>{t(STATUS_LABEL[value])}</option>)}
        </select>
      </div>
      <div className="catalog-field l3-select">
        <label htmlFor="st-sort">{t("Sắp xếp tồn kho")}</label>
        <select id="st-sort" className="catalog-input" value={sort ?? ""} onChange={(event) => {
          setSort(stockSort(event.target.value));
          live.goToPage(0);
        }}>
          <option value="">{t("Mới nhất")}</option>
          <option value="AVAILABLE_ASC">{t("Khả dụng tăng dần")}</option>
          <option value="AVAILABLE_DESC">{t("Khả dụng giảm dần")}</option>
        </select>
      </div>
      {live.typed ? <button className="secondary" type="button" onClick={live.clear}>Đặt lại</button> : null}
      <span className="meta live-search-status" role="status" aria-live="polite">{live.tooShort ? live.statusText : ""}</span>
    </form>
    {live.error ? <div className="order-empty" role="alert"><strong>Không tải được tồn kho</strong><p>{live.error}</p><button className="secondary" type="button" onClick={live.reload}>Thử lại</button></div> : null}
    {live.loading && !live.data ? <TableSkeleton rows={10} columns={7} /> : null}
    {!live.loading && !live.error && rows.length === 0 && live.data ? <div className="order-empty"><strong>Không có SKU khớp</strong><p>{live.term ? `Không tìm thấy SKU cho “${live.term}”. Thử từ khóa khác.` : status ? t("Không có SKU trong trạng thái này.") : "Chưa có SKU nào."}</p></div> : null}
    {rows.length > 0 ? <div className="table-scroll sticky-head review-table-scroll table-cards" tabIndex={0} aria-label="Danh sách tồn kho theo SKU" aria-busy={live.loading}><table className="review-orders-table l3-table"><caption className="sr-only">Danh sách tồn kho theo SKU</caption><thead><tr><th>SKU</th><th>Sản phẩm</th><th className="num">Vật lý</th><th className="num">Tạm giữ</th><th className="num">Khả dụng</th><th className="num">Ngưỡng</th><th className="num">Chờ báo hàng</th><th>Trạng thái</th></tr></thead><tbody>{rows.map((s) => {
      const tone = availableTone(s.availableStock, s.minThreshold);
      const variant = [s.color, s.size].filter(Boolean).join(" · ");
      return <RowLink key={s.skuId} href={`/quan-tri/ton-kho/${s.skuId}`}>
        <td data-label="SKU" className="tabnum"><Link className="text-link" href={`/quan-tri/ton-kho/${s.skuId}`}>{s.skuId}</Link></td>
        <td data-label="Sản phẩm" className="cell-title st-product"><span className="st-name">{s.productName}</span><small className="meta">{variant || "Chưa có màu/cỡ"}{s.barcode ? ` · ${s.barcode}` : ""}</small></td>
        <td data-label="Vật lý" className="num">{s.physicalStock === null ? none : <Num tone="ink" dimZero={false} value={s.physicalStock} />}</td>
        <td data-label="Tạm giữ" className="num">{s.reservedStock === null ? none : <Num tone="violet" value={s.reservedStock} />}</td>
        <td data-label="Khả dụng" className="num">{s.availableStock === null ? none : <Num tone={tone} dimZero={false} bold value={s.availableStock} />}</td>
        <td data-label="Ngưỡng" className="num">{s.minThreshold === null ? none : <Num tone="gray" dimZero={false} value={s.minThreshold} />}</td>
        <td data-label="Chờ báo hàng" className="num">{s.activeAlertCount === null || s.activeAlertCount === undefined ? none : <Num tone="blue" value={s.activeAlertCount} />}</td>
        <td data-label="Trạng thái"><StockBadge available={s.availableStock} threshold={s.minThreshold} /></td>
      </RowLink>;
    })}</tbody></table></div> : null}
    {live.data && rows.length > 0 ? <Pager page={live.page} totalPages={live.data.totalPages} total={live.data.totalElements} unit="SKU" busy={live.loading} onPage={live.goToPage} /> : null}
  </AdminShellB>;
}
