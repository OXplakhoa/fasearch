"use client";
import { currentCustomerLoginHref } from "@/lib/customer-auth-return";
import { sourceT } from "@/i18n/translate";
import { useT } from "@/i18n/provider";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { StorefrontShell } from "@/components/storefront/storefront-shell";
import { fetchCustomerOrder } from "@/lib/customer-commerce-client";
import { fetchPaymentAttempt } from "@/lib/customer-payments-client";
import { repayProviders } from "@/lib/order-payment-mode";
import {
  CommerceError, formatMoney, orderStatusText, paymentAttemptStatusText,
  type CustomerOrderDetail, type PaymentAttempt,
} from "@/lib/customer-commerce";
import "@/components/customer-commerce/commerce.css";
import "./ket-qua.css";

const POLL_MS = 2500;
const MAX_POLLS = 24;
const STORAGE_KEY = "fasearch:pay-attempt";

type Verdict = "loading" | "success" | "pending" | "unpaid" | "failed" | "expired" | "cancelled" | "review" | "missing" | "error";

// Same-tab return hint left by the checkout/order pages before redirecting to the
// provider. Query params and this hint never mark anything paid; only the
// authoritative attempt/order fetch below decides the verdict.
function initialRef(param: string, field: "attemptId" | "orderId"): string {
  if (/^\d+$/.test(param)) return param;
  if (typeof window === "undefined") return "";
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return "";
    const v = JSON.parse(raw) as { attemptId?: unknown; orderId?: unknown };
    const value = field === "attemptId" ? v.attemptId : v.orderId;
    return typeof value === "number" && Number.isSafeInteger(value) ? String(value) : "";
  } catch {
    return "";
  }
}

export default function PaymentResultPage() {
  const t = useT();
  return <Suspense fallback={<StorefrontShell active="/thanh-toan" themed palette="customer" header="customer" footer="none"><div className="commercePage"><p className="commerce-status" role="status">{t("Đang tải kết quả…")}</p></div></StorefrontShell>}><PaymentResultContent /></Suspense>;
}

