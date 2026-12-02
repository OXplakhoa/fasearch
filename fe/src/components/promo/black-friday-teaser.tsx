"use client";

import { CatalogPhoto } from "@/components/ui/catalog-photo";
import { pdpImageIntent } from "@/lib/catalog-image";

import Link from "next/link";
import { useT } from "@/i18n/provider";
import { formatVnd, type CatalogProduct } from "@/lib/customer-catalog";
import { formatSaleRange, type SaleCampaign } from "@/lib/sale-campaign";
import { BfLiveGuard, PixelBubble, PixelMoon, PixelScene, PixelSpark, PixelStars, PixelWordmark, bfPixelFont } from "./bf-pixel";
import { BfCountdown } from "./bf-countdown";
import "./bf-night.css";
import "./black-friday-teaser.css";

export function BlackFridayTeaser({ className, campaign, products }: { className?: string; campaign: SaleCampaign; products: CatalogProduct[] }) {
  const t = useT();
  const range = formatSaleRange(t.locale, campaign.startsAt, campaign.endsAt);
  const podium = products.slice(0, 3);
  // Podium order: second, first, third so the tallest block sits in the middle.
  const order = podium.length === 3 ? [1, 0, 2] : podium.map((_, i) => i);
  return (
    <section className={`bfTeaser bfNight ${bfPixelFont.variable} ${className ?? ""}`} aria-labelledby="bf-teaser-title">
      <span className="bfHud bfHud--tl" aria-hidden="true" />
      <span className="bfHud bfHud--br" aria-hidden="true" />
      <BfLiveGuard />
      <PixelStars />
      <PixelScene className="bfTeaserScene" />
      <PixelMoon className="bfTeaserMoon" />
      <PixelSpark className="bfTeaserSpark bfTeaserSpark--a" />
      <PixelSpark className="bfTeaserSpark bfTeaserSpark--b bfSpark--w" />
      <PixelSpark className="bfTeaserSpark bfTeaserSpark--c" />
      <div className="bfTeaserText">
        <p className="bfKicker">
          <span className="bfKickerPlay" aria-hidden="true" />
          {t("Đang diễn ra")}
        </p>
        <h2 id="bf-teaser-title" className="bfTeaserTitle">
          <span className="bfLockup">
            <PixelWordmark />
            {campaign.maxPercent > 0 ? <PixelBubble text={`-${campaign.maxPercent}%`} /> : null}
          </span>
        </h2>
        <div className="bfChips">
          {campaign.maxPercent > 0 ? <span className="bfChip">{t("Giảm tới {0}%", [campaign.maxPercent])}</span> : null}
          <span className="bfChip bfChip--line">{range}</span>
        </div>
        <div className="bfTeaserClock">
          <BfCountdown compact target={campaign.endsAt} clockOffsetMs={campaign.clockOffsetMs} />
        </div>
        <Link className="bfPixBtn" href="/black-friday">{t("Mua ngay")}<span aria-hidden="true">→</span></Link>
      </div>
      {podium.length > 0 ? (
        <ul className={`bfPodium bfPodium--${podium.length}`}>
          {order.map((i) => {
            const product = podium[i];
            return (
              <li key={product.id} className={`bfPodiumCol bfPodiumCol--${i}`}>
                <Link href={`/san-pham/${product.id}`} aria-label={`${product.name} — ${formatVnd(product.sale?.salePrice ?? product.price)}`} {...pdpImageIntent(product.imageUrl, `/san-pham/${product.id}`)}>
                  <span className="bfPodiumMedia">
                    {product.imageUrl ? <CatalogPhoto src={product.imageUrl} alt="" sizes="(max-width: 760px) 25vw, 172px" maxWidth={640} /> : null}
                    {product.sale ? <span className="bfPodiumOff">−{product.sale.percent}%</span> : null}
                  </span>
                  <span className="bfPodiumPrice">
                    <strong>{formatVnd(product.sale?.salePrice ?? product.price)}</strong>
                    {product.sale ? <s>{formatVnd(product.price)}</s> : null}
                  </span>
                </Link>
                <span className="bfPodiumBlock" aria-hidden="true"><b>{i + 1}</b></span>
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
