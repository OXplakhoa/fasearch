import { getT } from "@/i18n/server";
import "@/components/customer-catalog/catalog.css";
import "@/components/promo/black-friday-teaser.css";
import "./offers.css";

export default async function Loading() {
  const t = await getT();
  return (
    <div className="catPage ofPage">
      <span className="ofLoadingStatus" role="status">{t("Đang tải ưu đãi…")}</span>
      <div className="ofWrap ofLoading" aria-busy="true">
        <header className="ofHead"><h1>{t("Ưu đãi")}</h1></header>
        <div className="ofTeaser bfTeaser ofLoadingTeaser" aria-hidden="true">
          <div className="bfTeaserText ofLoadingText">
            <span className="ofLoadingKicker" />
            <span className="ofLoadingTitle" />
            <div className="ofLoadingChips"><span /><span /></div>
            <div className="ofLoadingClock"><span /><span /><span /><span /></div>
            <span className="ofLoadingAction" />
          </div>
          <div className="bfPodium ofLoadingPodium"><span /><span /><span /></div>
        </div>
        <section className="ofSection" aria-hidden="true">
          <div className="ofSectionHead"><h2>{t("Giá tốt trong thời gian ngắn")}</h2></div>
          <div className="cat-product-grid ofDeals">
            {[0, 1, 2, 3].map((i) => <div className="cat-product-card" key={i}>
              <div className="cat-product-photo ofLoadingPhoto" />
              <div className="ofLoadingCardText"><span /><span /></div>
            </div>)}
          </div>
        </section>
        <section className="ofSection" aria-hidden="true">
          <div className="ofSectionHead"><h2>{t("Mã giảm giá")}</h2></div>
          <ul className="ofCodes">{[0, 1, 2].map((i) => <li key={i} className="ofCode ofLoadingCode" />)}</ul>
        </section>
      </div>
    </div>
  );
}
