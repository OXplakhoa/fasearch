"use client";
import { useT } from "@/i18n/provider";

import { useId, useState } from "react";
import { etaLabel } from "@/lib/checkout-eta";
import { formatMoney } from "@/lib/customer-commerce";
import { isPlaceholder } from "@/lib/variant-select";
import { offerDiscountLabel, offerValidityLabel, type PublicOffer } from "@/lib/offers";

export { etaLabel };

// Placeholder list is shared with the PDP/cart (lib/variant-select); NOISE only adds checkout-line extras.
const NOISE = /^(none|null|-|—)$/i;

/** Variant text only when it tells the customer something: drops empty/placeholder axis values. */
export function variantLabel(color: string | null, size: string | null): string {
  return [color, size].map((value) => value?.trim() ?? "").filter((value) => value && !isPlaceholder(value) && !NOISE.test(value)).join(" · ");
}

function CheckIcon() {
  return (
    <svg className="co-check" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
      <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

type OfferProps = {
  offers: PublicOffer[];
  offersState: "loading" | "ready" | "error";
  appliedCode: string;
  busy: boolean;
  error: string;
  errorRef: React.RefObject<HTMLParagraphElement | null>;
  onApply: (code: string) => void;
  onClear: () => void;
};

export function VoucherPicker({ offers, offersState, appliedCode, busy, error, errorRef, onApply, onClear }: OfferProps) {
  const t = useT();
  const [manualOpen, setManualOpen] = useState(false);
  const [manual, setManual] = useState("");
  const manualId = useId();
  const appliedIsListed = offers.some((offer) => offer.code.toUpperCase() === appliedCode);

  function submitManual() {
    const code = manual.trim().toUpperCase();
    if (!code) return;
    onApply(code);
    setManual("");
    setManualOpen(false);
  }

  return (
    <div className="co-block">
      <h3 className="co-h3" id="co-voucher-label">{t("Ưu đãi")}</h3>
      {offersState === "loading" ? <p className="co-muted" role="status">{t("Đang tìm ưu đãi đang mở…")}</p> : null}
      {offersState === "ready" && offers.length === 0 && !appliedCode ? <p className="co-muted">{t("Hiện chưa có ưu đãi đang mở.")}</p> : null}
      {offers.length > 0 || appliedCode ? (
        <ul className="co-offers" aria-labelledby="co-voucher-label" aria-busy={busy}>
          {offers.map((offer) => {
            const selected = offer.code.toUpperCase() === appliedCode;
            const free = offer.discountType === "FREE_SHIP";
            const until = t.text(offerValidityLabel(offer, t.locale));
            return (
              <li key={offer.campaignId}>
                <button type="button" className={`co-offer${free ? " is-free" : ""}`} aria-pressed={selected} onClick={() => (selected ? onClear() : onApply(offer.code.toUpperCase()))}>
                  <span className="co-offer-tag">{t.text(offerDiscountLabel(offer))}</span>
                  <span className="co-offer-title">{offer.title}</span>
                  <span className="co-offer-meta">
                    <span className="co-offer-code">{offer.code}</span>
                    {offer.conditionText ? <span>{offer.conditionText}</span> : null}
                    {until ? <span>{t.text(until)}</span> : null}
                  </span>
                  <span className="co-offer-mark" aria-hidden="true"><CheckIcon /></span>
                </button>
              </li>
            );
          })}
          {appliedCode && !appliedIsListed ? (
            <li>
              <button type="button" className="co-offer" aria-pressed="true" onClick={onClear}>
                <span className="co-offer-tag">{t("Mã đã nhập")}</span>
                <span className="co-offer-title"><span className="co-offer-code">{appliedCode}</span></span>
                <span className="co-offer-meta"><span>{t("Chạm để bỏ mã")}</span></span>
                <span className="co-offer-mark" aria-hidden="true"><CheckIcon /></span>
              </button>
            </li>
          ) : null}
        </ul>
      ) : null}
      {offersState === "error" ? <p className="co-muted">{t("Không tải được danh sách ưu đãi. Bạn vẫn có thể nhập mã.")}</p> : null}
      {error ? <p ref={errorRef} tabIndex={-1} className="commerce-status is-error co-inline-status" role="alert">{t.text(error)}</p> : null}
      {manualOpen ? (
        <div className="co-manual">
          <label htmlFor={manualId} className="co-sr">{t("Mã voucher")}</label>
          <input
            id={manualId} className="checkout-input" value={manual} maxLength={50} autoComplete="off" autoCapitalize="characters" spellCheck={false}
            placeholder={t("Nhập mã voucher")} onChange={(event) => setManual(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); submitManual(); } if (event.key === "Escape") setManualOpen(false); }}
            autoFocus
          />
          <button type="button" className="co-btn" disabled={!manual.trim()} onClick={submitManual}>{t("Áp dụng")}</button>
        </div>
      ) : (
        <button type="button" className="co-textbtn" onClick={() => setManualOpen(true)}>{t("Nhập mã khác")}</button>
      )}
    </div>
  );
}

