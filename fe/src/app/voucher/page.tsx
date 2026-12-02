"use client";
import { sourceT } from "@/i18n/translate";
import { useT } from "@/i18n/provider";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { AccountCenterShell } from "@/components/storefront/account-center-shell";
import ac from "@/components/account/account-cards.module.css";
import { authMe } from "@/lib/customer-auth-client";
import { fetchPublicOffers, OffersError } from "@/lib/offers-client";
import { offerDiscountLabel, offerValidityLabel, type PublicOffer } from "@/lib/offers";

type State =
  | { kind: "loading" }
  | { kind: "ready"; offers: PublicOffer[] }
  | { kind: "error"; message: string };

export default function VouchersPage() {
  const t = useT();
  const router = useRouter();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [code, setCode] = useState("");
  const [issue, setIssue] = useState("");
  const [copied, setCopied] = useState<string | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);

  // Personal area: guests go to the public offers page instead of a login bounce.
  useEffect(() => {
    let live = true;
    authMe().catch(() => { if (live) router.replace("/uu-dai"); });
    return () => { live = false; };
  }, [router]);

  const load = useCallback(() => {
    setState({ kind: "loading" });
    const controller = new AbortController();
    fetchPublicOffers(controller.signal)
      .then(({ offers }) => setState({ kind: "ready", offers }))
      .catch((failure) => {
        if (controller.signal.aborted) return;
        setState({ kind: "error", message: failure instanceof OffersError ? sourceT.error(failure) : sourceT("Không tải được ưu đãi đang mở.") });
      });
    return () => controller.abort();
  }, []);

  // Initial fetch runs directly in the effect so the loading state (already the
  // initial value) is only updated in the data callbacks below. Retry via
  // the button still goes through load(), which resets to loading first.
  useEffect(() => {
    const controller = new AbortController();
    fetchPublicOffers(controller.signal)
      .then(({ offers }) => setState({ kind: "ready", offers }))
      .catch((failure) => {
        if (controller.signal.aborted) return;
        setState({ kind: "error", message: failure instanceof OffersError ? sourceT.error(failure) : sourceT("Không tải được ưu đãi đang mở.") });
      });
    return () => controller.abort();
  }, []);

  async function copy(offer: PublicOffer) {
    try {
      await navigator.clipboard.writeText(offer.code);
      setCopied(offer.code);
      window.setTimeout(() => setCopied((value) => (value === offer.code ? null : value)), 2200);
    } catch {
      setCopied(null);
      setIssue(t("Trình duyệt không cho phép sao chép tự động. Hãy chọn mã và sao chép thủ công."));
    }
  }

  function applyManual(event: React.FormEvent) {
    event.preventDefault();
    const normalized = code.trim().toUpperCase();
    if (!normalized || normalized.length > 50) {
      setIssue(t("Mã voucher phải có từ 1 đến 50 ký tự."));
      return;
    }
    setIssue("");
    window.location.assign(`/thanh-toan?voucher=${encodeURIComponent(normalized)}`);
  }

  return (
    <AccountCenterShell active="/voucher" title={t("Voucher của tôi")} allowGuest>
      <div className={ac.pageWide}>
        <section className={ac.card} aria-labelledby="voucher-open">
          <div className={ac.head}>
            <p className={ac.eyebrow}>{t("01 · Ưu đãi đang mở")}</p>
            <h2 id="voucher-open" className={ac.title}>{t("Ưu đãi dành cho bạn")}</h2>
            <p className={ac.lead}>{t("Các ưu đãi đang mở. Chọn mã để dùng khi thanh toán.")}</p>
          </div>

          {state.kind === "loading" ? (
            <div className={ac.group} role="status">
              <div className={ac.skeleton} />
              <p className={ac.meta}>{t("Đang tải ưu đãi…")}</p>
            </div>
          ) : null}

          {state.kind === "error" ? (
            <div role="alert" ref={errorRef} tabIndex={-1}>
              <p className={ac.alert}>
                <strong>{t("Không tải được ưu đãi")}</strong><br />{t.text(state.message)}
              </p>
              <div className={ac.actions}>
                <button className={ac.secondary} type="button" onClick={load}>{t("Thử lại")}</button>
              </div>
            </div>
          ) : null}

          {state.kind === "ready" && state.offers.length === 0 ? (
            <div className={`${ac.card} ${ac.empty}`} style={{ padding: "20px 22px" }}>
              <p className={ac.meta}>{t("Hiện chưa có mã công khai. Bạn vẫn có thể nhập mã đã nhận được ở ô bên dưới khi thanh toán.")}</p>
            </div>
          ) : null}

          {state.kind === "ready" && state.offers.length > 0 ? (
            <ul className={ac.list}>
              {state.offers.map((offer) => (
                <li key={offer.campaignId} className={ac.offerRow}>
                  <span style={{ minWidth: 0 }}>
                    <span className={ac.chipBrand}>{t.text(offerDiscountLabel(offer))}</span>
                    <strong style={{ display: "block", marginTop: 8, fontSize: 15 }}>{offer.title}</strong>
                    {offer.conditionText ? <span className={ac.meta} style={{ display: "block", marginTop: 4 }}>{offer.conditionText}</span> : null}
                    <span className={ac.meta} style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap", alignItems: "center" }}>
                      <span className={ac.chip}>{offer.code}</span>
                      {t.text(offerValidityLabel(offer, t.locale)) ? <span>{t.text(offerValidityLabel(offer, t.locale))}</span> : null}
                    </span>
                  </span>
                  <span style={{ display: "flex", gap: 8, flexWrap: "wrap", flex: "none" }}>
                    <button className={ac.secondary} type="button" onClick={() => copy(offer)}>
                      {copied === offer.code ? t("Đã sao chép") : t("Sao chép mã")}
                    </button>
                    <Link className={ac.primary} href={`/thanh-toan?voucher=${encodeURIComponent(offer.code)}`}>
                      {t("Dùng mã này")}</Link>
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </section>

        <section className={ac.card} aria-labelledby="voucher-manual">
          <div className={ac.head}>
            <p className={ac.eyebrow}>{t("02 · Mã riêng")}</p>
            <h2 id="voucher-manual" className={ac.title}>{t("Đã có mã riêng?")}</h2>
          </div>
          <form className={ac.form} onSubmit={applyManual}>
            <div className={ac.field}>
              <label className={ac.label} htmlFor="voucher-code">{t("Mã voucher")}</label>
              <input
                id="voucher-code"
                className={ac.input}
                value={code}
                onChange={(event) => setCode(event.target.value)}
                maxLength={50}
                placeholder={t("Nhập mã voucher")}
                aria-label={t("Mã voucher")}
                autoComplete="off"
              />
            </div>
            <div className={ac.actions}>
              <button className={ac.primary} type="submit">{t("Dùng mã tại thanh toán")}</button>
            </div>
          </form>
          {issue ? <p className={ac.error} role="alert">{t.text(issue)}</p> : null}
          <p className={ac.meta}>{t("Mã sẽ áp dụng khi đơn của bạn đủ điều kiện.")}</p>
        </section>

        <p className={ac.meta}><Link className={ac.link} href="/uu-dai">{t("Xem tất cả ưu đãi →")}</Link></p>
      </div>
    </AccountCenterShell>
  );
}
