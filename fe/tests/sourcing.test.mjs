import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  clearSourcingDraft,
  computeDepositPreview,
  cropPixelBox,
  normalizeCropDrag,
  readSourcingDraft,
  saveSourcingDraft,
  SOURCING_DRAFT_KEY,
  SOURCING_DRAFT_TTL_MS,
  toSourcingImageProxyUrl,
} from "../src/lib/sourcing.ts";
import { normalizeOrderDetail, normalizePaymentAttempt } from "../src/lib/customer-commerce.ts";
import { createMemoryStorage } from "./helpers/memory-storage.mjs";

describe("photo crop helpers", () => {
  it("normalizes drags in any direction and rejects tiny accidental clicks", () => {
    assert.equal(normalizeCropDrag(0.2, 0.2, 0.21, 0.21), null);
    assert.deepEqual(normalizeCropDrag(0.8, 0.7, 0.2, 0.1), {
      x: 0.2,
      y: 0.1,
      width: 0.6,
      height: 0.6,
    });
    assert.deepEqual(normalizeCropDrag(-0.4, 0.5, 1.5, 0.9), {
      x: 0,
      y: 0.5,
      width: 1,
      height: 0.4,
    });
  });

  it("maps normalized crop box into bounded natural image pixels", () => {
    assert.deepEqual(
      cropPixelBox(1000, 800, { x: 0.25, y: 0.1, width: 0.5, height: 0.5 }),
      { sx: 250, sy: 80, sw: 500, sh: 400 },
    );
  });
});

describe("sourcing draft across login redirect", () => {
  it("persists and restores draft for matching returnPath, preserving crop metadata", () => {
    const storage = createMemoryStorage();
    saveSourcingDraft(storage, {
      description: "Áo khoác kaki beige",
      sizeWish: "M",
      colorWish: "Be",
      budgetVnd: "850000",
      contactEmail: "khach@example.com",
      contactPhone: "0901234567",
      sourceProductId: null,
      photos: [{ dataUrl: "data:image/jpeg;base64,abc", fileName: "ao.jpg", crop: { x: 0.1, y: 0.2, width: 0.5, height: 0.6 } }],
      returnPath: "/tim-kiem-ai",
    });

    assert.equal(readSourcingDraft(storage, "/san-pham/12"), null);
    const restored = readSourcingDraft(storage, "/tim-kiem-ai");
    assert.equal(restored?.description, "Áo khoác kaki beige");
    assert.equal(restored?.photos.length, 1);
    assert.deepEqual(restored?.photos[0]?.crop, { x: 0.1, y: 0.2, width: 0.5, height: 0.6 });

    clearSourcingDraft(storage);
    assert.equal(readSourcingDraft(storage, "/tim-kiem-ai"), null);
  });

  it("expires stale drafts older than TTL", () => {
    const storage = createMemoryStorage();
    storage.setItem(SOURCING_DRAFT_KEY, JSON.stringify({
      description: "Old",
      returnPath: "/tim-kiem-ai",
      savedAt: Date.now() - SOURCING_DRAFT_TTL_MS - 1000,
    }));
    assert.equal(readSourcingDraft(storage, "/tim-kiem-ai"), null);
  });
});

describe("deposit preview & image proxy URL normalization", () => {
  it("computes deposit and remaining COD amounts accurately", () => {
    assert.deepEqual(computeDepositPreview(1000000, 50), { deposit: 500000, remaining: 500000 });
    assert.deepEqual(computeDepositPreview(333333, 30), { deposit: 100000, remaining: 233333 });
    assert.deepEqual(computeDepositPreview(500000, 100), { deposit: 500000, remaining: 0 });
  });

  it("rewrites backend sourcing and catalog paths to same-origin BFF routes", () => {
    assert.equal(toSourcingImageProxyUrl("/api/v1/sourcing/images/abc-123.jpg"), "/api/sourcing/images/abc-123.jpg");
    assert.equal(toSourcingImageProxyUrl("/api/v1/products/images/item.webp"), "/api/catalog/product-images/item.webp");
    assert.equal(toSourcingImageProxyUrl("https://evil.example/a.jpg"), null);
  });
});

describe("sourcing deposit payment attempt & synthetic sourcing order item", () => {
  it("normalizes SOURCING_DEPOSIT attempt without orderId before webhook settles", () => {
    const attempt = normalizePaymentAttempt({
      id: 42,
      orderId: null,
      purpose: "SOURCING_DEPOSIT",
      sourcingQuoteId: 9,
      sourcingRequestId: 4,
      sourcingRequestCode: "YCTH-0004",
      provider: "STRIPE",
      status: "PENDING",
      amount: 500000,
      currency: "VND",
      checkoutUrl: "https://checkout.stripe.com/c/pay/cs_test_123",
      createdAt: "2026-12-07T10:00:00Z",
      expiresAt: null,
    });
    assert.equal(attempt.orderId, null);
    assert.equal(attempt.purpose, "SOURCING_DEPOSIT");
    assert.equal(attempt.sourcingRequestId, 4);
    assert.equal(attempt.sourcingRequestCode, "YCTH-0004");
  });

  it("normalizes sourcing order detail with nullable skuId and deposit/COD breakdown", () => {
    const detail = normalizeOrderDetail({
      orderId: 88,
      orderCode: "ORD-0088",
      status: "CONFIRMED",
      orderType: "ONLINE",
      subTotal: 1000000,
      shippingFee: 0,
      discountAmount: 0,
      totalAmount: 1000000,
      depositPaidAmount: 500000,
      remainingCodAmount: 500000,
      sourcingRequestId: 4,
      sourcingQuoteId: 9,
      createdAt: "2026-12-07T10:05:00Z",
      shippingAddress: "123 Lê Lợi, Q1",
      paymentStatus: "PENDING",
      paymentMethod: "STRIPE",
      items: [
        {
          skuId: null,
          productId: null,
          productName: "Áo khoác kaki (YCTH-0004)",
          color: "Be",
          size: "M",
          imageUrl: "/api/v1/sourcing/images/supplier-1.jpg",
          quantity: 1,
          unitPrice: 1000000,
          totalPrice: 1000000,
        },
      ],
    });
    assert.equal(detail.depositPaidAmount, 500000);
    assert.equal(detail.remainingCodAmount, 500000);
    assert.equal(detail.items[0].skuId, null);
    assert.equal(detail.items[0].imageUrl, "/api/sourcing/images/supplier-1.jpg");
  });
});
