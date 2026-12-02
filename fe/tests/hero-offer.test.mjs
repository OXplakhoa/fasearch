import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { pickHeroOffer } from "../src/lib/hero-offer.ts";

const NOW = Date.parse("2026-12-02T05:00:00+07:00");
const offer = (over) => ({ campaignId: 1, title: "x", discountType: "PHAN_TRAM", discountValue: 10, conditionText: null, startAt: "2026-11-01T00:00:00", endAt: "2030-01-01T00:00:00", code: "LIVE10", ...over });

test("no live offer -> hero shows no code", () => {
  assert.equal(pickHeroOffer([], NOW), null);
  assert.equal(pickHeroOffer([offer({ endAt: "2026-12-02T04:26:53+07:00" })], NOW), null, "expired");
  assert.equal(pickHeroOffer([offer({ startAt: "2026-12-10T00:00:00+07:00" })], NOW), null, "not yet open");
  assert.equal(pickHeroOffer([offer({ discountType: "UNKNOWN" })], NOW), null);
  assert.equal(pickHeroOffer([offer({ discountValue: 0 })], NOW), null);
});

test("percent offers win, highest value first; title carries the live value", () => {
  const picked = pickHeroOffer([
    offer({ campaignId: 3, discountType: "FREE_SHIP", discountValue: 1, code: "SHIP" }),
    offer({ campaignId: 2, discountType: "SO_TIEN", discountValue: 50000, code: "AMT" }),
    offer({ campaignId: 4, discountValue: 15, code: "P15" }),
    offer({ campaignId: 5, discountValue: 10, code: "P10" }),
  ], NOW);
  assert.deepEqual(picked, { code: "P15", title: { key: "Giảm {0}% cho đơn của bạn", values: ["15"] } });
});

test("amount and free-ship offers map to their own titles", () => {
  assert.deepEqual(pickHeroOffer([offer({ discountType: "SO_TIEN", discountValue: 50000, code: "AMT" })], NOW)?.title, { key: "Giảm {0}đ cho đơn của bạn", values: ["50.000"] });
  assert.equal(pickHeroOffer([offer({ discountType: "FREE_SHIP", discountValue: 1, code: "SHIP" })], NOW)?.title.key, "Miễn phí giao hàng");
});

test("storefront source never hard-codes a voucher code", () => {
  for (const file of ["components/home/hero-carousel.tsx", "app/uu-dai/offers-view.tsx", "app/voucher/page.tsx"]) {
    const src = fs.readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");
    assert.doesNotMatch(src, /WELCOME2026|FASEARCH10/, file);
  }
  const hero = fs.readFileSync(new URL("../src/components/home/hero-carousel.tsx", import.meta.url), "utf8");
  assert.match(hero, /pickHeroOffer\(/);
  assert.match(hero, /fetchPublicOffers\(/);
});

test("new hero keys exist in vi, en and ja", async () => {
  for (const lang of ["vi", "en", "ja"]) {
    const dict = (await import(`../src/i18n/${lang}.ts`))[lang];
    for (const key of ["Giảm {0}% cho đơn của bạn", "Giảm {0}đ cho đơn của bạn", "Ưu đãi & voucher", "Tích điểm, dùng khi thanh toán.", "Nhập mã voucher"]) assert.ok(dict[key], `${lang}: ${key}`);
  }
});

test("legacy seed discount types (PERCENTAGE / FIXED_AMOUNT) map to the same hero copy", () => {
  assert.deepEqual(pickHeroOffer([offer({ discountType: "PERCENTAGE", code: "SEED10" })], NOW)?.title.key, "Giảm {0}% cho đơn của bạn");
  assert.deepEqual(pickHeroOffer([offer({ discountType: "FIXED_AMOUNT", discountValue: 50000, code: "SEED50" })], NOW)?.code, "SEED50");
});

