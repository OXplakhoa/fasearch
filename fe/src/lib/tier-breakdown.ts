import type { Translator } from "../i18n/translate.ts";
import { localizeMembershipTier } from "./membership-tier.ts";

export type TierSnapshot = {
  tierName?: string | null;
  tierDiscountPercent?: number | null;
  tierDiscount?: number;
  tierShippingDiscount?: number;
  tierFreeShipping?: boolean;
};

export function tierBreakdown(tier: TierSnapshot | null | undefined, t: Translator) {
  const percent = tier?.tierDiscountPercent ?? 0;
  if (!tier?.tierName) return { merchandise: null, shipping: null };

  const name = localizeMembershipTier(tier.tierName, t);
  const merchandise = tier.tierDiscount ?? 0;
  const shipping = tier.tierShippingDiscount ?? 0;
  return {
    merchandise: percent > 0 && merchandise > 0 ? {
      label: t("Ưu đãi hạng {0} (−{1}%)", [name, percent.toLocaleString(t.locale)]),
      amount: merchandise,
    } : null,
    shipping: shipping > 0 || tier.tierFreeShipping ? {
      label: t("Miễn phí vận chuyển (hạng {0})", [name]),
      amount: shipping,
    } : null,
  };
}
