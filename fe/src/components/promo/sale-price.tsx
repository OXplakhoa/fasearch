"use client";

import { PriceTag } from "@/components/storefront/price-tag";
import { useT } from "@/i18n/provider";
import { formatVnd, type ProductSale } from "@/lib/customer-catalog";
import { saleSoldShare } from "@/lib/sale-campaign";
import "./sale-price.css";

/** "−30%" chip shown on the product photo while a sale is live. */
export function SaleBadge({ sale }: { sale: ProductSale }) {
  const t = useT();
  if (sale.soldOut) return <span className="saleBadge saleBadge--out">{t("Hết suất")}</span>;
  return (
    <span className="saleBadge" aria-label={t("Giảm {0}%", [sale.percent])}>
      <span aria-hidden="true">−{sale.percent}%</span>
    </span>
  );
}

/** Sale price with the regular price struck through. Falls back to the plain price tag without a live sale. */
export function SalePrice({ price, sale, size = "card" }: { price: number; sale: ProductSale | null | undefined; size?: "card" | "hero" }) {
  const t = useT();
  if (!sale || sale.soldOut) return <PriceTag value={price} size={size} />;
  return (
    <span className={`salePrice${size === "hero" ? " salePrice--hero" : ""}`}>
      <PriceTag value={sale.salePrice} size={size} />
      <s className="saleWas" aria-label={t("Giá gốc {0}", [formatVnd(price)])}>{formatVnd(price)}</s>
    </span>
  );
}

/** "Còn N suất" bar for limited items; renders nothing for unlimited ones. */
export function SaleStock({ sale }: { sale: ProductSale }) {
  const t = useT();
  if (sale.quota === null || sale.remaining === null) return null;
  const sold = saleSoldShare(sale.quota, sale.remaining) ?? 0;
  const low = !sale.soldOut && sale.remaining / sale.quota <= 0.25;
  return (
    <div className={`saleStock${low ? " is-low" : ""}${sale.soldOut ? " is-out" : ""}`}>
      <span className="saleStockBar" aria-hidden="true"><i style={{ width: `${Math.round((1 - sold) * 100)}%` }} /></span>
      <span className="saleStockText">
        {sale.soldOut ? t("Đã hết suất") : t("Còn {0} suất", [sale.remaining])}
      </span>
    </div>
  );
}
