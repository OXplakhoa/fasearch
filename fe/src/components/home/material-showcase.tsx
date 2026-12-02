"use client";

import type { CSSProperties } from "react";
import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/ui/icon";
import { CatalogPhoto } from "@/components/ui/catalog-photo";
import { ProductCard } from "@/components/storefront/product-card";
import { useT } from "@/i18n/provider";
import type { TranslationKey } from "@/i18n/translate";
import type { HomeFeedProduct } from "@/lib/home-feed";
import { pdpImageIntent } from "@/lib/catalog-image";

export type MaterialShowcaseProps = {
  id: string;
  kicker: TranslationKey;
  title: TranslationKey;
  lede: TranslationKey;
  ctaLabel: TranslationKey;
  href: string;
  image: StaticImageData;
  imageAlt: TranslationKey;
  bleed: "full" | "contained";
  align: "left" | "right";
  objectPosition?: string;
  objectPositionMobile?: string;
  lookProducts?: HomeFeedProduct[];
  products: HomeFeedProduct[];
  status: "loading" | "error" | "ready";
};

export function MaterialShowcase({
  id,
  kicker,
  title,
  lede,
  ctaLabel,
  href,
  image,
  imageAlt,
  bleed,
  align,
  objectPosition = "50% 28%",
  objectPositionMobile = "50% 20%",
  lookProducts = [],
  products,
  status,
}: MaterialShowcaseProps) {
  const t = useT();
  const [imgFailed, setImgFailed] = useState(false);
  const titleId = `hm-showcase-${id}-title`;
  const bannerStyle = {
    "--hm-pos": objectPosition,
    "--hm-pos-m": objectPositionMobile,
  } as CSSProperties;

  return (
    <section
      className={bleed === "full" ? "hmShowcase hmShowcaseFull" : "hmShowcase hmShowcaseContained"}
      data-material={id}
      data-align={align}
      aria-labelledby={titleId}
    >
      <div className="hmShowcaseBanner" style={bannerStyle}>
        {!imgFailed ? (
          <Image
            className="hmShowcaseImg"
            src={image}
            alt={t(imageAlt)}
            fill
            unoptimized
            loading="lazy"
            onError={() => setImgFailed(true)}
          />
        ) : null}
        <span className="hmShowcaseScrim" aria-hidden="true" />
        <span className="hmMotif hmShowcaseMotif" aria-hidden="true">
          <svg viewBox="0 0 160 160" focusable="false" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M148 32V148H64" />
            <path d="M64 148H32" strokeDasharray="7 6" />
          </svg>
        </span>
        <div className="hmShowcaseOverlay">
          <div className="hmShowcaseCopy">
            <p className="hmShowcaseKicker">{t(kicker)}</p>
            <h2 className="hmShowcaseTitle" id={titleId}>{t(title)}</h2>
            <p className="hmShowcaseLede">{t(lede)}</p>
            <Link className="hmShowcaseCta" href={href}>
              <span>{t(ctaLabel)}</span>
              <Icon name="arrowRight" size={16} />
            </Link>
            {lookProducts.length > 0 ? (
              <div className="hmLookRow">
                <p className="hmLookLabel">{t("Trong ảnh")}</p>
                <ul className="hmLookChips">
                  {lookProducts.map((item) => (
                    <li key={item.id}>
                      <Link className="hmLookChip" href={`/san-pham/${item.id}`} title={item.name} {...pdpImageIntent(item.imageUrl, `/san-pham/${item.id}`)}>
                        {item.imageUrl ? (
                          <span className="hmLookThumb" aria-hidden="true">
                            <CatalogPhoto src={item.imageUrl} alt="" sizes="28px" maxWidth={128} />
                          </span>
                        ) : null}
                        <span className="hmLookName">{item.name}</span>
                        <Icon name="arrowUpRight" size={13} />
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      <div className="hmShowcaseProducts">
        {status === "loading" ? (
          <ul className="hmShowcaseGrid" aria-hidden="true">
            {[0, 1, 2, 3].map((i) => (
              <li key={i} className="hmShowcaseItem">
                <span className="hmRailSkel" />
              </li>
            ))}
          </ul>
        ) : products.length > 0 ? (
          <ul className="hmShowcaseGrid">
            {products.slice(0, 4).map((p) => (
              <li key={p.id} className="hmShowcaseItem">
                <ProductCard
                  imageSizes="(max-width: 760px) calc((100vw - 48px) / 2), (max-width: 1280px) calc((100vw - 90px) / 4), 298px"
                  product={{
                    id: p.id,
                    name: p.name,
                    price: p.price,
                    sale: p.sale,
                    image: p.imageUrl ?? undefined,
                    href: `/san-pham/${p.id}`,
                  }}
                />
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  );
}