type PointsProps = {
  loaded: boolean;
  policyEnabled: boolean;
  available: number | null;
  allowed: number;
  perPoint: number | null;
  remaining: number;
  on: boolean;
  appliedDiscount: number;
  onToggle: (next: boolean) => void;
};

export function PointsToggle({ loaded, policyEnabled, available, allowed, perPoint, remaining, on, appliedDiscount, onToggle }: PointsProps) {
  const t = useT();
  const id = useId();
  if (!loaded) return <div className="co-block"><h3 className="co-h3">{t("Điểm thưởng")}</h3><p className="co-muted" role="status">{t("Đang kiểm tra điểm của bạn…")}</p></div>;
  if (!policyEnabled) {
    return <div className="co-block"><h3 className="co-h3">{t("Điểm thưởng")}</h3><p className="co-muted">{t("Chương trình đổi điểm hiện chưa áp dụng.")}</p></div>;
  }
  const balance = available ?? 0;
  const usable = on ? Math.max(allowed, 0) : allowed;
  const estimate = on ? appliedDiscount : Math.min(Math.floor(usable * (perPoint ?? 0)), Math.max(remaining, 0));
  const canUse = usable > 0 && estimate > 0;
  const formattedUsable = usable.toLocaleString(t.locale);
  const usePointsText = t("Dùng {0} điểm", [formattedUsable]);
  const numIdx = usePointsText.indexOf(formattedUsable);
  return (
    <div className="co-block">
      <h3 className="co-h3">{t("Điểm thưởng")}</h3>
      <div className={`co-points${canUse || on ? "" : " is-empty"}`}>
        {/* Bấm vào chữ cũng bật/tắt như bấm công tắc; bàn phím vẫn dùng chính nút công tắc. */}
        <div className={`co-points-text${canUse || on ? " is-clickable" : ""}`} onClick={canUse || on ? () => onToggle(!on) : undefined}>
          <span id={`${id}-label`} className="co-points-title">
            {canUse || on ? <>{numIdx >= 0 ? <>{usePointsText.slice(0, numIdx)}<b>{formattedUsable}</b>{usePointsText.slice(numIdx + formattedUsable.length)}</> : usePointsText}{" "}<span className="co-points-save">(−{formatMoney(estimate)})</span></> : t("Chưa có điểm để dùng cho đơn này")}
          </span>
          <span className="co-points-sub">{t("Bạn đang có")}{" "}{balance.toLocaleString(t.locale)} {" "}{t.count("điểm", balance)}{canUse || on ? t(" · tối đa {0} cho đơn này", [formattedUsable]) : ""}</span>
        </div>
        <button
          type="button" role="switch" aria-checked={on} aria-labelledby={`${id}-label`} className="co-switch"
          disabled={!canUse && !on} onClick={() => onToggle(!on)}
        >
          <span className="co-switch-knob" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

type Method = "COD" | "STRIPE" | "VNPAY";

export function PaymentCards({ method, onChange, zeroDue }: { method: Method; onChange: (next: Method) => void; zeroDue: boolean }) {
  const t = useT();
  const options: Array<{ value: Method; title: string; text: string; badge?: string; test?: boolean }> = [
    { value: "COD", title: t("Thanh toán khi nhận hàng"), text: t("Trả tiền mặt cho người giao hàng."), badge: t("Mặc định") },
    { value: "STRIPE", title: t("Thẻ quốc tế (Stripe)"), text: t("Chế độ thử nghiệm, dùng thẻ 4242 4242 4242 4242."), badge: t("Thử nghiệm"), test: true },
    { value: "VNPAY", title: "VNPay", text: t("Thanh toán qua VNPay, xác nhận ngay khi hoàn tất."), badge: t("Thử nghiệm"), test: true },
  ];
  return (
    <div className="co-block">
      <div role="radiogroup" aria-label={t("Phương thức thanh toán")} className="co-methods">
        {options.map((option) => {
          const disabled = zeroDue && option.value !== "COD";
          return (
            <label key={option.value} className={`co-method${disabled ? " is-disabled" : ""}`}>
              <input type="radio" name="pay-method" value={option.value} checked={method === option.value} disabled={disabled} onChange={() => onChange(option.value)} />
              <span className="co-method-body">
                <span className="co-method-head">
                  <span className="co-method-title">{t.text(option.title)}</span>
                  {option.badge ? <span className={`co-badge${option.test ? " is-test" : ""}`}>{t.text(option.badge)}</span> : null}
                </span>
                <span className="co-method-text">{t.text(option.text)}</span>
              </span>
              <span className="co-method-mark" aria-hidden="true"><CheckIcon /></span>
            </label>
          );
        })}
      </div>
      {zeroDue ? <p className="co-muted">{t("Đơn 0đ chỉ thanh toán khi nhận hàng.")}</p> : null}
    </div>
  );
}
