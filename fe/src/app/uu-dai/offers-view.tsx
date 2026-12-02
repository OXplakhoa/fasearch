"use client";

import { CustomerAuthLink } from "@/components/customer-auth/customer-auth-link";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BlackFridayTeaser } from "@/components/promo/black-friday-teaser";
import { useBlackFridayProducts, useLiveBlackFriday } from "@/components/promo/use-black-friday";
import { Icon } from "@/components/ui/icon";
import { useT } from "@/i18n/provider";
import { authMe } from "@/lib/customer-auth-client";
import { fetchPublicOffers } from "@/lib/offers-client";
import { offerDiscountLabel, offerValidityLabel, type PublicOffer } from "@/lib/offers";
import type { loadOffersPage } from "@/lib/server/offers-page";
import { ProductCard } from "../nam/catalog-listing";
import "@/components/customer-catalog/catalog.css";
import "./offers.css";

type Auth = "checking" | "guest" | "member";
type Offers = { status: "loading" } | { status: "error" } | { status: "ready"; offers: PublicOffer[] };

export function OffersView({ initial }: { initial: Awaited<ReturnType<typeof loadOffersPage>> }) {
  const t = useT();
  const router = useRouter();
  const [auth, setAuth] = useState<Auth>("checking");
  const [offers, setOffers] = useState<Offers>(() => initial.offers ? { status: "ready", offers: initial.offers } : { status: "loading" });
  const campaign = useLiveBlackFriday(initial.sale?.campaigns);
  const campaignProducts = useBlackFridayProducts(campaign, initial.sale?.featured);
  const deals = campaignProducts?.slice(0, 4) ?? [];
  const campaignPending = campaign === undefined || campaignProducts === null;
  const [attempt, setAttempt] = useState(0);
  const [copied, setCopied] = useState<string | null>(null);
  const [prompt, setPrompt] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [issue, setIssue] = useState("");

  useEffect(() => {
    let live = true;
    authMe().then(() => live && setAuth("member")).catch(() => live && setAuth("guest"));
    return () => { live = false; };
  }, []);

  useEffect(() => {
    if (attempt === 0 && initial.offers) return;
    const controller = new AbortController();
    fetchPublicOffers(controller.signal)
      .then(({ offers: list }) => setOffers({ status: "ready", offers: list }))
      .catch(() => {
        if (!controller.signal.aborted) setOffers({ status: "error" });
      });
    return () => controller.abort();
  }, [attempt, initial.offers]);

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

  function applyCode(codeValue: string) {
    if (auth === "member") {
      router.push(`/thanh-toan?voucher=${encodeURIComponent(codeValue)}`);
      return;
    }
    setPrompt(codeValue);
  }

  function manual(event: React.FormEvent) {
    event.preventDefault();
    const normalized = code.trim().toUpperCase();
    if (!normalized || normalized.length > 50) {
      setIssue(t("Mã voucher phải có từ 1 đến 50 ký tự."));
      return;
    }
    setIssue("");
    applyCode(normalized);
  }


  return (
      <div className="catPage ofPage">
        <div className="ofWrap" data-campaign-pending={campaignPending ? "true" : undefined}>
          <header className="ofHead">
            <h1>{t("Ưu đãi")}</h1>
            {auth === "member" ? <Link className="ofMine" href="/voucher"><Icon name="ticket" size={16} />{t("Voucher của tôi")}</Link> : null}
          </header>

          {campaign && campaignProducts ? <BlackFridayTeaser className="ofTeaser" campaign={campaign} products={deals} /> : null}

          {deals.length > 0 ? (
            <section className="ofSection" aria-labelledby="of-deals">
              <div className="ofSectionHead">
                <h2 id="of-deals">{t("Giá tốt trong thời gian ngắn")}</h2>
                <Link className="ofSeeAll" href="/black-friday">{t("Xem tất cả")}<span aria-hidden="true"> →</span></Link>
              </div>
              <div className="cat-product-grid ofDeals">
                {deals.map((product) => <ProductCard key={product.id} product={product} showSaleStock />)}
              </div>
            </section>
          ) : null}

          <section className="ofSection" aria-labelledby="of-codes">
            <div className="ofSectionHead"><h2 id="of-codes">{t("Mã giảm giá")}</h2></div>

            {offers.status === "loading" ? (
              <ul className="ofCodes" aria-busy="true">{[0, 1, 2].map((i) => <li key={i} className="ofCode ofSkel" aria-hidden="true" />)}</ul>
            ) : offers.status === "error" ? (
              <div className="ofState" role="alert">
                <strong>{t("Không tải được ưu đãi")}</strong>
                <button className="ofBtn" type="button" onClick={() => { setOffers({ status: "loading" }); setAttempt((n) => n + 1); }}>{t("Thử lại")}</button>
              </div>
            ) : offers.offers.length === 0 ? (
              <p className="ofState">{t("Hiện chưa có mã công khai. Bạn vẫn có thể nhập mã đã nhận được ở ô bên dưới khi thanh toán.")}</p>
            ) : (
              <ul className="ofCodes">
                {offers.offers.map((offer) => (
                  <li key={offer.campaignId} className="ofCode">
                    <div className="ofCodeMain">
                      <span className="ofCodeValue">{t.text(offerDiscountLabel(offer))}</span>
                      <strong className="ofCodeTitle">{offer.title}</strong>
                      {offer.conditionText ? <span className="ofCodeCond">{offer.conditionText}</span> : null}
                      <span className="ofCodeMeta">
                        <code>{offer.code}</code>
                        {t.text(offerValidityLabel(offer, t.locale) ?? "") ? <span>{t.text(offerValidityLabel(offer, t.locale) ?? "")}</span> : null}
                      </span>
                    </div>
                    <div className="ofCodeActions">
                      <button className="ofBtn" type="button" onClick={() => void copy(offer)}>{copied === offer.code ? t("Đã sao chép") : t("Sao chép mã")}</button>
                      <button className="ofBtn ofBtn--solid" type="button" onClick={() => applyCode(offer.code)}>{t("Dùng mã này")}</button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {prompt && auth !== "member" ? (
              <div className="ofSignin" role="status">
                <p><strong>{t("Đăng nhập để dùng mã {0}", [prompt])}</strong></p>
                <div className="ofSigninActions">
                  <CustomerAuthLink className="ofBtn ofBtn--solid">{t("Đăng nhập")}</CustomerAuthLink>
                  <CustomerAuthLink className="ofBtn" page="/dang-ky">{t("Tạo tài khoản")}</CustomerAuthLink>
                  <button className="ofLinkBtn" type="button" onClick={() => setPrompt(null)}>{t("Để sau")}</button>
                </div>
              </div>
            ) : null}
          </section>

          <section className="ofSection ofManual" aria-labelledby="of-manual">
            <div className="ofSectionHead"><h2 id="of-manual">{t("Đã có mã riêng?")}</h2></div>
            <form className="ofForm" onSubmit={manual}>
              <label className="ofField">
                <span>{t("Mã voucher")}</span>
                <input value={code} onChange={(event) => setCode(event.target.value)} maxLength={50} placeholder={t("Nhập mã voucher")} autoComplete="off" />
              </label>
              <button className="ofBtn ofBtn--solid" type="submit">{t("Dùng mã tại thanh toán")}</button>
            </form>
            {issue ? <p className="ofIssue" role="alert">{t.text(issue)}</p> : null}
          </section>
        </div>
      </div>
  );
}
