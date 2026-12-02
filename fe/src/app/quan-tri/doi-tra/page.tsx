"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AdminShellB } from "@/components/admin-b/admin-shell";
import { AdminModal } from "@/components/admin-b/modal";
import { ConfirmDialog } from "@/components/admin-b/confirm-dialog";
import { PageHeader } from "@/components/admin-b/page-header";
import { StatusBadge, Num } from "@/components/admin-b/status-badge";
import { TableSkeleton } from "@/components/admin-b/skeleton";
import { useAdminCan, useIsDemo } from "@/components/admin-b/use-admin-role";
import { useT } from "@/i18n/provider";
import { useToast } from "@/components/admin-b/toast";
import { DEMO_READ_ONLY_TOOLTIP } from "@/lib/demo-guard";
import { formatDateTime } from "@/lib/admin-format";
import { recoverAdminReturnActionError, returnApi, refundMethodLabel, returnActionError, returnMoney, returnReasons, returnStatuses, type ReturnDetail, type ReturnSummary } from "@/lib/return-client";
import "@/components/admin-b/r1.css";

type ReturnPage = { content: ReturnSummary[]; counts: { status: string; count: number }[]; totalElements: number; totalPages: number };
const tones = { PENDING: "amber", APPROVED: "blue", RECEIVED: "violet", REFUNDED: "green", REJECTED: "red", CANCELLED: "gray" } as const;
export default function ReturnsPage() {
  const can = useAdminCan(); const toast = useToast();
  const t = useT();
  const isDemo = useIsDemo();
  const canReceive = !isDemo && can("RETURN_PROCESS");
  const processVisible = isDemo || can("RETURN_PROCESS");
  const demoLock = isDemo ? { disabled: true, title: DEMO_READ_ONLY_TOOLTIP, "data-demo-tooltip": DEMO_READ_ONLY_TOOLTIP } : {};
  const openRow = (event: React.MouseEvent, id: number) => { if (!(event.target as HTMLElement).closest("a,button")) void show(id); };
  const reasonLabel = (r: ReturnSummary) => r.fulfillmentStop === "FAILED_DELIVERY" ? t("Giao hàng thất bại")
    : r.fulfillmentStop === "PAID_CANCELLATION" ? t("Hủy đơn đã thanh toán") : returnReasons[r.reason];
  const [data, setData] = useState<ReturnPage | null>(null);
  const [status, setStatus] = useState(""); const [q, setQ] = useState("");
  const [from, setFrom] = useState(""); const [to, setTo] = useState(""); const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true); const [error, setError] = useState("");
  const [selected, setSelected] = useState<ReturnDetail | null>(null);
  const [note, setNote] = useState(""); const [restock, setRestock] = useState<Record<number, string>>({});
  const hasDisposition = selected !== null && (["RECEIVED", "REFUNDED"].includes(selected.status) || (canReceive && selected.status === "APPROVED"));
  const [confirm, setConfirm] = useState(""); const [busy, setBusy] = useState(false); const [actionError, setActionError] = useState("");
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("returnId");
    if (!id || !/^[1-9][0-9]*$/.test(id)) return;
    const controller = new AbortController();
    returnApi<ReturnDetail>(`/api/admin/returns/${id}`, undefined, controller.signal)
      .then((detail) => { setSelected(detail); setRestock({}); })
      .catch((e) => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Không tải được yêu cầu trả hàng."); });
    return () => controller.abort();
  }, []);
  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      setLoading(true);
      const params = new URLSearchParams({ status, q, from, to, page: String(page), size: "20" });
      setData(await returnApi<ReturnPage>(`/api/admin/returns?${params}`, undefined, signal)); setError("");
    } catch (e) { if (!signal?.aborted) setError(e instanceof Error ? e.message : "Không tải được yêu cầu."); }
    finally { if (!signal?.aborted) setLoading(false); }
  }, [status, q, from, to, page]);
  const show = useCallback(async (id: number) => {
    try {
      const detail = await returnApi<ReturnDetail>(`/api/admin/returns/${id}`);
      setSelected(detail); setRestock({}); setNote(""); setActionError("");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Không tải được chi tiết."); }
  }, [toast, setNote]);
  useEffect(() => { const c = new AbortController(); const timer = setTimeout(() => void load(c.signal), 220); return () => { clearTimeout(timer); c.abort(); }; }, [load]);
  useEffect(() => { const params = new URLSearchParams(window.location.search); const id = params.get("id"); const timer = setTimeout(() => { if (params.has("q")) setQ(params.get("q") ?? ""); if (id && /^\d+$/.test(id)) void show(Number(id)); }, 0); return () => clearTimeout(timer); }, [show]);
  const receiptLines = selected?.lines.flatMap(line => {
    const input = restock[line.skuId] ?? "";
    const quantity = Number(input);
    return /^\d+$/.test(input) && Number.isSafeInteger(quantity) && quantity <= line.quantity
      ? [{ skuId: line.skuId, restockQuantity: quantity }]
      : [];
  }) ?? [];
  const receiptReady = !!selected?.lines.length && receiptLines.length === selected.lines.length;

  async function act() {
    if (!selected || busy || isDemo || (confirm === "receive" && (!canReceive || !receiptReady))) return;
    const invalid = returnActionError(confirm, note, selected.refundMethod);
    if (invalid) { setActionError(invalid); return; }
    setBusy(true); setActionError("");
    try {
      const body = confirm === "receive" ? { lines: receiptLines } : confirm === "refund" ? { note } : { action: confirm === "approve" ? "APPROVE" : confirm === "cancel" ? "CANCEL" : "REJECT", note };
      const action = ["approve", "reject", "cancel"].includes(confirm) ? "decision" : confirm;
      await returnApi<ReturnDetail>(`/api/admin/returns/${selected.id}/${action}`, body);
      await show(selected.id);
      setConfirm(""); setNote(""); toast.success("Đã cập nhật yêu cầu trả hàng."); await load();
    } catch (e) {
      await recoverAdminReturnActionError(e, confirm, {
        translate: t.text,
        onMessage: (message) => { setActionError(message); toast.error(message); },
        refetchSelected: () => returnApi<ReturnDetail>(`/api/admin/returns/${selected.id}`),
        onSelected: setSelected,
        refetchList: () => load(),
      });
    }
    finally { setBusy(false); }
  }
  return <AdminShellB title="Trả hàng & hoàn tiền">
    <div className="r1"><PageHeader title="Trả hàng & hoàn tiền" hint="Tiền hoàn dựa trên giá thực trả sau Voucher và điểm. Phí giao hàng được hoàn một lần khi sản phẩm lỗi hoặc không giống mô tả." />
      <div className="r1-pills" aria-label="Lọc trạng thái">{[["", "Tất cả"], ...Object.entries(returnStatuses)].map(([key, label]) => <button className={status === key ? "active" : ""} type="button" key={key} onClick={() => { setStatus(key); setPage(0); }} aria-pressed={status === key}>{label} <span>{key ? data?.counts.find(c => c.status === key)?.count ?? 0 : data?.counts.reduce((n, c) => n + Number(c.count), 0) ?? 0}</span></button>)}</div>
      <div className="r1-filters"><label>Tìm kiếm<input type="search" placeholder="Mã đơn, khách hàng, số điện thoại" value={q} onChange={e => { setQ(e.target.value); setPage(0); }} /></label><label>Từ ngày<input type="date" value={from} max={to || undefined} onChange={e => { setFrom(e.target.value); setPage(0); }} /></label><label>Đến ngày<input type="date" value={to} min={from || undefined} onChange={e => { setTo(e.target.value); setPage(0); }} /></label></div>
      {error ? <div role="alert" className="r1-error">{error}<button type="button" onClick={() => void load()}>Thử lại</button></div> : null}
      {loading ? <TableSkeleton rows={6} columns={7} /> : <div className="table-scroll table-cards"><table className="r1-table"><thead><tr><th>Yêu cầu / Đơn hàng</th><th>Khách hàng</th><th>Lý do</th><th>Tiền hoàn</th><th>Trạng thái</th><th>Ngày gửi</th><th><span className="sr-only">{t("Thao tác")}</span></th></tr></thead><tbody>{data?.content.map(r => <tr key={r.id} className="r1-row" onClick={e => openRow(e, r.id)}><td data-label=""><button type="button" className="r1-id-link" onClick={() => void show(r.id)}>#{r.id} · {r.orderCode}</button></td><td data-label="Khách hàng"><strong>{r.customerName}</strong><small>{r.customerPhone}</small></td><td data-label="Lý do">{reasonLabel(r)}</td><td data-label="Tiền hoàn"><Num value={r.refundAmount} money tone="red" /></td><td data-label="Trạng thái">
        <StatusBadge status={r.status} tone={tones[r.status as keyof typeof tones]} label={t.text(returnStatuses[r.status])} />
        {r.cancelledBy ? <small>{r.cancelledBy === "CUSTOMER" ? t("Khách hàng") : t("Nhân viên")}</small> : null}
      </td><td data-label="Ngày gửi">{formatDateTime(r.createdAt)}</td><td data-label=""><button type="button" className={`r1-row-action${["PENDING", "APPROVED", "RECEIVED"].includes(r.status) ? " is-primary" : ""}`} aria-label={`${["PENDING", "APPROVED", "RECEIVED"].includes(r.status) ? t("Xử lý") : t("Xem")} #${r.id}`} onClick={() => void show(r.id)}>{["PENDING", "APPROVED", "RECEIVED"].includes(r.status) ? t("Xử lý") : t("Xem")}</button></td></tr>)}</tbody></table>{!data?.content.length ? <p className="r1-empty">Chưa có yêu cầu trả hàng phù hợp.</p> : null}</div>}
      <div className="r1-pager"><span>{data?.totalElements ?? 0} yêu cầu</span><button type="button" disabled={page === 0 || loading} onClick={() => setPage(page - 1)}>Trước</button><span>{page + 1} / {Math.max(1, data?.totalPages ?? 1)}</span><button type="button" disabled={loading || page + 1 >= (data?.totalPages ?? 0)} onClick={() => setPage(page + 1)}>Sau</button></div>
    </div>
    <AdminModal open={!!selected} title={selected ? `Trả hàng & hoàn tiền #${selected.id} · ${selected.orderCode}` : "Trả hàng & hoàn tiền"} size="lg" busy={busy} onClose={() => { setSelected(null); setConfirm(""); }} footer={selected && ["PENDING", "APPROVED", "RECEIVED"].includes(selected.status) ? <div className="r1-actions">
      {selected.status === "PENDING" && processVisible ? <><button className="danger" type="button" {...demoLock} onClick={() => { setConfirm("reject"); setActionError(""); }}>Từ chối</button><button className="primary" type="button" {...demoLock} onClick={() => { setConfirm("approve"); setActionError(""); }}>Duyệt</button></> : null}
      {selected.status === "APPROVED" && processVisible ? <><button className="danger" type="button" {...demoLock} onClick={() => { setConfirm("cancel"); setActionError(""); }}>Hủy yêu cầu</button><button className="primary" type="button" {...demoLock} disabled={isDemo || !receiptReady} onClick={() => { setConfirm("receive"); setActionError(""); }}>Đã nhận hàng</button></> : null}
      {selected.status === "RECEIVED" && (isDemo || can("RETURN_REFUND")) ? <button className="primary" type="button" {...demoLock} onClick={() => { setConfirm("refund"); setActionError(""); }}>{selected.refundAttempts?.some(a => ["failed", "canceled"].includes(a.status)) ? "Stripe từ chối hoàn tiền, thử lại" : "Hoàn tiền"}</button> : null}
      {selected.status === "RECEIVED" && !isDemo && !can("RETURN_REFUND") ? <span className="meta">Cần quyền hoàn tiền để thực hiện bước tiếp theo.</span> : null}
    </div> : undefined}>
      {selected ? <div className="r1 r1-detail"><div className="r1-detail-top"><div><strong>{selected.customerName}</strong><p>{selected.customerPhone}</p><Link className="text-link" href={`/quan-tri/don-hang/${selected.orderId}`}>Xem đơn {selected.orderCode} →</Link></div><div className="r1-status-cell"><StatusBadge status={selected.status} tone={tones[selected.status as keyof typeof tones]} label={t.text(returnStatuses[selected.status])} />{selected.cancelledBy ? <small>{selected.cancelledBy === "CUSTOMER" ? t("Khách hàng") : t("Nhân viên")}</small> : null}</div></div>
        <div className="r1-reason"><strong>{reasonLabel(selected)}</strong>{selected.note ? <p>{selected.note}</p> : null}{selected.cancelReason ? <p className="r1-error">Lý do hủy: {selected.cancelReason}</p> : null}{selected.rejectionReason ? <p className="r1-error">Lý do từ chối: {selected.rejectionReason}</p> : null}</div>
        <div className="table-scroll table-cards"><table className="r1-table"><thead><tr><th>Sản phẩm</th><th>SL</th><th>Giá trước giảm</th><th>{t("Giảm giá")}</th><th>Tiền hoàn</th>{hasDisposition ? <th>Nhập lại / Hỏng</th> : null}</tr></thead><tbody>{selected.lines.map(l => <tr key={l.skuId}><td data-label=""><strong>{l.productName}</strong><small>SKU {l.skuId} · {l.variantName}</small></td><td data-label="SL">{l.quantity}</td><td data-label="Giá trước giảm">{returnMoney(l.grossAmount)}</td><td data-label={t("Giảm giá")}>{(l.tierDiscount ?? 0) > 0 ? <div>{t("Hạng thành viên")}: {returnMoney(l.tierDiscount ?? 0)}</div> : null}<small>Voucher: {returnMoney(l.voucherDiscount)}</small><small>{t("Điểm thưởng")}: {returnMoney(l.pointsDiscount)}</small></td><td data-label="Tiền hoàn"><Num value={l.refundAmount} money tone="red" /></td>{hasDisposition ? <td data-label="Nhập lại / Hỏng">{selected.status === "APPROVED" ? <label className="r1-restock">{t("SL nhập lại")}
          <input aria-label={t("SL nhập lại cho SKU {0}", [l.skuId])} type="number" inputMode="numeric" min={0} max={l.quantity} step={1} placeholder={`0–${l.quantity}`} disabled={!canReceive} value={restock[l.skuId] ?? ""} onChange={e => setRestock({ ...restock, [l.skuId]: e.target.value })} />
          {receiptLines.find(line => line.skuId === l.skuId) ? <small>{t("Hỏng {0}", [l.quantity - Number(restock[l.skuId])])}</small> : null}
        </label> : l.restockQuantity === null ? "—" : `${l.restockQuantity} / ${l.quantity - l.restockQuantity}`}</td> : null}</tr>)}</tbody></table></div>
        <div className="r1-summary"><div><span>Tiền hàng thực trả</span><strong>{returnMoney(selected.merchandiseAmount)}</strong></div><div><span>Phí giao hàng hoàn lại</span><strong>{returnMoney(selected.shippingAmount)}</strong></div><div><span>Tổng hoàn · {refundMethodLabel(selected.refundMethod)}</span><Num value={selected.refundAmount} money tone="red" bold /></div></div>
        {!isDemo && selected.photos.length ? <div className="r1-photos">{selected.photos.map(pos => <a key={pos} href={`/api/admin/returns/${selected.id}/photos/${pos}`} target="_blank" rel="noreferrer">{ /* Photo evidence is served through the authenticated BFF. */ }
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/api/admin/returns/${selected.id}/photos/${pos}`} alt={`Ảnh minh chứng ${pos + 1}`} /></a>)}</div> : null}
        {selected.status === "REFUNDED" ? <div className="r1-reason">{selected.refundId ? <strong>Mã hoàn: {selected.refundId}</strong> : null}{selected.refundActor || selected.refundNote ? <p>{[selected.refundActor, selected.refundNote].filter(Boolean).join(" · ")}</p> : null}<p>Thu hồi {selected.earnedReverse} điểm{selected.pointsShortfall != null ? <> · Thiếu {selected.pointsShortfall} điểm</> : null} · Hoàn {selected.redeemedReturn} điểm đã đổi.</p></div> : null}
        {selected.refundAttempts?.length ? <div className="r1-reason"><h3>Lần thử hoàn Stripe</h3><ul>{selected.refundAttempts.map(a => <li key={a.number}>Lần {a.number} · {a.refundId ?? "Chưa có mã"} · {a.status === "succeeded" ? "Thành công" : ["failed", "canceled"].includes(a.status) ? "Stripe từ chối hoàn tiền, thử lại" : "Chờ đối soát"}</li>)}</ul></div> : null}
        <h3>Lịch sử xử lý</h3><ol className="r1-history">{selected.history.map((h, i) => <li key={i}><strong>{returnStatuses[h.status]}</strong><span>{formatDateTime(h.occurredAt)}{h.actor ? ` · ${h.actor}` : null}</span>{h.note ? <p>{h.note}</p> : null}</li>)}</ol>
      </div> : null}
    </AdminModal>
    <ConfirmDialog open={!!confirm} title={{ approve: "Duyệt yêu cầu trả hàng", reject: "Từ chối yêu cầu", cancel: "Hủy yêu cầu đã duyệt", receive: "Xác nhận đã nhận hàng", refund: "Xác nhận hoàn tiền" }[confirm] ?? "Xác nhận"} message={confirm === "refund" ? `Hoàn ${returnMoney(selected?.refundAmount ?? 0)} ${selected?.refundMethod === "STRIPE" ? "về thẻ qua Stripe" : "cho khách bằng hình thức hoàn thủ công qua cửa hàng"}. Tiền hàng ${returnMoney(selected?.merchandiseAmount ?? 0)}, phí giao hàng ${returnMoney(selected?.shippingAmount ?? 0)}.` : confirm === "receive" ? undefined : "Kiểm tra thông tin trước khi xác nhận."} confirmLabel={confirm === "refund" ? "Xác nhận hoàn tiền" : "Xác nhận"} tone={["reject", "cancel"].includes(confirm) ? "danger" : "primary"} busy={busy} error={actionError} onClose={() => setConfirm("")} onConfirm={() => void act()}>
      {confirm === "receive" ? <ul className="r1-confirm-lines">{selected?.lines.map(l => <li key={l.skuId}>{l.productName} · {t("Nhập lại {0}, hỏng {1}", [restock[l.skuId], l.quantity - Number(restock[l.skuId])])}</li>)}</ul> : <label className="r1-note">{confirm === "reject" ? "Lý do từ chối (bắt buộc)" : confirm === "cancel" ? "Lý do hủy yêu cầu (bắt buộc)" : confirm === "refund" && selected?.refundMethod !== "STRIPE" ? "Ghi chú chứng từ hoàn tiền (bắt buộc)" : "Ghi chú"}<textarea value={note} maxLength={1000} disabled={busy} onChange={e => setNote(e.target.value)} /></label>}
    </ConfirmDialog>
  </AdminShellB>;
}
