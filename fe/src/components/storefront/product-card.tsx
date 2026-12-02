"use client";
import { useT } from "@/i18n/provider";

import Link from "next/link";
import { FavoriteHeart } from "./favorite-heart";
import { PriceTag } from "./price-tag";
import { StitchImage } from "@/components/ui/stitch-image";
import { pdpImageIntent } from "@/lib/catalog-image";
import { useSaleExpiry } from "@/components/promo/use-sale-boundaries";
import type { ProductSale } from "@/lib/customer-catalog";
import "./listing.css";

export type CardProduct = {
  id: number;
  name: string;
  price: number;
  oldPrice?: number;
  sale?: Pick<ProductSale, "salePrice" | "percent" | "endsAt"> & { soldOut?: boolean };
  image?: string;
  rating?: number;
  sold?: string;
  colors?: string[];
  moreColors?: number;
  badges?: Array<{ text: string; kind?: "off" | "tech" | "plain" }>;
  match?: number;
  href: string;
};

export function formatVnd(value: number): string {
  return value.toLocaleString("vi-VN") + "đ";
}

const GRID_IMAGE_SIZES = "(max-width: 640px) calc((100vw - 48px) / 2), (max-width: 1024px) calc((100vw - 84px) / 3), 280px";

export function ProductCard({ product, imageSizes = GRID_IMAGE_SIZES, priority = false }: {
  product: CardProduct;
  imageSizes?: string;
  priority?: boolean;
}) {
  const t = useT();
  const imageIntent = pdpImageIntent(product.image, product.href);
  const expired = useSaleExpiry(product.sale?.endsAt);
  const sale = expired || product.sale?.soldOut ? null : product.sale;
  const badges = sale ? [...(product.badges ?? []), { text: `−${sale.percent}%`, kind: "off" }] : product.badges;
  const oldPrice = sale ? product.price : product.oldPrice;
  return (
    <article className="pCard">
      <Link className="pCardMedia" href={product.href} aria-label={product.name} {...imageIntent}>
        <StitchImage src={product.image} alt={product.name} sizes={imageSizes} priority={priority} />
        {badges && badges.length > 0 ? (
          <span className="pCardBadges">
            {badges.map((b) => (
              <span
                key={t.text(b.text)}
                className={
                  "pBadge" + (b.kind === "off" ? " pBadgeOff" : b.kind === "tech" ? " pBadgeTech" : "")
                }
              >
                {t.text(b.text)}
              </span>
            ))}
          </span>
        ) : null}
      </Link>
      <FavoriteHeart productId={product.id} className="pFav" />
      <div className="pCardBody">
        {product.colors && product.colors.length > 0 ? (
          <p className="pCardDots">
            {product.colors.map((c) => (
              <span key={c} className="pDot" style={{ background: c }} />
            ))}
            {product.moreColors ? <span>+{product.moreColors} {" "}{t.count("màu", product.moreColors)}</span> : null}
          </p>
        ) : null}
        <Link className="pCardName" href={product.href} title={product.name} {...imageIntent}>
          {product.name}
        </Link>
        <p className="pCardMeta">
          {typeof product.rating === "number" ? (
            <span className="pCardStars">★ {product.rating.toFixed(1)}</span>
          ) : null}
          {product.sold ? <span>{t("Đã bán")}{" "}{product.sold}</span> : null}
        </p>
        <p className="pCardPrice">
          <span className="pPrice"><PriceTag value={sale?.salePrice ?? product.price} /></span>
          {oldPrice ? <s className="pOld">{formatVnd(oldPrice)}</s> : null}
        </p>
        {typeof product.match === "number" ? (
          <span className="pMatch">AI Match {product.match}%</span>
        ) : null}
      </div>
    </article>
  );
}

