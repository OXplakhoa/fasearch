"use client";
import { currentCustomerLoginHref } from "@/lib/customer-auth-return";
import { sourceT } from "@/i18n/translate";
import { useT } from "@/i18n/provider";
import { tierBreakdown } from "@/lib/tier-breakdown";
import type { Translator } from "@/i18n/translate";

import { BuyAgain } from "@/components/customer-commerce/buy-again";
import Link from "next/link";
import { ReturnSection } from "./return-section";
import { OrderLineReview } from "./order-line-review";
import { reviewEntryLineIndices } from "@/lib/order-line-review";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ProductLineImage } from "@/components/customer-commerce/product-line-image";
import "@/components/customer-auth/auth.css";
import ac from "@/components/account/account-cards.module.css";
import { PriceTag } from "@/components/storefront/price-tag";
import { cancelCustomerOrder, fetchCustomerOrder } from "@/lib/customer-commerce-client";
import { createStripeCheckout, createVnpayCheckout, fetchPaymentAttempt } from "@/lib/customer-payments-client";
import {
  CommerceError,
  orderStatusText,
  paymentAttemptStatusText,
  type CustomerOrderDetail,
  type PaymentAttempt,
} from "@/lib/customer-commerce";
import { paymentMethodLabel } from "@/lib/commerce";
import { parseCustomerOrderNote } from "@/lib/order-recipient";
import { parsePayAttemptHint, repayProviders, unpaidMethodName } from "@/lib/order-payment-mode";

