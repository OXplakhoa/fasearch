import test from "node:test";
import assert from "node:assert/strict";
import { vatIncluded } from "../src/lib/vat.ts";
import { countdownParts, formatSaleRange, isSaleSlug, normalizeSaleCampaign, saleDescription, saleName, saleSoldShare, saleStatusAt, selectBlackFriday } from "../src/lib/sale-campaign.ts";
import { normalizeCatalogProduct } from "../src/lib/customer-catalog.ts";
import { normalizeCart, normalizeOrder } from "../src/lib/customer-commerce.ts";
import { parseAiResults } from "../src/lib/ai-search.ts";
import { hitToCard } from "../src/lib/ai-handoff.ts";
import { parseHomeFeed, toFeedProduct } from "../src/lib/home-feed.ts";

test("VAT included matches the BE VatMath for whole-dong amounts", () => {
  assert.equal(vatIncluded(110000), 10000);
  assert.equal(vatIncluded(75000), 6818);
  assert.equal(vatIncluded(595000), 54091);
  assert.equal(vatIncluded(70000), 6364);
  assert.equal(vatIncluded(0), 0);
  assert.equal(vatIncluded(-5), 0);
  for (let gross = 1000; gross < 400000; gross += 777) {
    const vat = vatIncluded(gross);
    assert.ok(Number.isInteger(vat));
    assert.ok(Math.abs(vat - gross / 11) <= 0.5, String(gross));
  }
});

const RAW = {
  id: 1, slug: "black-friday-2026", name: "Black Friday 2026", nameEn: "Black Friday 2026",
  startsAt: "2026-11-20T00:00:00+07:00", endsAt: "2026-11-30T23:59:00+07:00", status: "LIVE",
  serverTime: "2026-11-25T09:00:00+07:00", productCount: 33, maxPercent: 50,
  categories: [{ id: 15, name: "Áo thun", nameEn: "T-shirts", count: 4 }, { id: "x", name: "bad", count: 1 }],
};

test("campaign normalizer keeps the server clock offset and drops malformed categories", () => {
  const clientNow = Date.parse("2026-11-25T02:00:30+00:00");
  const c = normalizeSaleCampaign(RAW, clientNow);
  assert.equal(c.status, "LIVE");
  assert.equal(c.clockOffsetMs, Date.parse("2026-11-25T09:00:00+07:00") - clientNow);
  assert.equal(c.categories.length, 1);
  assert.equal(c.maxPercent, 50);
  assert.throws(() => normalizeSaleCampaign({ ...RAW, status: "NOPE" }));
  assert.throws(() => normalizeSaleCampaign({ ...RAW, slug: "../x" }));
  assert.ok(isSaleSlug("black-friday-2026"));
  assert.ok(!isSaleSlug("Black Friday"));
});

test("sale copy and date ranges format cleanly for Japanese alongside VI/EN", () => {
  const c = normalizeSaleCampaign({ ...RAW, description: "Mô tả", descriptionEn: "Desc" });
  assert.equal(saleName("ja", c), "ブラックフライデー 2026");
  assert.match(saleDescription("ja", c) ?? "", /期間限定セール/);
  assert.equal(saleName("ja", { ...c, slug: "black-friday-2027" }), "ブラックフライデー 2027");
  assert.match(saleDescription("ja", { ...c, slug: "black-friday-2027" }) ?? "", /期間限定セール/);
  assert.equal(saleName("ja", { ...c, slug: "black-friday" }), "ブラックフライデー");
  assert.match(saleDescription("ja", { ...c, slug: "black-friday" }) ?? "", /期間限定セール/);
  assert.equal(saleName("ja", { slug: "summer-sale", name: "Hè", nameEn: "Summer Sale" }), "Summer Sale");
  assert.equal(saleName("ja", { slug: "summer-sale", name: "Hè", nameEn: "" }), "Hè");
  assert.equal(saleDescription("ja", { slug: "summer-sale", description: "Mô tả", descriptionEn: "Desc" }), "Desc");
  assert.equal(saleDescription("ja", { slug: "summer-sale", description: "Mô tả", descriptionEn: null }), "Mô tả");
  assert.equal(saleName("en", c), "Black Friday 2026");
  assert.equal(formatSaleRange("ja-JP", RAW.startsAt, RAW.endsAt), "11月20日〜11月30日");
});

test("countdown splits remaining time and never goes negative", () => {
  assert.deepEqual(countdownParts(90_061_000), { total: 90061, days: 1, hours: 1, minutes: 1, seconds: 1 });
  assert.equal(countdownParts(-5000).total, 0);
});