function PaymentResultContent() {
  const t = useT();
  const router = useRouter();
  const params = useSearchParams();
  const paramOrder = params.get("orderId") ?? "";
  const paramAttempt = params.get("attemptId") ?? "";
  const paramPurpose = params.get("purpose") ?? "";
  const paramRequestId = params.get("requestId") ?? "";
  const cancelledHint = params.get("cancelled") === "1";

  const [orderId] = useState(() => initialRef(paramOrder, "orderId"));
  const [attemptId] = useState(() => initialRef(paramAttempt, "attemptId"));
  const [attempt, setAttempt] = useState<PaymentAttempt | null>(null);
  const [order, setOrder] = useState<CustomerOrderDetail | null>(null);
  const [verdict, setVerdict] = useState<Verdict>("loading");
  const [error, setError] = useState("");
  const [errorStatus, setErrorStatus] = useState(0);
  const [polls, setPolls] = useState(0);
  const pollsRef = useRef(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const load = useCallback(async () => {
    if (!orderId && !attemptId) {
      setVerdict("missing");
      return "done" as const;
    }
    try {
      const a = attemptId ? await fetchPaymentAttempt(attemptId).catch(() => null) : null;
      const effectiveOrderId = orderId || (a?.orderId ? String(a.orderId) : "");
      const o = effectiveOrderId ? await fetchCustomerOrder(effectiveOrderId) : null;
      setAttempt(a);
      setOrder(o);
      setError("");
      const orderStatus = o?.status ?? "";
      const attemptStatus = a?.status ?? "";
      // Success ONLY for a SETTLED payment attempt. Order status alone (confirmed by staff,
      // COD, unpaid online order) is not evidence of an online payment.
      if (attemptStatus === "SETTLED") return "success" as const;
      if (attemptStatus === "REVIEW_REQUIRED") return "review" as const;
      if (orderStatus === "CANCELLED" || attemptStatus === "CANCELLED") return "cancelled" as const;
      if (attemptStatus === "FAILED") return "failed" as const;
      if (attemptStatus === "EXPIRED") return "expired" as const;
      // Returned via cancel_url with nothing settled yet: show cancel + retry, keep polling off.
      if (cancelledHint) return "cancelled" as const;
      // No payment attempt to wait for (e.g. COD, or order handled without an online payment):
      // honest "no online payment recorded" instead of success or endless polling.
      if (!attemptId && o) return "unpaid" as const;
      return "pending" as const;
    } catch (failure) {
      if (failure instanceof CommerceError && failure.status === 401) {
        router.replace(currentCustomerLoginHref());
        return "done" as const;
      }
      setErrorStatus(failure instanceof CommerceError ? failure.status : 0);
      setError(failure instanceof Error ? sourceT.error(failure) : sourceT("Không tải được kết quả thanh toán."));
      return "error" as const;
    }
  }, [attemptId, orderId, cancelledHint, router]);

  const refresh = useCallback(async () => {
    pollsRef.current = 0;
    setPolls(0);
    const outcome = await load();
    if (outcome === "done") return;
    setVerdict(outcome);
  }, [load]);

  useEffect(() => {
    let cancelled = false;
    pollsRef.current = 0;
    void Promise.resolve().then(async () => {
      const outcome = await load();
      if (cancelled || outcome === "done") return;
      if (outcome !== "pending") {
        setVerdict(outcome);
        return;
      }
      setVerdict("pending");
      timer.current = setInterval(() => {
        void (async () => {
          pollsRef.current += 1;
          setPolls(pollsRef.current);
          const next = await load();
          if (cancelled || next === "done") {
            if (timer.current) clearInterval(timer.current);
            return;
          }
          if (next !== "pending" || pollsRef.current >= MAX_POLLS) {
            if (timer.current) clearInterval(timer.current);
            setVerdict(next);
          }
        })();
      }, POLL_MS);
    });
    return () => {
      cancelled = true;
      if (timer.current) clearInterval(timer.current);
    };
  }, [load]);

  const headline: Record<Exclude<Verdict, "loading">, string> = {
    success: t("Thanh toán thành công"),
    pending: t("Đang chờ xác nhận thanh toán"),
    unpaid: t("Chưa ghi nhận thanh toán trực tuyến"),
    failed: t("Thanh toán thất bại"),
    expired: t("Phiên thanh toán đã hết hạn"),
    cancelled: t("Đã hủy thanh toán"),
    review: t("Chúng tôi đã nhận thanh toán của bạn"),
    missing: t("Chưa tìm thấy giao dịch"),
    error: t("Không tải được kết quả"),
  };

  // Online (re)payment is only offered while the BE still accepts it (repayProviders); COD/paid/
  // completed/cancelled orders must not be sent back to pay.
  const canRepay = !order || repayProviders(order).length > 0;
  const providerName = attempt
    ? ({ STRIPE: "Stripe", VNPAY: "VNPay" } as Record<string, string>)[String(attempt.provider).toUpperCase()] ?? attempt.provider
    : "";

  const resolvedOrderId = order?.orderId ? String(order.orderId) : orderId;
  const sourcingRequestId = attempt?.sourcingRequestId
    ? String(attempt.sourcingRequestId)
    : (/^\d+$/.test(paramRequestId) ? paramRequestId : "");
  const isSourcingDeposit = paramPurpose === "SOURCING_DEPOSIT" || attempt?.purpose === "SOURCING_DEPOSIT";

  return (
    <StorefrontShell active="/thanh-toan" themed palette="customer" header="customer" footer="none">
      <div className="commercePage">
        <div className="commerce-content">
          <nav className="commerce-crumbs" aria-label={t("Đường dẫn")}><Link href="/gio-hang">{t("Giỏ hàng")}</Link><span aria-hidden="true">›</span><Link href="/thanh-toan">{t("Thanh toán")}</Link><span aria-hidden="true">›</span><span aria-current="page">{t("Kết quả")}</span></nav>
          <h1 className="commerce-title">{t("Kết quả thanh toán")}</h1>

          {verdict === "loading" ? <p className="commerce-status" style={{ marginTop: 24 }} role="status">{t("Đang xác nhận thanh toán…")}</p> : (
            <section className="kq-card" role={verdict === "success" || verdict === "unpaid" ? "status" : "alert"}>
              <div className="kq-head">
                <StatusIcon verdict={verdict} />
                <div className="kq-head-copy">
                  <h2>{t.text(headline[verdict])}</h2>
                  {verdict === "success" ? <p className="kq-desc">{t("Cảm ơn bạn! Đơn hàng đã được thanh toán. Điểm thưởng (nếu có) sẽ được cộng vào tài khoản.")}</p> : null}
                  {verdict === "pending" ? <p className="kq-desc">{t("Đang chờ ngân hàng xác nhận, thường mất khoảng 1 phút. Bạn có thể làm mới trang, sẽ không bị trừ tiền thêm.")}</p> : null}
                  {verdict === "unpaid" ? <p className="kq-desc">{t("Đơn hàng đã được tạo nhưng chưa nhận được thanh toán online. Nếu bạn chọn thanh toán khi nhận hàng, bạn trả tiền khi nhận.")}{canRepay ? t(" Nếu muốn trả online, hãy thanh toán từ trang đơn hàng.") : ""}</p> : null}
                  {verdict === "failed" ? <p className="kq-desc">{t("Thanh toán chưa thành công. Đơn hàng vẫn được giữ, bạn có thể thử lại từ trang đơn hàng.")}</p> : null}
                  {verdict === "expired" ? <p className="kq-desc">{t("Phiên thanh toán đã hết hạn. Đơn hàng vẫn được giữ, bạn có thể thanh toán lại từ trang đơn hàng.")}</p> : null}
                  {verdict === "cancelled" ? <p className="kq-desc">{order?.status === "CANCELLED" ? t("Đơn hàng này đã bị hủy nên không còn thanh toán.") : t("Bạn đã hủy thanh toán. Đơn hàng vẫn được giữ, bạn có thể thanh toán lại sau.")}</p> : null}
                  {verdict === "review" ? <p className="kq-desc">{t("Chúng tôi đã nhận được thanh toán nhưng đơn hàng đã đóng trước đó. Bộ phận hỗ trợ sẽ liên hệ bạn, hoặc bạn có thể nhắn cho chúng tôi kèm mã đơn.")}</p> : null}
                  {verdict === "missing" ? <p className="kq-desc">{t("Chưa tìm thấy đơn hàng. Mở Đơn hàng của bạn để xem trạng thái mới nhất.")}</p> : null}
                  {verdict === "error" ? <p className="kq-desc">{errorStatus === 403 ? t("Giao dịch này thuộc về tài khoản khác.") : t.text(error)}</p> : null}
                </div>
              </div>

              {(attempt || order) ? (
                <dl className="kq-dl">
                  {order ? (
                    <div className="kq-row">
                      <dt>{t("Mã đơn:").replace(/:$/, "")}</dt>
                      <dd><strong>{order.orderCode || `#${order.orderId}`}</strong> · {t.text(orderStatusText(order.status))} · {formatMoney(order.totalAmount)}</dd>
                    </div>
                  ) : null}
                  {order ? (
                    <div className="kq-row">
                      <dt>{t("Đã bao gồm VAT 10%")}</dt>
                      <dd>{formatMoney(order.vatAmount)}</dd>
                    </div>
                  ) : null}
                  {attempt ? (
                    <div className="kq-row">
                      <dt>{t("Thanh toán qua")}{" "}{providerName}</dt>
                      <dd>{t.text(paymentAttemptStatusText(attempt.status))} · {formatMoney(attempt.amount)}</dd>
                    </div>
                  ) : null}
                </dl>
              ) : null}

              <div className="kq-actions">
                {isSourcingDeposit && sourcingRequestId ? (
                  <Link className="commerce-primary" href={`/tai-khoan/yeu-cau-tim-hang/${sourcingRequestId}`}>
                    {t("Về yêu cầu tìm hàng →")}
                  </Link>
                ) : null}
                {resolvedOrderId ? <Link className={isSourcingDeposit && sourcingRequestId ? "kq-secondary" : "commerce-primary"} href={`/don-hang/${resolvedOrderId}`}>{t("Về đơn hàng →")}</Link> : !isSourcingDeposit ? <Link className="commerce-primary" href="/don-hang">{t("Về danh sách đơn hàng →")}</Link> : null}
                {verdict === "pending" || verdict === "error" ? <button className="kq-secondary" type="button" onClick={() => void refresh()}>{t("Cập nhật trạng thái")}{polls > 0 ? ` (${polls})` : ""}</button> : null}
                {canRepay && !isSourcingDeposit && (verdict === "failed" || verdict === "expired" || verdict === "cancelled" || verdict === "unpaid") ? (resolvedOrderId ? <Link className="kq-secondary" href={`/don-hang/${resolvedOrderId}`}>{t("Thanh toán lại từ đơn hàng")}</Link> : null) : null}
              </div>
            </section>
          )}
        </div>
      </div>
    </StorefrontShell>
  );
}

function StatusIcon({ verdict }: { verdict: Exclude<Verdict, "loading"> }) {
  const tone = verdict === "success"
    ? "is-ok"
    : verdict === "pending"
      ? "is-pending"
      : verdict === "review" || verdict === "expired" || verdict === "unpaid"
        ? "is-warn"
        : verdict === "failed" || verdict === "cancelled" || verdict === "error"
          ? "is-err"
          : "";

  return (
    <span className={`kq-icon${tone ? ` ${tone}` : ""}`} aria-hidden="true">
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        {verdict === "success" ? <path d="M4.5 10.5 8 14l7.5-8" /> : null}
        {verdict === "pending" ? <><circle cx="10" cy="10" r="7" /><path d="M10 6.5V10l2.5 1.5" /></> : null}
        {verdict === "review" || verdict === "expired" || verdict === "unpaid" ? <><circle cx="10" cy="10" r="7" /><path d="M10 6.5v4.2M10 13.5h.01" /></> : null}
        {verdict === "failed" || verdict === "cancelled" || verdict === "error" ? <><circle cx="10" cy="10" r="7" /><path d="m7.5 7.5 5 5m0-5-5 5" /></> : null}
        {verdict === "missing" ? <><circle cx="9" cy="9" r="5.5" /><path d="m13.5 13.5 3 3" /></> : null}
      </svg>
    </span>
  );
}
