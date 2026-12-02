import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { vi } from "../src/i18n/vi.ts";
import { en } from "../src/i18n/en.ts";
import { normalizeCartQuote, normalizeShipping } from "../src/lib/customer-commerce.ts";
import { tierBreakdown } from "../src/lib/tier-breakdown.ts";
import { tierBody } from "../src/lib/server/loyalty-validation.ts";

function translator(lang, locale, dictionary) {
  return Object.assign((key, values = []) => dictionary[key].replace(/\{(\d+)\}/g,
    (_, index) => String(values[Number(index)])), { lang, locale });
}

const vietnamese = translator("vi", "vi-VN", vi);
const english = translator("en", "en-GB", en);

test("tier rows show the localized snapshot and omit guest or 0% benefit rows", () => {
  const tier = { tierName: "Bạc", tierDiscountPercent: 5, tierDiscount: 20_000, tierShippingDiscount: 25_000 };
  assert.deepEqual(tierBreakdown(tier, vietnamese), {
    merchandise: { label: "Ưu đãi hạng Bạc (−5%)", amount: 20_000 },
    shipping: { label: "Miễn phí vận chuyển (hạng Bạc)", amount: 25_000 },
  });
  assert.deepEqual(tierBreakdown(tier, english), {
    merchandise: { label: "Silver tier discount (−5%)", amount: 20_000 },
    shipping: { label: "Free shipping (Silver tier)", amount: 25_000 },
  });
  for (const value of [null, {}, { tierName: "Thành viên", tierDiscountPercent: 0 }]) {
    assert.deepEqual(tierBreakdown(value, vietnamese), { merchandise: null, shipping: null });
  }
});

test("checkout trusts the server tier allocation and preserves the shipping fee split", () => {
  const raw = {
    items: [{ skuId: 5, productName: "Tee", quantity: 2, unitPrice: 200_000, totalPrice: 400_000,
      tierDiscountAmount: 20_000, discountAmount: 38_000, pointsDiscountAmount: 1_000 }],
    subTotal: 400_000, voucherCode: "SAVE10", voucherDiscount: 38_000, remainingMerchandiseAmount: 342_000,
    redeemedPoints: 1, pointsDiscount: 1_000, allowedRedeemedPoints: 500, availablePoints: 500,
    policyStatus: "ENABLED", loyaltyPolicyId: 1, loyaltyPolicyVersion: 1, redeemCurrencyPerPoint: 1_000,
    merchandiseAmountDue: 341_000, quoteFingerprint: "b".repeat(64),
    tierName: "Bạc", tierDiscountPercent: 5, tierDiscount: 20_000, tierFreeShipping: true,
  };
  const quote = normalizeCartQuote(raw);
  assert.equal(quote.merchandiseAmountDue, 341_000);
  assert.equal(tierBreakdown(quote, vietnamese).shipping.amount, 0);
  assert.throws(() => normalizeCartQuote({ ...raw, tierDiscount: 0 }));
  const shipping = normalizeShipping({ shippingFee: 0, baseFee: 25_000, shippingDiscount: 25_000,
    tierName: "Bạc", tierDiscountPercent: 5, tierShippingDiscount: 25_000 });
  assert.equal(shipping.baseFee - shipping.tierShippingDiscount, shipping.shippingFee);
});

test("the tier update BFF preserves a cleared threshold and rejects invalid benefits", () => {
  const previousClient = { version: 0, minimumCumulativePaidSales: 2_000_000 };
  assert.deepEqual(tierBody(previousClient), previousClient);
  const edit = { ...previousClient, discountPercent: 6.25, freeShippingThreshold: null };
  assert.deepEqual(tierBody(edit), edit);
  assert.deepEqual(tierBody({ ...edit, freeShippingThreshold: 0 }), { ...edit, freeShippingThreshold: 0 });
  assert.equal(tierBody({ ...edit, discountPercent: 100.01 }), null);
  assert.equal(tierBody({ ...edit, freeShippingThreshold: -1 }), null);
});

test("free-shipping-only tier still shows the shipping row", () => {
  const t = vietnamese;
  const byAmount = tierBreakdown({ tierName: "Thành viên", tierDiscountPercent: 0, tierShippingDiscount: 25_000 }, t);
  assert.equal(byAmount.merchandise, null);
  assert.equal(byAmount.shipping?.amount, 25_000);
  const byFlag = tierBreakdown({ tierName: "Thành viên", tierDiscountPercent: 0, tierFreeShipping: true }, t);
  assert.ok(byFlag.shipping);
  assert.equal(tierBreakdown({ tierName: "Thành viên", tierDiscountPercent: 0 }, t).shipping, null);
});

test("customer order detail uses vi-VN separators consistently and shows line tier discount", () => {
  const source = fs.readFileSync(new URL("../src/app/don-hang/[id]/page.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /tier\.(?:merchandise|shipping)\.amount\.toLocaleString\(t\.locale\)/);
  assert.match(source, /tier\.merchandise\.amount\.toLocaleString\("vi-VN"\)/);
  assert.match(source, /tier\.shipping\.amount\.toLocaleString\("vi-VN"\)/);
  assert.match(source, /line\.tierDiscountAmount/);
});

test("checkout keeps tierShipping derived from quote during shipping refresh to prevent row flash", () => {
  const source = fs.readFileSync(new URL("../src/app/thanh-toan/page.tsx", import.meta.url), "utf8");
  assert.match(source, /const tierShipping = tierBreakdown\(quote, t\)\.shipping;/);
  assert.doesNotMatch(source, /tierBreakdown\(shippingFresh \? quote : null/);
});
