import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { codToCollect, hidesCheckoutEmptyStates, isLivePayAttempt, parseCheckoutPaymentMode, parsePayAttemptHint, repayProviders, showPendingOrderLink, unpaidMethodName } from "../src/lib/order-payment-mode.ts";
import { normalizeOrderDetail } from "../src/lib/customer-commerce.ts";

const pending = (checkoutPaymentMode, extra = {}) => ({ status: "PENDING", paymentStatus: null, totalAmount: 129000, checkoutPaymentMode, ...extra });

test("unpaid online orders offer only the provider the BE locked at checkout", () => {
  assert.deepEqual(repayProviders(pending("VNPAY")), ["VNPAY"]);
  assert.deepEqual(repayProviders(pending("STRIPE")), ["STRIPE"]);
  assert.deepEqual(repayProviders(pending("COD")), []);
});

test("legacy orders or an older BE without the field keep both repay channels", () => {
  assert.deepEqual(repayProviders(pending(null)), ["STRIPE", "VNPAY"]);
  assert.deepEqual(repayProviders(pending(undefined)), ["STRIPE", "VNPAY"]);
});

test("paid, refunded, non-pending or zero-total orders get no repay buttons", () => {
  assert.deepEqual(repayProviders(pending("VNPAY", { paymentStatus: "PAID" })), []);
  assert.deepEqual(repayProviders(pending("STRIPE", { paymentStatus: "REFUNDED" })), []);
  assert.deepEqual(repayProviders(pending("VNPAY", { status: "CANCELLED" })), []);
  assert.deepEqual(repayProviders(pending("VNPAY", { totalAmount: 0 })), []);
  assert.deepEqual(repayProviders(null), []);
});

test("method label names the online provider and falls back to COD", () => {
  assert.equal(unpaidMethodName("VNPAY"), "VNPay");
  assert.equal(unpaidMethodName("STRIPE"), "Stripe");
  assert.equal(unpaidMethodName("COD"), null);
  assert.equal(unpaidMethodName(null), null);
  assert.equal(unpaidMethodName(undefined), null);
});

test("checkoutPaymentMode is parsed strictly from the order detail payload", () => {
  assert.equal(parseCheckoutPaymentMode("VNPAY"), "VNPAY");
  assert.equal(parseCheckoutPaymentMode("vnpay"), null);
  assert.equal(parseCheckoutPaymentMode("MOMO"), null);
  assert.equal(parseCheckoutPaymentMode(undefined), null);
  const raw = {
    orderId: 70, orderCode: "DH-70", status: "PENDING", subTotal: 99000, discountAmount: 0, redeemedPoints: 0,
    pointsDiscount: 0, shippingFee: 30000, totalAmount: 129000, vatAmount: 11727, createdAt: "2026-12-02T09:00:00",
    customer: null, items: [], paymentStatus: null, paymentMethod: null,
  };
  assert.equal(normalizeOrderDetail({ ...raw, checkoutPaymentMode: "VNPAY" }).checkoutPaymentMode, "VNPAY");
  assert.equal(normalizeOrderDetail(raw).checkoutPaymentMode, null);
});

test("pay-attempt session hint is parsed defensively", () => {
  assert.deepEqual(parsePayAttemptHint(JSON.stringify({ attemptId: 5, orderId: 70, provider: "VNPAY" })), { attemptId: 5, orderId: 70 });
  assert.equal(parsePayAttemptHint("{bad"), null);
  assert.equal(parsePayAttemptHint(JSON.stringify({ orderId: 70 })), null);
  assert.equal(parsePayAttemptHint(null), null);
});

test("order page gates repay buttons and the COD label on the locked mode", () => {
  const page = fs.readFileSync(new URL("../src/app/don-hang/[id]/page.tsx", import.meta.url), "utf8");
  assert.match(page, /const repay = repayProviders\(order\)/);
  assert.match(page, /repay\.includes\("STRIPE"\)/);
  assert.match(page, /repay\.includes\("VNPAY"\)/);
  assert.match(page, /unpaidMethod \? \(/);
});

test("repay stays offered while the BE accepts provider payment (PENDING..SHIPPING)", () => {
  for (const status of ["PENDING", "CONFIRMED", "PACKING", "SHIPPING"]) assert.deepEqual(repayProviders(pending("VNPAY", { status })), ["VNPAY"]);
  for (const status of ["COMPLETED", "CANCELLED", "RETURNED"]) assert.deepEqual(repayProviders(pending("VNPAY", { status })), []);
});

test("shipping slip collects no cash for unpaid online orders", () => {
  assert.equal(codToCollect(pending("VNPAY")), 0);
  assert.equal(codToCollect(pending("STRIPE")), 0);
  assert.equal(codToCollect(pending("COD")), 129000);
  assert.equal(codToCollect(pending(null)), 129000);
  assert.equal(codToCollect(pending("COD", { paymentStatus: "PAID" })), 0);
  assert.equal(codToCollect(pending("COD", { status: "CANCELLED" })), 0);
});

test("pay attempt hint is live only while created/pending and unexpired", () => {
  const now = Date.parse("2026-12-02T10:00:00Z");
  assert.equal(isLivePayAttempt({ status: "PENDING", expiresAt: "2026-12-02T11:00:00Z" }, now), true);
  assert.equal(isLivePayAttempt({ status: "CREATED" }, now), true);
  assert.equal(isLivePayAttempt({ status: "PENDING", expiresAt: "2026-12-02T09:00:00Z" }, now), false);
  assert.equal(isLivePayAttempt({ status: "FAILED" }, now), false);
  assert.equal(isLivePayAttempt(null, now), false);
});

test("pending-order link shows for empty, none selected and missing Mua ngay, only when signed in", () => {
  const base = { authenticated: true, pendingOrderId: 7, empty: false, noneSelected: false, buyNowMissing: false };
  assert.equal(showPendingOrderLink(base), false);
  assert.equal(showPendingOrderLink({ ...base, empty: true }), true);
  assert.equal(showPendingOrderLink({ ...base, noneSelected: true }), true);
  assert.equal(showPendingOrderLink({ ...base, buyNowMissing: true }), true);
  assert.equal(showPendingOrderLink({ ...base, buyNowMissing: true, authenticated: false }), false);
  assert.equal(showPendingOrderLink({ ...base, buyNowMissing: true, pendingOrderId: null }), false);
});

test("parsePayAttemptHint rejects boundary values", () => {
  for (const bad of ['{"attemptId":0,"orderId":1}', '{"attemptId":-1,"orderId":1}', '{"attemptId":1.5,"orderId":1}', '{"attemptId":"5","orderId":1}', "null", "x"])
    assert.equal(parsePayAttemptHint(bad), null);
});

test("hidesCheckoutEmptyStates hides cart-empty states once an order exists or while redirecting", () => {
  assert.equal(hidesCheckoutEmptyStates({ redirecting: false, createdOrderId: null }), false);
  assert.equal(hidesCheckoutEmptyStates({ redirecting: true, createdOrderId: 5 }), true);
  assert.equal(hidesCheckoutEmptyStates({ redirecting: false, createdOrderId: 5 }), true);
  assert.equal(hidesCheckoutEmptyStates({ redirecting: true, createdOrderId: null }), true);
});
