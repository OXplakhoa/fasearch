"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AdminShellB } from "@/components/admin-b/admin-shell";
import { PageHeader } from "@/components/admin-b/page-header";
import { CardSkeleton, TableSkeleton } from "@/components/admin-b/skeleton";
import { decideStocktake, getStocktake, StocktakeError, statusLabel, type StocktakeDecision, type StocktakeDetail } from "@/lib/admin-stocktake-client";
import { Num, StatusBadge } from "@/components/admin-b/status-badge";
import { formatDateTime } from "@/lib/admin-format";
import { ConfirmDialog } from "@/components/admin-b/confirm-dialog";
import { useAdminCan, useIsDemo } from "@/components/admin-b/use-admin-role";
import { useT } from "@/i18n/provider";
import styles from "../../ton-kho/inventory-detail.module.css";
export default function StocktakeDetailPage() {
  const t = useT();
  const can = useAdminCan();
  const isDemo = useIsDemo();
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";
  const [r, setR] = useState<StocktakeDetail | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [decision, setDecision] = useState<StocktakeDecision["decision"] | null>(null);
  const [reason, setReason] = useState("");
  const [decisionError, setDecisionError] = useState("");
  const [conflict, setConflict] = useState("");
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const reasonInput = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const c = new AbortController();
    getStocktake(id, c.signal).then(setR).catch((e) => { if (!c.signal.aborted) setError(e instanceof Error ? e.message : "Không tải được phiếu kiểm kê."); }).finally(() => { if (!c.signal.aborted) setLoading(false); });
    return () => c.abort();
  }, [id, attempt]);

  function reload() {
    setError("");
    setConflict("");
    setLoading(true);
    setAttempt((value) => value + 1);
  }

  function ask(next: StocktakeDecision["decision"]) {
    setReason("");
    setDecisionError("");
    setDecision(next);
  }

  async function submitDecision() {
    if (!r || !decision || inFlight.current) return;
    if (decision === "REJECT" && !reason.trim()) {
      setDecisionError(t("Nhập lý do từ chối."));
      reasonInput.current?.focus();
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setDecisionError("");
    try {
      const body = decision === "APPROVE" ? { decision, version: r.version } : { decision, version: r.version, reason };
      setR(await decideStocktake(r.stocktakeId, body));
      setDecision(null);
    } catch (failure) {
      const message = failure instanceof Error ? t.text(failure.message) : t("Không xử lý được phiếu kiểm kê.");
      if (failure instanceof StocktakeError && failure.status === 409) {
        setConflict(message);
        setDecision(null);
      } else {
        setDecisionError(message);
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  const canDecide = !isDemo && can("INVENTORY_RECONCILE") && r?.status === "PENDING_APPROVAL";
  const canRecount = !isDemo && can("STOCKTAKE_CREATE");
  const decisionTitle = decision === "REJECT" ? t("Từ chối phiếu kiểm kê?") : t("Duyệt và cập nhật tồn kho?");

  return <AdminShellB active="stocktakes" title="Chi tiết kiểm kê">
    <Link className="back-link" href="/quan-tri/kiem-ke">← Kiểm kê</Link>
    <div className={styles.heading}>
      <PageHeader title={r?.stocktakeCode ?? "Chi tiết kiểm kê"} actions={r ? <>
        <StatusBadge status={r.status} label={statusLabel(r.status)} />
        {canDecide ? <>
          <button className="secondary" type="button" disabled={loading} onClick={() => ask("REJECT")}>{t("Từ chối")}</button>
          {r.snapshotVersioned ? <button className="primary" type="button" disabled={loading || Boolean(conflict)} onClick={() => ask("APPROVE")}>{t("Duyệt và cập nhật tồn")}</button> : null}
        </> : null}
      </> : null} />
    </div>
    {conflict || (r?.status === "PENDING_APPROVAL" && r.snapshotVersioned === false) ? <div className="order-empty" role="status">
      <strong>{conflict || t("Cần kiểm đếm lại.")}</strong>
      <div className="catalog-actions">
        {conflict ? <button type="button" className="secondary" onClick={reload}>{t("Tải lại phiếu")}</button> : null}
        {canRecount && r?.status === "PENDING_APPROVAL" ? <Link className="secondary" href="/quan-tri/kiem-ke/moi">{t("Lập phiếu kiểm kê mới")}</Link> : null}
      </div>
    </div> : null}
    <ConfirmDialog
      open={decision !== null}
      title={decisionTitle}
      confirmLabel={decision === "REJECT" ? t("Từ chối") : t("Duyệt và cập nhật tồn")}
      cancelLabel={t("Hủy")}
      error={decisionError}
      busy={busy}
      onConfirm={submitDecision}
      onClose={() => setDecision(null)}
    >
      {decision === "REJECT" ? <div className="catalog-field">
        <label htmlFor="stocktake-reason">{t("Lý do từ chối")}</label>
        <textarea id="stocktake-reason" className="catalog-input" rows={3} maxLength={1000} required ref={reasonInput}
          value={reason} onChange={(event) => { setReason(event.target.value); setDecisionError(""); }} />
      </div> : null}
    </ConfirmDialog>
    {loading ? <><div className="kpi-row st-kpis"><CardSkeleton height={84} /><CardSkeleton height={84} /><CardSkeleton height={84} /></div><TableSkeleton rows={4} columns={6} /></> : null}
    {error ? <div className="order-empty" role="alert"><strong>Không tải được phiếu kiểm kê</strong><p>{error}</p><Link className="secondary" href="/quan-tri/kiem-ke">Về danh sách</Link></div> : null}
    {r ? <>
      <p className="meta st-sub">{formatDateTime(r.createdAt)} · Ghi chú: {r.note || "Chưa có"}</p>
      {r.decidedAt ? <p className="meta st-sub">{t("Đã xử lý lúc {0}", [formatDateTime(r.decidedAt)])}{r.decisionReason ? ` · ${r.decisionReason}` : ""}</p> : null}
      <div className="kpi-row st-kpis kpi-row-3">
        <div className="kpi-card kpi-blue"><span className="kpi-label">Số dòng</span><span className="kpi-value"><Num tone="blue" value={r.discrepancies.length} /></span></div>
        <div className="kpi-card kpi-amber"><span className="kpi-label">Tổng lệch (tuyệt đối)</span><span className="kpi-value"><Num tone="amber" bold value={r.totalDiscrepancy} /></span></div>
        <div className="kpi-card"><span className="kpi-label">Dòng lệch</span><span className="kpi-value"><Num tone="red" value={r.discrepancies.filter((i) => i.difference !== 0).length} /></span></div>
      </div>
      <div className="table-scroll sticky-head review-table-scroll table-cards" tabIndex={0} aria-label="Dòng kiểm kê"><table className="review-orders-table l3-table stocktake-detail-table"><caption className="sr-only">Lệch = số đếm thực tế − số hệ thống.</caption><thead><tr><th>SKU</th><th>Sản phẩm</th><th className="num">Hệ thống</th><th className="num">Đếm</th><th className="num">Lệch</th></tr></thead><tbody>{r.discrepancies.map((i) => <tr key={i.id}>
        <td data-label="SKU" className="tabnum">{i.skuId}</td>
        <td data-label="Sản phẩm" className="cell-title"><span className="st-name">{i.productName}</span><small className="meta">{[i.color, i.size].filter(Boolean).join(" · ") || "Chưa có màu/cỡ"}{i.barcode ? ` · ${i.barcode}` : ""}</small></td>
        <td data-label="Hệ thống" className="num"><Num tone="ink" dimZero={false} value={i.systemCount} /></td>
        <td data-label="Đếm" className="num"><Num tone="blue" dimZero={false} value={i.actualCount} /></td>
        <td data-label="Lệch" className="num"><Num tone="delta" signed bold value={i.difference} /></td>
      </tr>)}</tbody></table></div>
    </> : null}
  </AdminShellB>;
}
