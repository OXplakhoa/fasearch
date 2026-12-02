"use client";
import { sourceT } from "@/i18n/translate";
import { useT } from "@/i18n/provider";
import { useEffect, useRef, useState } from "react";
import { applyWithdrawnReturn, returnApi, refundMethodLabel, refundStatus, returnMoney, returnReasons, returnStatuses, type CustomerReturns, type ReturnDetail } from "@/lib/return-client";
import ac from "@/components/account/account-cards.module.css";
import "./returns.css";

type Item = { skuId: number; productName: string; quantity: number };
export function ReturnSection({ orderId, items, status, refundMethod }: { orderId: number; items: Item[]; status: string; refundMethod: string | null }) {
  const t = useT();
  const picker = useRef<HTMLInputElement>(null);
  const [data, setData] = useState<CustomerReturns | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [quantities, setQuantities] = useState<Record<number, number>>({});
  const [reason, setReason] = useState("WRONG_SIZE");
  const [note, setNote] = useState("");
  const [photos, setPhotos] = useState<{ contentType: string; data: string; name: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [requestId, setRequestId] = useState("");
  const [sent, setSent] = useState(false);
  const [confirmWithdrawId, setConfirmWithdrawId] = useState<number | null>(null);
  const [withdrawing, setWithdrawing] = useState(false);
  const orderReturnsUrl = `/api/customer-commerce/returns/orders/${orderId}`;
  useEffect(() => {
    if (!["COMPLETED", "RETURNED"].includes(status)) return;
    const controller = new AbortController();
    returnApi<CustomerReturns>(orderReturnsUrl, undefined, controller.signal).then(setData).catch(e => { if (!controller.signal.aborted) setError(sourceT.error(e)); });
    return () => controller.abort();
  }, [orderReturnsUrl, status]);
  if (!["COMPLETED", "RETURNED"].includes(status)) return null;
  async function choosePhotos(files: FileList | null) {
    setError("");
    if (!files) return;
    if (files.length + photos.length > 3 || [...files].some(f => !["image/png", "image/jpeg"].includes(f.type) || f.size > 5 * 1024 * 1024)) { setError(t("Chọn tối đa 3 ảnh PNG/JPG, mỗi ảnh không quá 5MB.")); return; }
    try {
      const result = await Promise.all([...files].map(file => new Promise<{ contentType: string; data: string; name: string }>((resolve, reject) => {
        const reader = new FileReader(); reader.onerror = () => reject(new Error(t("Không đọc được ảnh.")));
        reader.onload = () => resolve({ name: file.name, contentType: file.type, data: String(reader.result).split(",")[1] }); reader.readAsDataURL(file);
      })));
      setPhotos(current => [...current, ...result]);
    } catch (e) { setError(e instanceof Error ? t.error(e) : t("Không đọc được ảnh.")); }
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault(); if (busy) return;
    const lines = Object.entries(quantities).filter(([, quantity]) => quantity > 0).map(([skuId, quantity]) => ({ skuId: Number(skuId), quantity }));
    if (!lines.length) { setError(t("Chọn ít nhất một sản phẩm cần đổi/trả.")); return; }
    setBusy(true); setError("");
    try {
      await returnApi("/api/customer-commerce/returns", { orderId, requestId, reason, note, lines, photos: photos.map(({ contentType, data }) => ({ contentType, data })) });
      setOpen(false); setSent(true);
      setQuantities({}); setReason("WRONG_SIZE"); setNote(""); setPhotos([]);
      setData(await returnApi<CustomerReturns>(orderReturnsUrl));
    } catch (e) { setError(e instanceof Error ? t.error(e) : t("Không gửi được yêu cầu.")); }
    finally { setBusy(false); }
  }

  async function withdraw(id: number) {
    if (withdrawing) return;
    setWithdrawing(true);
    setError("");
    try {
      const withdrawn = await returnApi<ReturnDetail>(`/api/customer-commerce/returns/${id}/withdraw`, {});
      setConfirmWithdrawId(null);
      setSent(false);
      setData(current => applyWithdrawnReturn(current, withdrawn));
      const latest = await returnApi<CustomerReturns>(orderReturnsUrl).catch(() => null);
      if (latest) setData(latest);
    } catch (e) {
      if (e instanceof Error && "status" in e && e.status === 409) {
        const latest = await returnApi<CustomerReturns>(orderReturnsUrl).catch(() => null);
        if (latest) {
          setData(latest);
          setConfirmWithdrawId(null);
          setError(sourceT("Yêu cầu này đã được xử lý."));
          return;
        }
      }
      setError(sourceT.error(e));
    } finally {
      setWithdrawing(false);
    }
  }
  return <section className={`${ac.card} sfReturns`} aria-labelledby="return-title">
    <div className={ac.head}><p className={ac.eyebrow}>{t("Đổi/trả")}</p><h2 id="return-title" className={ac.title}>{t("Yêu cầu đổi/trả")}</h2>
      <p className={ac.lead}>{t("Gửi yêu cầu trong")}{" "}{data?.windowDays ?? 7} {" "}{t.count("ngày kể từ khi hoàn tất đơn. Stripe được hoàn tự động; các phương thức khác được cửa hàng hoàn thủ công.", data?.windowDays ?? 7)}</p>
      {data && data.refundedAmount > 0 ? <p className={ac.lead}><strong>{t.text(refundStatus(data.refundedAmount, data.paidAmount))}</strong> {" "}{t("· Đã hoàn")}{" "}{returnMoney(data.refundedAmount)} {" "}{t("/ Đã trả")}{" "}{returnMoney(data.paidAmount)}</p> : null}
      {data?.partiallyReturned ? <span className={`${ac.chip} sfReturnPartial`}>{t("Đã trả một phần")}</span> : null}
    </div>
    {error ? <p className={ac.alert} role="alert">{t.text(error)}</p> : null}
    {sent ? <p role="status" className={ac.meta}>{t("Đã gửi yêu cầu. Cửa hàng sẽ kiểm tra và phản hồi tại đây.")}</p> : null}
    {!data && !error ? <p role="status">{t("Đang tải thông tin đổi/trả…")}</p> : null}
    {data?.eligible && !open ? <button type="button" className={ac.secondary} onClick={() => { setOpen(true); setError(""); setRequestId(crypto.randomUUID()); }}>{t("Yêu cầu đổi/trả")}</button> : null}
    {data && !data.eligible && data.requests.length === 0 ? <p className={ac.meta}>{data.completedAt ? t("Đơn đã hết thời hạn đổi/trả.") : t("Chưa có thời điểm hoàn tất để xác định thời hạn. Vui lòng liên hệ cửa hàng.")}</p> : null}
    {open ? <form onSubmit={submit} className="sfReturnForm"><fieldset disabled={busy}>
      <legend>{t("Chọn sản phẩm và số lượng")}</legend>
      <p>{t("Phương thức hoàn:")}{" "}{t.text(refundMethodLabel(refundMethod))}</p>
      {items.map(item => { const max = data?.lines.find(l => l.skuId === item.skuId)?.remaining ?? 0;
        return <label className="sfReturnLine" key={item.skuId}><span>{item.productName}<small>SKU {item.skuId} {" "}{t("· Còn có thể trả:")}{" "}{max}</small></span><input className={ac.input} type="number" aria-label={t("Số lượng trả {0}", [item.skuId])} min={0} max={max} value={quantities[item.skuId] ?? 0} disabled={max === 0 || busy} onChange={e => setQuantities({ ...quantities, [item.skuId]: Number(e.target.value) })} /></label>;
      })}
      <label className={ac.field}>{t("Lý do")}<select aria-label={t("Lý do")} className={ac.input} value={reason} onChange={e => setReason(e.target.value)}>{Object.entries(returnReasons).map(([key, label]) => <option key={key} value={key}>{t.text(label)}</option>)}</select></label>
      <label className={ac.field}>{t("Ghi chú")}{reason === "OTHER" ? t(" (bắt buộc)") : ""}<textarea aria-label={t("Ghi chú")} className={ac.input} value={note} required={reason === "OTHER"} maxLength={1000} onChange={e => setNote(e.target.value)} /></label>
      <div className={ac.field}><span>{t("Ảnh minh chứng (tối đa 3 ảnh PNG/JPG, 5MB/ảnh)")}</span><input ref={picker} type="file" hidden aria-label={t("Chọn ảnh minh chứng")} accept="image/png,image/jpeg" multiple onChange={e => { void choosePhotos(e.target.files); e.target.value = ""; }} /><button type="button" className={ac.secondary} disabled={photos.length >= 3} onClick={() => picker.current?.click()}>{t("Chọn ảnh")}</button></div>
      {photos.length ? <ul className="sfReturnFiles">{photos.map((p, i) => <li key={`${p.name}-${i}`}><span>{p.name}</span><button className={ac.secondary} type="button" aria-label={t("Xóa ảnh {0}", [p.name])} onClick={() => setPhotos(current => current.filter((_, index) => index !== i))}>{t("Xóa")}</button></li>)}</ul> : <p className={ac.meta}>{t("Chưa chọn ảnh")}</p>}
      <p className={ac.meta}>{t("Tiền hoàn được tính từ giá thực trả sau Voucher và điểm. Phí giao hàng chỉ được hoàn một lần khi sản phẩm lỗi hoặc không giống mô tả. Chọn hàng để cửa hàng xem xét hoàn tiền sau khi nhận lại.")}</p>
      <div className={ac.actions}><button className={ac.primary} type="submit">{busy ? t("Đang gửi…") : t("Gửi yêu cầu")}</button><button className={ac.secondary} type="button" onClick={() => setOpen(false)}>{t("Đóng")}</button></div>
    </fieldset></form> : null}
    {data?.requests.map(r => <article className="sfReturnHistory" key={r.id}><h3 aria-live="polite">{t("Yêu cầu #")}{r.id} · {t.text(returnStatuses[r.status])}</h3><p>{t.text(returnReasons[r.reason])}{r.note ? ` · ${r.note}` : ""}</p>
      <ul>{r.lines.map(l => <li key={l.skuId}>{l.productName} {" "}{t("×")}{" "}{l.quantity}{r.status !== "CANCELLED" ? ` · ${returnMoney(l.refundAmount)}` : null}</li>)}</ul>
      {r.status !== "CANCELLED" ? <>
        <p>{t("Tiền hàng:")}{" "}{returnMoney(r.merchandiseAmount)} {" "}{t("· Phí giao hàng:")}{" "}{returnMoney(r.shippingAmount)}</p><p><strong>{r.status === "REFUNDED" ? t("Đã hoàn") : t("Dự kiến hoàn")}: {returnMoney(r.refundAmount)}</strong> · {t.text(refundMethodLabel(r.refundMethod))}</p>
      </> : null}
      {r.cancelReason ? <p className={ac.alert}>{t("Lý do hủy:")}{" "}{r.cancelReason}</p> : null}
      {r.rejectionReason ? <p className={ac.alert}>{t("Lý do từ chối:")}{" "}{r.rejectionReason}</p> : null}
      {r.status === "REFUNDED" ? <p>{t("Đã hoàn")}{" "}{returnMoney(r.refundAmount)} {" "}{t("· Thu hồi")}{" "}{r.earnedReverse} {" "}{t.count("điểm (thiếu", r.earnedReverse)}{" "}{r.pointsShortfall}{t(") · Hoàn lại")}{" "}{r.redeemedReturn} {" "}{t.count("điểm đã đổi.", r.redeemedReturn)}</p> : null}
      <ol>{r.history.map((h, i) => <li key={i}>{new Date(h.occurredAt).toLocaleString(t.locale)} · {t.text(returnStatuses[h.status])}{h.note ? ` · ${h.note}` : ""}</li>)}</ol>
      {r.status === "PENDING" ? confirmWithdrawId === r.id ? <div className="sfReturnConfirm" role="group" aria-label={t("Hủy yêu cầu này?")}>
        <p className={ac.label}>{t("Hủy yêu cầu này?")}</p>
        <div className={ac.actions}>
          <button type="button" className={ac.primary} disabled={busy || withdrawing} aria-busy={withdrawing} onClick={() => void withdraw(r.id)}>
            {withdrawing ? t("Đang hủy…") : t("Xác nhận hủy")}
          </button>
          <button type="button" className={ac.secondary} disabled={withdrawing} onClick={() => setConfirmWithdrawId(null)}>
            {t("Giữ yêu cầu")}
          </button>
        </div>
      </div> : <div className={ac.actions}>
        <button type="button" className={ac.secondary} disabled={busy || withdrawing} onClick={() => { setConfirmWithdrawId(r.id); setError(""); }}>
          {t("Hủy yêu cầu")}
        </button>
      </div> : null}
    </article>)}
  </section>;
}
