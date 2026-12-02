"use client";

import { SaleStock } from "@/components/promo/sale-price";
import { useSaleCountdown } from "@/components/promo/use-sale-countdown";
import { useT } from "@/i18n/provider";
import type { ProductSale } from "@/lib/customer-catalog";
import { bfPixelFont } from "@/components/promo/bf-pixel";
import "./pdp-sale-note.css";

const two = (n: number) => String(n).padStart(2, "0");

/** Live "ends in" line plus stock bar under the PDP price while a sale campaign is running. */
export function PdpSaleNote({ sale }: { sale: ProductSale }) {
  const t = useT();
  const left = useSaleCountdown(sale.endsAt);
  return (
    <div className={`pdSaleNote ${bfPixelFont.variable}`}>
      <p className="pdSaleEnds">
        <span className="pdSaleDot" aria-hidden="true" />
        <span>{t("Black Friday kết thúc sau")}</span>
        <b aria-hidden={!left || undefined}>
          {left ? `${left.days > 0 ? `${t("{0} ngày", [left.days])} ` : ""}${two(left.hours)}:${two(left.minutes)}:${two(left.seconds)}` : "--:--:--"}
        </b>
      </p>
      <SaleStock sale={sale} />
    </div>
  );
}
