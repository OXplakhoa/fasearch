import assert from "node:assert/strict";
import test from "node:test";
import { normalizeOrderDetail } from "../src/lib/customer-commerce.ts";
import { missingRoutePermission, routePermission } from "../src/lib/admin-roles.ts";
import { resolveOrderLineReviewView, reviewEntryLineIndices } from "../src/lib/order-line-review.ts";
import { fetchMyReviewState } from "../src/lib/review-client.ts";
import { createTranslator } from "../src/i18n/translate.ts";
import { jsonResponse, withFetch } from "./helpers/fetch-mock.mjs";

const order = {
  orderId: 9, orderCode: "OD-9", status: "COMPLETED", customerName: "Synthetic", customerPhone: "0900000000",
  deliveryAddress: "HCM", subTotal: 100000, discountAmount: 0, shippingFee: 0, totalAmount: 100000,
  voucherId: null, voucherCode: null, voucherCampaignName: null, voucherCampaignVersion: null, createdAt: "2026-10-30T20:00:00",
  customer: { customerId: 7, fullName: "Synthetic", phoneNumber: "0900000000" }, note: null,
  items: [{ skuId: 3, productId: 42, productName: "Tee", color: null, size: "M", imageUrl: null, quantity: 1, unitPrice: 100000, totalPrice: 100000, discountAmount: 0 }],
};

test("order lines carry a valid productId for the review entry and product link", () => {
  assert.equal(normalizeOrderDetail(order).items[0].productId, 42);
  assert.equal(normalizeOrderDetail({ ...order, items: [{ ...order.items[0], productId: undefined }] }).items[0].productId, null);
  assert.equal(normalizeOrderDetail({ ...order, items: [{ ...order.items[0], productId: -3 }] }).items[0].productId, null);
});

test("admin reviews screen requires the review permission", () => {
  assert.equal(routePermission("/quan-tri/danh-gia"), "REVIEW_MODERATE");
  assert.equal(missingRoutePermission("/quan-tri/danh-gia", "ADMIN", []), null);
  assert.equal(missingRoutePermission("/quan-tri/danh-gia", "STAFF", ["PRODUCT_VIEW"]), "REVIEW_MODERATE");
  assert.equal(missingRoutePermission("/quan-tri/danh-gia", "STAFF", ["REVIEW_MODERATE"]), null);
});

test("order renders at most one review entry per product on COMPLETED orders", () => {
  const items = [
    { skuId: 101, productId: 42 },
    { skuId: 102, productId: 42 },
    { skuId: 201, productId: null },
    { skuId: 301, productId: 99 },
    { skuId: 302, productId: 99 },
  ];
  assert.deepEqual([...reviewEntryLineIndices("COMPLETED", items)], [0, 3]);
  for (const status of ["PENDING", "CONFIRMED", "PACKING", "SHIPPING", "CANCELLED", "RETURNED"]) {
    assert.deepEqual([...reviewEntryLineIndices(status, items)], []);
  }
});

test("order-line review view maps eligible, reviewed, not eligible, and unauthenticated states", async () => {
  assert.deepEqual(resolveOrderLineReviewView(42, undefined), { kind: "loading" });
  assert.deepEqual(resolveOrderLineReviewView(42, null), { kind: "hidden" });
  assert.deepEqual(
    resolveOrderLineReviewView(42, {
      canReview: true,
      purchased: true,
      alreadyReviewed: false,
      reason: null,
      myReview: null,
    }),
    { kind: "eligible", href: "/san-pham/42?review=1#danh-gia" },
  );
  assert.deepEqual(
    resolveOrderLineReviewView(42, {
      canReview: false,
      purchased: true,
      alreadyReviewed: true,
      reason: "ALREADY_REVIEWED",
      myReview: {
        id: 7,
        productId: 42,
        rating: 4,
        title: "Tốt",
        body: "Đúng mô tả",
        sizeFit: "VUA",
        verifiedPurchase: true,
        authorName: "Nguyễn A.",
        createdAt: "2026-11-30T09:00:00",
        updatedAt: "2026-11-30T09:00:00",
      },
    }),
    { kind: "reviewed", rating: 4, href: "/san-pham/42?review=edit#danh-gia" },
  );
  assert.deepEqual(
    resolveOrderLineReviewView(42, {
      canReview: false,
      purchased: false,
      alreadyReviewed: false,
      reason: "NOT_PURCHASED",
      myReview: null,
    }),
    { kind: "hidden" },
  );
  assert.deepEqual(
    resolveOrderLineReviewView(42, {
      canReview: false,
      purchased: true,
      alreadyReviewed: true,
      reason: "ALREADY_REVIEWED",
      myReview: null,
    }),
    { kind: "hidden" },
  );

  await withFetch(
    async () => jsonResponse({
      success: true,
      result: { canReview: true, purchased: true, alreadyReviewed: false, reason: null, myReview: null },
    }),
    async () => {
      assert.equal(resolveOrderLineReviewView(42, await fetchMyReviewState(42)).kind, "eligible");

      globalThis.fetch = async () => jsonResponse({
        success: true,
        result: {
          canReview: false,
          purchased: true,
          alreadyReviewed: true,
          reason: "ALREADY_REVIEWED",
          myReview: {
            id: 8,
            productId: 42,
            rating: 5,
            title: "Rất ổn",
            body: "Mặc vừa",
            sizeFit: "VUA",
            verifiedPurchase: true,
            authorName: "Nguyễn A.",
            createdAt: "2026-11-30T09:00:00",
            updatedAt: "2026-11-30T09:00:00",
          },
        },
      });
      assert.equal(resolveOrderLineReviewView(42, await fetchMyReviewState(42)).kind, "reviewed");

      globalThis.fetch = async () => jsonResponse({
        success: true,
        result: { canReview: false, purchased: false, alreadyReviewed: false, reason: "NOT_PURCHASED", myReview: null },
      });
      assert.equal(resolveOrderLineReviewView(42, await fetchMyReviewState(42)).kind, "hidden");

      globalThis.fetch = async () => jsonResponse({ success: false, message: "Chưa đăng nhập" }, 401);
      assert.equal(resolveOrderLineReviewView(42, await fetchMyReviewState(42)).kind, "hidden");

      globalThis.fetch = async () => jsonResponse({ success: false, message: "Chỉ khách hàng" }, 403);
      assert.equal(resolveOrderLineReviewView(42, await fetchMyReviewState(42)).kind, "hidden");
    },
  );
});

test("order-line review aria-label templates include product name in vi and en", () => {
  const viT = createTranslator("vi");
  const enT = createTranslator("en");
  assert.equal(viT("Đánh giá {0}", ["Áo sơ mi linen"]), "Đánh giá Áo sơ mi linen");
  assert.equal(enT("Đánh giá {0}", ["Áo sơ mi linen"]), "Review Áo sơ mi linen");
  assert.equal(viT("Sửa đánh giá {0}", ["Quần tây"]), "Sửa đánh giá Quần tây");
  assert.equal(enT("Sửa đánh giá {0}", ["Quần tây"]), "Edit review for Quần tây");
});
