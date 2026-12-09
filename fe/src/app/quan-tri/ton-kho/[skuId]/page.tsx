"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AdminShellB } from "@/components/admin-b/admin-shell";
import { CardSkeleton } from "@/components/admin-b/skeleton";
import { Num, StockBadge } from "@/components/admin-b/status-badge";
import { PageHeader } from "@/components/admin-b/page-header";
import { getStock, StockError, updateStockThreshold, type Stock } from "@/lib/admin-stock-client";
import { availableTone } from "../stock-client";

import { ConfirmDialog } from "@/components/admin-b/confirm-dialog";
import { useAdminCan, useIsDemo } from "@/components/admin-b/use-admin-role";
import { useT } from "@/i18n/provider";

import styles from "../inventory-detail.module.css";
export default function StockDetailPage() {
  const t = useT();
  const can = useAdminCan();
  const isDemo = useIsDemo();
  const params = useParams<{ skuId: string }>();
  const id = params?.skuId ?? "";
  const [s, setS] = useState<Stock | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [threshold, setThreshold] = useState("");
  const [editError, setEditError] = useState("");
  const [busy, setBusy] = useState(false);
  const [stale, setStale] = useState(false);
  const inFlight = useRef(false);
  const thresholdInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const c = new AbortController();
    getStock(id, c.signal).then(setS).catch((e) => { if (!c.signal.aborted) setError(e instanceof Error ? e.message : "Không tải được SKU."); }).finally(() => { if (!c.signal.aborted) setLoading(false); });
    return () => c.abort();
  }, [id]);
  function openThreshold() {
    setThreshold(String(s?.minThreshold ?? ""));
    setEditError("");
    setStale(false);
    setEditing(true);
  }

  async function saveThreshold() {
    if (inFlight.current || !s || s.minThreshold === null || stale) return;
    const value = Number(threshold);
    if (!/^\d+$/.test(threshold) || !Number.isSafeInteger(value) || value > 2_147_483_647) {
      setEditError(t("Nhập ngưỡng nguyên từ 0 đến 2.147.483.647."));
      thresholdInput.current?.focus();
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setEditError("");
    try {
      setS(await updateStockThreshold(s.skuId, { minThreshold: value, expectedThreshold: s.minThreshold }));
      setEditing(false);
    } catch (failure) {
      setEditError(failure instanceof Error ? t.text(failure.message) : t("Không lưu được ngưỡng tồn."));
      if (failure instanceof StockError && failure.status === 409) setStale(true);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function refreshThreshold() {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      const latest = await getStock(id);
      setS(latest);
      setThreshold(String(latest.minThreshold ?? ""));
      setEditError("");
      setStale(false);
    } catch {
      setEditError(t("Không tải được ngưỡng tồn."));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  const variant = s ? [s.color, s.size].filter(Boolean).join(" · ") : "";
  return <AdminShellB active="stock" title="Chi tiết tồn kho">
    <Link className="back-link" href="/quan-tri/ton-kho">← Tồn kho</Link>
    <div className={styles.heading}>
      <PageHeader
        title={s ? s.productName : "Chi tiết tồn kho"}
        actions={s && !isDemo ? <>
          {s.minThreshold !== null && can("INVENTORY_RECONCILE") ? <button type="button" className="secondary" onClick={openThreshold}>{t("Sửa ngưỡng tồn")}</button> : null}
          {can("INVENTORY_RECEIPT_CREATE") ? <Link className="primary" href={`/quan-tri/phieu-nhap/moi?sku=${s.skuId}`}>Tạo phiếu nhập</Link> : null}
        </> : null}
      />
    </div>
    <ConfirmDialog
      open={editing}
      title={t("Sửa ngưỡng tồn")}
      confirmLabel={stale ? t("Tải lại ngưỡng") : t("Lưu ngưỡng")}
      cancelLabel={t("Hủy")}
      error={editError}
      busy={busy}
      onConfirm={stale ? refreshThreshold : saveThreshold}
      onClose={() => setEditing(false)}
    >
      <div className="catalog-field">
        <label htmlFor="stock-threshold">{t("Ngưỡng tối thiểu")}</label>
        <input id="stock-threshold" className="catalog-input" inputMode="numeric" maxLength={10} ref={thresholdInput}
          value={threshold} onChange={(event) => { setThreshold(event.target.value); if (!stale) setEditError(""); }} />
      </div>
    </ConfirmDialog>
    {loading ? <CardSkeleton height={120} /> : null}
    {error ? <div className="order-empty" role="alert"><strong>Không tải được SKU</strong><p>{error}</p><Link className="secondary" href="/quan-tri/ton-kho">Về danh sách</Link></div> : null}
    {s ? <>
      <p className="meta st-sub">SKU <span className="tabnum">{s.skuId}</span> · {variant || "Chưa có màu/cỡ"} · {s.barcode ?? "Chưa có Barcode"} · <StockBadge available={s.availableStock} threshold={s.minThreshold} /></p>
      <div className="kpi-row st-kpis">
        <div className="kpi-card"><span className="kpi-label">Tồn vật lý</span><span className="kpi-value"><Num tone="ink" dimZero={false} value={s.physicalStock} /></span></div>
        <div className="kpi-card kpi-violet"><span className="kpi-label">Tạm giữ</span><span className="kpi-value"><Num tone="violet" value={s.reservedStock} /></span></div>
        <div className="kpi-card"><span className="kpi-label">Khả dụng</span><span className="kpi-value"><Num tone={availableTone(s.availableStock, s.minThreshold)} dimZero={false} bold value={s.availableStock} /></span></div>
        <div className="kpi-card"><span className="kpi-label">Ngưỡng tối thiểu</span><span className="kpi-value"><Num tone="gray" dimZero={false} value={s.minThreshold} /></span></div>
        <div className="kpi-card"><span className="kpi-label">Chờ báo hàng</span><span className="kpi-value"><Num tone="blue" dimZero={false} value={s.activeAlertCount ?? 0} /></span></div>
      </div>
    </> : null}
  </AdminShellB>;
}
