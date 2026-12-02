// Home hero voucher: derived only from live public offers (GET /api/v1/promotions).
// The storefront never advertises a code that is expired, paused or not yet open.

import type { PublicOffer } from "./offers.ts";

export type HeroOffer = {
  code: string;
  /** Translation key + values for the slide title. */
  title: { key: "Giảm {0}% cho đơn của bạn" | "Giảm {0}đ cho đơn của bạn" | "Miễn phí giao hàng"; values: string[] };
};

const RANK: Record<string, number> = { PHAN_TRAM: 0, SO_TIEN: 1, FREE_SHIP: 2 };
/** Legacy seed values (V1_4) for the same kinds. */
const ALIAS: Record<string, string> = { PERCENTAGE: "PHAN_TRAM", FIXED_AMOUNT: "SO_TIEN" };

function inWindow(offer: PublicOffer, now: number): boolean {
  const start = offer.startAt ? Date.parse(offer.startAt) : NaN;
  const end = offer.endAt ? Date.parse(offer.endAt) : NaN;
  if (!Number.isNaN(start) && start > now) return false;
  if (!Number.isNaN(end) && end <= now) return false;
  return true;
}

/** Picks the offer the hero shows, or null when no public offer is live. */
export function pickHeroOffer(offers: readonly PublicOffer[], now = Date.now()): HeroOffer | null {
  const live = offers
    .map((offer) => (offer.discountType in ALIAS ? { ...offer, discountType: ALIAS[offer.discountType] } : offer))
    .filter((offer) => offer.code && offer.discountType in RANK && offer.discountValue > 0 && inWindow(offer, now))
    .sort((a, b) => RANK[a.discountType] - RANK[b.discountType] || b.discountValue - a.discountValue || a.campaignId - b.campaignId);
  const offer = live[0];
  if (!offer) return null;
  if (offer.discountType === "PHAN_TRAM") return { code: offer.code, title: { key: "Giảm {0}% cho đơn của bạn", values: [String(offer.discountValue)] } };
  if (offer.discountType === "SO_TIEN") return { code: offer.code, title: { key: "Giảm {0}đ cho đơn của bạn", values: [offer.discountValue.toLocaleString("vi-VN")] } };
  return { code: offer.code, title: { key: "Miễn phí giao hàng", values: [] } };
}