test("the next Black Friday is discoverable and only selected for promotion inside its half-open window", () => {
  const start = Date.parse("2027-11-26T00:00:00+07:00");
  const end = Date.parse("2027-12-04T23:59:00+07:00");
  const campaign = normalizeSaleCampaign({ ...RAW, slug: "black-friday-2027", status: "UPCOMING",
    startsAt: new Date(start).toISOString(), endsAt: new Date(end).toISOString(), serverTime: null });
  const unrelated = { ...campaign, slug: "another-sale" };
  assert.equal(saleStatusAt(campaign, start - 1), "UPCOMING");
  assert.equal(selectBlackFriday([unrelated, campaign], false, start - 1), null);
  assert.equal(selectBlackFriday([unrelated, campaign], true, start - 1), campaign);
  assert.equal(selectBlackFriday([unrelated, campaign], false, start), campaign);
  assert.equal(selectBlackFriday([unrelated, campaign], false, end - 1), campaign);
  assert.equal(selectBlackFriday([unrelated, campaign], true, end), null);
  assert.equal(saleStatusAt(campaign, end + 1), "ENDED");
});

test("cached home prices expire at the exact end of their window", () => {
  const end = Date.parse(RAW.endsAt);
  const raw = { id: 1, productName: "Áo", price: 100000, salePrice: 70000, saleEndsAt: RAW.endsAt };
  const product = toFeedProduct(raw, () => null, end - 1);
  assert.equal(product.sale.salePrice, 70000);
  assert.equal(toFeedProduct(raw, () => null, end).sale, undefined);
  assert.equal(parseHomeFeed({ picks: [product] }, end - 1).picks[0].sale.salePrice, 70000);
  assert.equal(parseHomeFeed({ picks: [product] }, end).picks[0].sale, undefined);
  assert.equal(parseHomeFeed({ picks: [product] }, end + 1).picks[0].price, 100000);
});

test("AI cards preserve regular price and a validated sale expiry from the search adapter", () => {
  const row = { sourceId: "hit", productId: 1, score: 0.9, name: "Áo", price: 100000,
    salePrice: 70000, salePercent: 30, saleEndsAt: RAW.endsAt };
  const [hit] = parseAiResults({ result: { results: [row] } });
  const card = hitToCard(hit);
  assert.equal(card.price, 100000);
  assert.equal(card.sale.salePrice, 70000);
  assert.equal(card.sale.endsAt, RAW.endsAt);
  assert.equal(parseAiResults({ result: { results: [{ ...row, saleEndsAt: null }] } })[0].sale, undefined);
});

test("sold share is null for unlimited items and bounded otherwise", () => {
  assert.equal(saleSoldShare(null, null), null);
  assert.equal(saleSoldShare(40, 31), 9 / 40);
  assert.equal(saleSoldShare(10, 0), 1);
});

test("catalog products expose the sale only when the BE sends a lower price", () => {
  const base = { id: 4, productName: "Áo", price: 100000, status: "ACTIVE" };
  assert.equal(normalizeCatalogProduct(base).sale, null);
  assert.equal(normalizeCatalogProduct({ ...base, salePrice: 120000 }).sale, null);
  const sale = normalizeCatalogProduct({
    ...base, salePrice: 70000, salePercent: 30, saleEndsAt: "2026-11-30T23:59:00+07:00",
    saleQuota: 40, saleRemaining: 31, saleCampaignSlug: "black-friday-2026",
  }).sale;
  assert.deepEqual(sale, {
    salePrice: 70000, percent: 30, endsAt: "2026-11-30T23:59:00+07:00", quota: 40, remaining: 31,
    soldOut: false, campaignSlug: "black-friday-2026",
  });
  assert.equal(normalizeCatalogProduct({ ...base, salePrice: 70000, saleSoldOut: true, saleRemaining: 0 }).sale?.soldOut, true);
});

test("cart and orders carry original unit price and VAT, with a VAT fallback for older responses", () => {
  const cart = normalizeCart({
    cartId: 1, totalItems: 1, subTotal: 70000,
    items: [{ skuId: 9, productName: "Áo", unitPrice: 70000, originalUnitPrice: 100000, saleEndsAt: RAW.endsAt, quantity: 1, totalPrice: 70000 }],
  });
  assert.equal(cart.items[0].originalUnitPrice, 100000);
  assert.equal(cart.items[0].saleEndsAt, RAW.endsAt);
  const plain = normalizeCart({ cartId: 1, totalItems: 1, subTotal: 1, items: [{ skuId: 9, productName: "Áo", unitPrice: 1, quantity: 1, totalPrice: 1 }] });
  assert.equal(plain.items[0].originalUnitPrice, null);
  const order = { orderId: 1, orderCode: "DH", status: "PENDING", subTotal: 70000, shippingFee: 5000, totalAmount: 75000 };
  assert.equal(normalizeOrder({ ...order, vatAmount: 6818 }).vatAmount, 6818);
  assert.equal(normalizeOrder(order).vatAmount, 6818);
});