function dateText(value: string, t: Translator): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return t("Chưa cập nhật");
  return d.toLocaleString(t.locale, { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function clientImageUrl(url?: string | null): string | null {
  if (!url || typeof url !== "string") return null;
  const trimmed = url.trim();
  const m = trimmed.match(/^\/api\/v1\/products\/images\/(.+)$/);
  if (m) return `/api/catalog/product-images/${m[1]}`;
  const s = trimmed.match(/^\/api\/v1\/sourcing\/images\/(.+)$/);
  if (s) return `/api/sourcing/images/${s[1]}`;
  return trimmed;
}

function paidMethodName(method: string, t: Translator): string {
  if (method === "STRIPE") return "Stripe";
  if (method === "VNPAY" || method === "VNPAY_QR") return "VNPay";
  if (method === "MOMO") return "MoMo";
  if (method === "BANK_TRANSFER") return t("Chuyển khoản");
  if (method === "E_WALLET") return t("Ví điện tử");
  if (method === "CASH") return t("Tiền mặt");
  try {
    return paymentMethodLabel(method);
  } catch {
    return method;
  }
}

function isPaidOrder(order: CustomerOrderDetail | null): boolean {
  return order?.paymentStatus === "PAID";
}

export default function OrderDetailPage() {
  const t = useT();
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const id = typeof params?.id === "string" ? params.id : "";
  const [order, setOrder] = useState<CustomerOrderDetail | null>(null);
  const tier = tierBreakdown(order, t);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [errorStatus, setErrorStatus] = useState(0);
  const [cancelError, setCancelError] = useState("");
  const [reason, setReason] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [storedAttempt, setStoredAttempt] = useState<PaymentAttempt | null>(null);
  const [paying, setPaying] = useState<"" | "STRIPE" | "VNPAY">("");
  const [payError, setPayError] = useState("");
  const busy = useRef(false);
  const errorRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    if (!/^\d+$/.test(id)) {
      setError(sourceT("Mã đơn hàng không hợp lệ."));
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    setCancelError("");
    try {
      setOrder(await fetchCustomerOrder(id));
    } catch (failure) {
      const status = failure instanceof CommerceError ? failure.status : 0;
      setErrorStatus(status);
      if (status === 401) {
        router.replace(currentCustomerLoginHref());
        return;
      }
      setError(failure instanceof Error ? sourceT.error(failure) : sourceT("Không tải được thông tin đơn hàng."));
    } finally {
      setLoading(false);
    }
  }, [id, router]);

  useEffect(() => {
    void Promise.resolve().then(() => load());
  }, [load]);

  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  async function cancel() {
    if (!order || busy.current) return;
    if (!confirming) {
      setConfirming(true);
      setCancelError("");
      return;
    }
    if (!reason.trim()) {
      setCancelError(t("Vui lòng nhập lý do hủy đơn hàng."));
      return;
    }
    busy.current = true;
    setCancelling(true);
    setCancelError("");
    try {
      const updated = await cancelCustomerOrder(String(order.orderId), reason.trim());
      setOrder(updated);
      setStoredAttempt(null);
      try {
        const hint = parsePayAttemptHint(sessionStorage.getItem("fasearch:pay-attempt"));
        if (hint?.orderId === updated.orderId) sessionStorage.removeItem("fasearch:pay-attempt");
      } catch { /* storage unavailable */ }
      setConfirming(false);
      setReason("");
    } catch (failure) {
      setCancelError(failure instanceof Error ? t.error(failure) : t("Không hủy được đơn hàng."));
    } finally {
      busy.current = false;
      setCancelling(false);
    }
  }

  useEffect(() => {
    if (!order || repayProviders(order).length === 0) return;
    try {
      const raw = sessionStorage.getItem("fasearch:pay-attempt");
      if (!raw) return;
      const ref = JSON.parse(raw) as { attemptId?: number; orderId?: number };
      if (ref?.orderId !== order.orderId || !ref?.attemptId) return;
      fetchPaymentAttempt(String(ref.attemptId)).then(setStoredAttempt).catch(() => { /* best-effort hint */ });
    } catch { /* storage unavailable */ }
  }, [order]);

  async function payOnline(provider: "STRIPE" | "VNPAY") {
    if (!order || paying) return;
    setPaying(provider); setPayError("");
    try {
      if (storedAttempt?.provider === provider && storedAttempt.checkoutUrl
        && (storedAttempt.status === "CREATED" || storedAttempt.status === "PENDING")) {
        window.location.assign(storedAttempt.checkoutUrl);
        return;
      }
      const key = `pay-order-${order.orderId}-${provider}`.slice(0, 100);
      const attempt = provider === "STRIPE"
        ? await createStripeCheckout(order.orderId, key)
        : await createVnpayCheckout(order.orderId, key);
      if (!attempt.checkoutUrl) throw new Error(t("Chưa mở được trang thanh toán. Thử lại nhé."));
      try {
        sessionStorage.setItem("fasearch:pay-attempt", JSON.stringify({ attemptId: attempt.attemptId, orderId: order.orderId, provider }));
      } catch { /* best-effort return hint */ }
      window.location.assign(attempt.checkoutUrl);
    } catch (failure) {
      setPayError(failure instanceof Error ? t.error(failure) : t("Chưa mở được trang thanh toán. Thử lại nhé."));
    } finally {
      setPaying("");
    }
  }

  const paid = isPaidOrder(order);
  const repay = repayProviders(order);
  const unpaidMethod = unpaidMethodName(order?.checkoutPaymentMode);
  const partialRefund = (order?.refundedAmount ?? 0) > 0 && (order?.refundedAmount ?? 0) < (order?.paidAmount ?? 0);
  const recipientNote = parseCustomerOrderNote(order?.note);
  const cancellable = order && (order.status === "PENDING" || order.status === "CONFIRMED") && !paid;
  const orderDisplayCode = order ? (order.orderCode || t("Đơn hàng #{0}", [order.orderId])) : `#${id}`;
  const reviewLineIndices = order ? reviewEntryLineIndices(order.status, order.items) : new Set<number>();

  return (
    <>
          <Link className={ac.link} href="/don-hang">
            {t("← Quay lại danh sách đơn hàng")}</Link>

          <div className={ac.pageWide} style={{ marginTop: 16 }}>
            {loading ? (
              <section className={ac.card} aria-labelledby="order-loading">
                <div className={ac.head}>
                  <p className={ac.eyebrow}>{t("Đơn hàng")}</p>
                  <h2 id="order-loading" className={ac.title}>{t("Đang tải đơn hàng")}</h2>
                </div>
                <div className={ac.group} role="status">
                  <div className={ac.skeleton} />
                  <div className={ac.skeleton} />
                  <p className={ac.meta}>{t("Đang tải thông tin đơn hàng…")}</p>
                </div>
              </section>
            ) : null}

            {error ? (
              <div ref={errorRef} tabIndex={-1} className={ac.card} role="alert">
                <div className={ac.head}>
                  <p className={ac.eyebrow}>{t("Đơn hàng")}</p>
                  <h2 className={ac.title}>{errorStatus === 403 ? t("Không có quyền xem đơn này") : t("Không tải được đơn hàng")}</h2>
                  <p className={ac.lead}>{errorStatus === 403
                    ? t("Đơn hàng này thuộc về khách hàng khác hoặc vai trò tài khoản hiện tại không được phép truy cập.")
                    : t.text(error)}</p>
                </div>
                <div className={ac.actions}>
                  {errorStatus === 403 ? (
                    <>
                      <Link className={ac.primary} href="/don-hang">{t("Về danh sách đơn của bạn")}</Link>
                      <Link className={ac.secondary} href="/quan-tri/don-hang">{t("Mở quản trị đơn hàng")}</Link>
                    </>
                  ) : (
                    <button className={ac.secondary} type="button" onClick={load}>
                      {t("Thử lại")}</button>
                  )}
                </div>
              </div>
            ) : null}

            {order ? (
              <>
                <section className={ac.card} aria-label={t("Đơn {0}", [orderDisplayCode])}>
                  <div className={ac.head}>
                    <p className={ac.eyebrow}>{t("01 · Tổng quan")}</p>
                    <h2 className={ac.title}>{orderDisplayCode}</h2>
                    <p className={ac.lead}>{t("Đặt lúc:")}{" "}{dateText(order.createdAt, t)} · <span className={ac.chip}>{t.text(orderStatusText(order.status))}</span></p>
                  </div>
                  <div className={ac.actions}>
                    {order.sourcingRequestId ? (
                      <Link className={ac.secondary} href={`/tai-khoan/yeu-cau-tim-hang/${order.sourcingRequestId}`}>
                        {t("Xem yêu cầu tìm hàng")}
                      </Link>
                    ) : (
                      <BuyAgain orderId={order.orderId} items={order.items.filter((i): i is typeof i & { skuId: number } => i.skuId !== null)} />
                    )}
                  </div>
                </section>

                <section className={ac.card} aria-labelledby="order-items">
                  <div className={ac.head}>
                    <p className={ac.eyebrow}>{t("02 · Sản phẩm")}</p>
                    <h2 id="order-items" className={ac.title}>{t("Danh sách sản phẩm")}</h2>
                  </div>
                  <ul className={ac.list}>
                    {order.items.map((line, index) => {
                      const img = clientImageUrl(line.imageUrl);
                      return (
                        <li key={line.skuId ?? `sourcing-${index}`} className={ac.itemRow}>
                          <span style={{ display: "flex", gap: 12, minWidth: 0 }}>
                            {line.productId ? (
                              <Link href={`/san-pham/${line.productId}`} tabIndex={-1} aria-hidden="true" style={{ flex: "none" }}>
                                <ProductLineImage src={img} alt="" style={{ width: 56, height: 72, objectFit: "cover", borderRadius: 4, background: "var(--st-select)", display: "block" }} />
                              </Link>
                            ) : <ProductLineImage src={img} alt="" style={{ width: 56, height: 72, objectFit: "cover", borderRadius: 4, background: "var(--st-select)", flex: "none" }} />}
                            <span style={{ minWidth: 0 }}>
                              {line.productId ? (
                                <Link className={ac.link} href={`/san-pham/${line.productId}`} style={{ display: "block", fontSize: 14, fontWeight: 650, textDecoration: "none", color: "inherit" }}>{line.productName || t("Sản phẩm")}</Link>
                              ) : <strong style={{ display: "block", fontSize: 14 }}>{line.productName || t("Sản phẩm")}</strong>}
                              <span className={ac.meta} style={{ display: "block", marginTop: 4 }}>
                                {[line.color, line.size].filter(Boolean).join(" · ") || t("Phân loại tiêu chuẩn")}
                                {" · "}{t("Số lượng:")}{" "}{line.quantity}
                                {" · "}{t("Đơn giá:")}{" "}{line.unitPrice.toLocaleString("vi-VN")}đ
                                {(line.tierDiscountAmount ?? 0) > 0
                                  ? ` · ${t("Hạng thành viên")}: −${(line.tierDiscountAmount ?? 0).toLocaleString("vi-VN")}đ`
                                  : ""}
                                {order.voucherCode && line.discountAmount > 0
                                  ? t(" · Giảm voucher: {0}đ", [line.discountAmount.toLocaleString("vi-VN")])
                                  : ""}
                                {(line.pointsDiscountAmount ?? 0) > 0
                                  ? t(" · Giảm điểm: {0}đ", [(line.pointsDiscountAmount ?? 0).toLocaleString("vi-VN")])
                                  : ""}
                              </span>
                              {reviewLineIndices.has(index) && line.productId ? <OrderLineReview productId={line.productId} productName={line.productName} /> : null}
                            </span>
                          </span>
                          <PriceTag value={line.totalPrice} />
                        </li>
                      );
                    })}
                  </ul>
                </section>

                <section className={ac.card} aria-labelledby="order-shipping">
                  <div className={ac.head}>
                    <p className={ac.eyebrow}>{t("03 · Giao nhận")}</p>
                    <h2 id="order-shipping" className={ac.title}>{t("Thông tin giao nhận")}</h2>
                  </div>
                  <dl className={ac.kv}>
                    <div className={ac.kvRow}>
                      <dt>{t("Người nhận")}</dt>
                      <dd>
                        <strong>{recipientNote.recipient?.name || order.customer?.fullName || "—"}</strong>
                        {(recipientNote.recipient?.phone || order.customer?.phoneNumber) ? ` · ${recipientNote.recipient?.phone || order.customer?.phoneNumber}` : ""}
                      </dd>
                    </div>
                    <div className={ac.kvRow}>
                      <dt>{t("Địa chỉ nhận hàng")}</dt>
                      <dd className={ac.prose}>{order.deliveryAddress || t("Chưa cập nhật")}</dd>
                    </div>
                    {recipientNote.text ? (
                      <div className={ac.kvRow}>
                        <dt>{t("Ghi chú đơn hàng")}</dt>
                        <dd className={ac.prose}>{recipientNote.text}</dd>
                      </div>
                    ) : null}
                    {recipientNote.transitions.map((transition, index) => <div className={ac.kvRow} key={index}><dt>{t.text(orderStatusText(transition.status))}</dt><dd>{transition.note}</dd></div>)}
                    {recipientNote.cancellations.map((text, index) => <div className={ac.kvRow} key={`cancel-${index}`}><dt>{t("Lý do hủy")}</dt><dd>{text}</dd></div>)}
                  </dl>
                </section>

                <section className={ac.card} aria-labelledby="order-summary">
                  <div className={ac.head}>
                    <p className={ac.eyebrow}>{t("04 · Thanh toán")}</p>
                    <h2 id="order-summary" className={ac.title}>{t("Tóm tắt đơn hàng")}</h2>
                  </div>
                  <ul className={ac.list}>
                    <li><span>{t("Tạm tính")}</span><PriceTag value={order.subTotal} /></li>
                    {tier.merchandise ? <li><span>{tier.merchandise.label}</span><span>−{tier.merchandise.amount.toLocaleString("vi-VN")}đ</span></li> : null}
                    {order.voucherCode || (order.discountAmount ?? 0) > 0 ? (
                      <li>
                        <span>Voucher {order.voucherCode ?? ""}{order.voucherCampaignName ? ` (${order.voucherCampaignName})` : ""}</span>
                        <span>−{order.discountAmount.toLocaleString("vi-VN")}đ</span>
                      </li>
                    ) : null}
                    {(order.redeemedPoints ?? 0) > 0 || (order.pointsDiscount ?? 0) > 0 ? (
                      <li>
                        <span>{t("Đổi")}{" "}{order.redeemedPoints ?? 0} {" "}{t.count("điểm", order.redeemedPoints ?? 0)}</span>
                        <span>−{order.pointsDiscount === null ? "—" : `${order.pointsDiscount.toLocaleString("vi-VN")}đ`}</span>
                      </li>
                    ) : null}
                    <li><span>{t("Phí giao hàng")}</span><PriceTag value={order.shippingFee + (tier.shipping?.amount ?? 0)} /></li>
                    {tier.shipping ? <li><span>{tier.shipping.label}</span><span>−{tier.shipping.amount.toLocaleString("vi-VN")}đ</span></li> : null}
                    <li><span><strong>{t("Tổng cộng")}</strong></span><PriceTag value={order.totalAmount} /></li>
                    {order.sourcingQuoteId ? (
                      <>
                        <li><span>{t("Đã đặt cọc qua Stripe")}</span><PriceTag value={order.depositPaidAmount ?? 0} /></li>
                        <li><span><strong>{t("Còn lại thu khi nhận hàng (COD)")}</strong></span><PriceTag value={order.remainingCodAmount ?? 0} /></li>
                      </>
                    ) : null}
                                      <li className={ac.vatRow}><span>{t("Đã bao gồm VAT 10%")}</span><span>{order.vatAmount.toLocaleString("vi-VN")}đ</span></li>
                  </ul>
                  {partialRefund ? <p className={ac.meta}>{t("Đã hoàn một phần · Đã hoàn")}{" "}{(order.refundedAmount ?? 0).toLocaleString("vi-VN")}{t("đ / Đã trả")}{" "}{(order.paidAmount ?? 0).toLocaleString("vi-VN")}đ</p> : order.paymentStatus === "REFUNDED" ? <p className={ac.meta}>{t("Đã hoàn tiền")}{order.paymentMethod ? ` · ${paidMethodName(order.paymentMethod, t)}` : ""}</p> : paid ? (
                    <p className={ac.meta}>{t("Đã thanh toán")}{order.paymentMethod ? ` · ${paidMethodName(order.paymentMethod, t)}` : ""}</p>
                  ) : unpaidMethod ? (
                    <p className={ac.meta}>{t("Phương thức thanh toán")}: {unpaidMethod}</p>
                  ) : (
                    <p className={ac.meta}>{t("Phương thức thanh toán: Thanh toán khi nhận hàng (COD)")}</p>
                  )}
                  {repay.length > 0 ? (
                    <div>
                      <p className={ac.label}>{t("Thanh toán trực tuyến (thử nghiệm)")}</p>
                      {storedAttempt ? (
                        <p className={ac.meta}>
                          {t("Kênh")}{" "}{paidMethodName(storedAttempt.provider, t)}: {t.text(paymentAttemptStatusText(storedAttempt.status))}
                        </p>
                      ) : null}
                      {payError ? <p className={ac.alert} role="alert">{t.text(payError)}</p> : null}
                      <div className={ac.actions}>
                        {repay.includes("STRIPE") ? (
                          <button className={ac.secondary} type="button" disabled={paying !== ""} onClick={() => payOnline("STRIPE")}>
                            {paying === "STRIPE" ? t("Đang mở Stripe…") : t("Trả bằng Stripe")}
                          </button>
                        ) : null}
                        {repay.includes("VNPAY") ? (
                          <button className={ac.secondary} type="button" disabled={paying !== ""} onClick={() => payOnline("VNPAY")}>
                            {paying === "VNPAY" ? t("Đang mở VNPAY…") : t("Trả bằng VNPAY")}
                          </button>
                        ) : null}
                      </div>
                      <p className={ac.meta}>{t("Đơn được tính là đã thanh toán khi ngân hàng xác nhận. Làm mới trang sẽ không bị trừ thêm tiền.")}</p>
                    </div>
                  ) : null}
                </section>

                {!order.sourcingQuoteId ? (
                  <ReturnSection orderId={order.orderId} items={order.items.filter((i): i is typeof i & { skuId: number } => i.skuId !== null)} status={order.status} refundMethod={order.paymentMethod} />
                ) : null}

                {cancellable ? (
                  <section className={ac.card} aria-labelledby="order-cancel">
                    <div className={ac.head}>
                      <p className={ac.eyebrow}>{t("05 · Hủy đơn")}</p>
                      <h2 id="order-cancel" className={ac.title}>{t("Hủy đơn hàng")}</h2>
                      <p className={ac.lead}>{t("Bạn có thể hủy khi đơn đang ở trạng thái Chờ xác nhận hoặc Đã xác nhận.")}</p>
                    </div>
                    {!confirming ? (
                      <div className={ac.actions}>
                        <button className={ac.secondary} type="button" onClick={() => { setConfirming(true); setCancelError(""); }}>
                          {t("Yêu cầu hủy đơn hàng này")}</button>
                      </div>
                    ) : (
                      <div className={ac.group}>
                        <div className={ac.field}>
                          <label className={ac.label} htmlFor="cancel-reason">{t("Lý do hủy đơn")}</label>
                          <input
                            id="cancel-reason"
                            className={ac.input}
                            value={reason}
                            onChange={(e) => setReason(e.target.value)}
                            maxLength={500}
                            placeholder={t("Nhập lý do hủy đơn của bạn…")}
                          />
                        </div>
                        <div className={ac.actions}>
                          <button
                            className={ac.primary}
                            type="button"
                            disabled={cancelling}
                            onClick={cancel}
                          >
                            {cancelling ? t("Đang hủy đơn…") : t("Xác nhận hủy đơn")}
                          </button>
                          <button
                            className={ac.secondary}
                            type="button"
                            disabled={cancelling}
                            onClick={() => {
                              setConfirming(false);
                              setReason("");
                              setCancelError("");
                            }}
                          >
                            {t("Không hủy")}</button>
                        </div>
                        {cancelError ? <p className={ac.alert} role="alert">{t.text(cancelError)}</p> : null}
                      </div>
                    )}
                  </section>
                ) : (
                  <p className={ac.meta}>
                    {t("Đơn hàng ở trạng thái này không thể tự hủy.")}</p>
                )}
              </>
            ) : null}
          </div>
    </>
  );
}
