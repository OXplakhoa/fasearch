import assert from "node:assert/strict";
import test, { describe } from "node:test";
import {
  discountLines,
  formatVndContract,
  newOperationKey,
  orderStatusLabel,
  paymentMethodLabel,
  paymentStatusLabel,
  validateCancelReason,
  validateCashTender,
} from "../src/lib/commerce.ts";
import {
  CommerceError,
  DEFAULT_WEIGHT_PER_ITEM_GRAM,
  calculateCartWeightGram,
  formatCommerceUpstreamError,
  formatMoney,
  isCustomerSafeReason,
  normalizeCartQuote,
  normalizeCheckoutOrder,
  normalizeOrderDetail,
  normalizeOrderPage,
  normalizeShipping,
  orderStatusText,
} from "../src/lib/customer-commerce.ts";
import {
  createCustomerOrder,
  quoteCustomerCart,
  readCommerceResponse,
} from "../src/lib/customer-commerce-client.ts";
import { checkoutBody, shippingQuoteBody } from "../src/lib/server/customer-commerce-validation.ts";
import { envelope, jsonResponse, withFetch } from "./helpers/fetch-mock.mjs";

const baseOrder = {
  orderId: 9, orderCode: "OD-9", status: "PENDING", customerName: "Synthetic", customerPhone: "0900000000",
  deliveryAddress: "HCM District 1", subTotal: 100000, discountAmount: 10000, shippingFee: 15000, totalAmount: 105000,
  voucherId: 4, voucherCode: "SAVE10", voucherCampaignName: "Summer", voucherCampaignVersion: 2, createdAt: "2026-10-30T20:00:00",
  customer: { customerId: 7, fullName: "Synthetic", phoneNumber: "0900000000" }, note: null,
  items: [{ skuId: 3, productName: "Tee", color: null, size: "M", imageUrl: null, quantity: 1, unitPrice: 100000, totalPrice: 100000, discountAmount: 10000 }],
};

const legacyVoucherIdOnlyOrder = {
  orderId: 1, orderCode: "LEGACY-1", status: "COMPLETED", customerName: null, customerPhone: null,
  deliveryAddress: null, subTotal: 300000, discountAmount: 0, shippingFee: 30000, totalAmount: 300000,
  voucherId: 1, voucherCode: null, voucherCampaignName: null, voucherCampaignVersion: null,
  replayed: false, createdAt: "2026-10-30T20:00:00", note: null, customer: null,
  items: [{ skuId: 1, productName: "Legacy item", color: null, size: null, imageUrl: null, quantity: 2, unitPrice: 150000, totalPrice: 300000, discountAmount: 0 }],
};

const validCheckout = {
  deliveryAddress: "123 Nguyễn Trãi, Phường Bến Thành, Thành phố Hồ Chí Minh",
  province: "Thành phố Hồ Chí Minh",
  ward: "Phường Bến Thành",
  receiverName: "Synthetic",
  receiverPhone: "0900000000",
  paymentMethod: "COD",
  shippingFee: 15000,
};
const fingerprint = "b".repeat(64);

describe("commerce helpers & formatting", () => {
  test("operation keys are unique, labels map statuses, and money formats cleanly", () => {
    const a = newOperationKey();
    const b = newOperationKey();
    assert.ok(a && b && a !== b);

    assert.equal(orderStatusLabel("MOI_TAO"), "Mới tạo");
    assert.equal(orderStatusLabel("DA_GIAO_VAN_CHUYEN"), "Đã giao vận chuyển");
    assert.equal(orderStatusLabel("TAM_LUU"), "Tạm lưu (POS)");
    assert.equal(paymentStatusLabel("CHUA_THANH_TOAN"), "Chưa thanh toán");
    assert.equal(paymentMethodLabel("TIEN_MAT"), "Tiền mặt (POS)");
    assert.equal(formatVndContract(150000), "150.000₫");

    assert.match(formatMoney(0), /0/);
    assert.match(formatMoney(0), /đ|₫/i);
    assert.match(formatMoney(300000), /300/);
    assert.equal(orderStatusText("PENDING"), "Chờ xác nhận");
    assert.equal(orderStatusText("CONFIRMED"), "Đã xác nhận");
    assert.equal(orderStatusText("SHIPPING"), "Đang giao");
  assert.equal(orderStatusText("COMPLETED"), "Hoàn thành");
    assert.equal(orderStatusText("CANCELLED"), "Đã hủy");
  });

  test("etaLabel localizes day and hour ranges cleanly across vi, en, and ja", async () => {
    const { etaLabel } = await import("../src/lib/checkout-eta.ts");
    const { createTranslator } = await import("../src/i18n/translate.ts");
    const viT = createTranslator("vi");
    const enT = createTranslator("en");
    const jaT = createTranslator("ja");

    assert.equal(etaLabel("", jaT), "");
    assert.equal(etaLabel("2h - 4h", jaT), "2時間 - 4時間");
    assert.equal(etaLabel("2-4h", jaT), "2-4時間");
    assert.equal(etaLabel("2h-4h", jaT), "2時間-4時間");
    assert.equal(etaLabel("1 giờ", jaT), "1時間");
    assert.equal(etaLabel("1 - 3 ngày", jaT), "1 - 3日");
    assert.equal(etaLabel("2 - 3", jaT), "2 - 3日");

    assert.equal(etaLabel("2h - 4h", enT), "2 hours - 4 hours");
    assert.equal(etaLabel("1h - 2h", enT), "1 hour - 2 hours");
    assert.equal(etaLabel("1h", enT), "1 hour");
    assert.equal(etaLabel("1 ngày", enT), "1 day");
    assert.equal(etaLabel("1 - 3 ngày", enT), "1 - 3 days");

    assert.equal(etaLabel("2h - 4h", viT), "2h - 4h");
    assert.equal(etaLabel("2 - 3", viT), "2 - 3 ngày");
  });

  test("cancel reason and cash tender validation", () => {
    assert.equal(validateCancelReason(" đổi ý "), "đổi ý");
    assert.throws(() => validateCancelReason("  "), /lý do/);
    assert.equal(validateCashTender("200000", 150000), 200000);
    assert.equal(validateCashTender("150.000", 150000), 150000);
    assert.throws(() => validateCashTender("100000", 150000), /chưa đủ/);
    assert.throws(() => validateCashTender("0", 10), /dương/);
    assert.throws(() => validateCashTender("abc", 10), /dương/);
  });

  test("discountLines splits voucher and points or stays honest on legacy orders", () => {
    const snap = discountLines({ giamGia: 33000, giamVoucher: 30000, giamDiem: 3000, diemSuDung: 3, maVoucher: 5 });
    assert.equal(snap.length, 2);
    assert.match(snap[0].label, /Voucher #5/);
    assert.equal(snap[0].amount, 30000);
    assert.match(snap[1].label, /Điểm đã dùng \(3\)/);
    assert.equal(snap[1].amount, 3000);

    const releasedVoucher = discountLines({ giamGia: 30000, giamVoucher: 30000, maVoucher: null });
    assert.deepEqual(releasedVoucher, [{ label: "Voucher (đã chốt)", amount: 30000 }]);

    const legacyUnk = discountLines({ phanBoGiamXacDinh: false, giamGia: 33000, giamVoucher: null, giamDiem: null, diemSuDung: 3 });
    assert.equal(legacyUnk.length, 1);
    assert.match(legacyUnk[0].label, /chưa xác định phân bổ/);
    assert.deepEqual(discountLines({ phanBoGiamXacDinh: false, giamGia: 0, giamVoucher: null, giamDiem: null, diemSuDung: 0 }), []);

    const oldShape = discountLines({ giamGia: 15000, giamVoucher: null, giamDiem: null, diemSuDung: 0, maVoucher: null });
    assert.equal(oldShape.length, 1);
    assert.equal(oldShape[0].label, "Giảm giá");
    assert.deepEqual(discountLines({ giamGia: 0 }), []);
  });
});

describe("customer commerce error masking & shipping weight", () => {
  test("F1 regression: computes shipping weight at 300g per item with 1g min bound", () => {
    assert.equal(DEFAULT_WEIGHT_PER_ITEM_GRAM, 300);
    assert.equal(calculateCartWeightGram(1), 300);
    assert.equal(calculateCartWeightGram(2), 600);
    assert.equal(calculateCartWeightGram(0), 1);
    assert.equal(calculateCartWeightGram(-1), 1);
  });

  test("F2 regression: prevents raw upstream validation reasons from reaching customer-visible errors", async () => {
    const rawEnglishReason = "Insufficient stock for SKU 56";
    const upstreamPayload = { code: 400, message: "Validation failed", errors: [{ field: "quantity", reason: rawEnglishReason }] };

    const safeResult = formatCommerceUpstreamError(400, upstreamPayload, true);
    assert.equal(safeResult.status, 400);
    assert.equal(safeResult.body.errors, undefined);
    const safeErr = await readCommerceResponse(jsonResponse(safeResult.body, 400), (v) => v).catch((e) => e);
    assert.ok(safeErr instanceof CommerceError);
    assert.match(safeErr.message, /Lựa chọn này tạm hết hàng/);
    assert.equal(safeErr.message.includes(rawEnglishReason), false);

    const nonSafeResult = formatCommerceUpstreamError(400, upstreamPayload, false);
    assert.ok(Array.isArray(nonSafeResult.body.errors));
    const nonSafeErr = await readCommerceResponse(jsonResponse(nonSafeResult.body, 400), (v) => v).catch((e) => e);
    assert.ok(nonSafeErr instanceof CommerceError);
    assert.equal(nonSafeErr.message.includes(rawEnglishReason), false);

    assert.equal(isCustomerSafeReason(rawEnglishReason), false);
    assert.equal(isCustomerSafeReason("Allowed maximum: 4"), false);
    assert.equal(isCustomerSafeReason("NullPointerException on SKU query"), false);
    assert.equal(isCustomerSafeReason("Số lượng vượt quá tồn kho"), true);
  });
});

describe("customer commerce voucher & loyalty snapshots", () => {
  test("order detail preserves voucher identity and frozen SKU discount allocations", () => {
    const order = normalizeOrderDetail(baseOrder);
    assert.equal(order.voucherCode, "SAVE10");
    assert.equal(order.voucherCampaignVersion, 2);
    assert.equal(order.items[0].discountAmount, 10000);
  });

  test("legacy voucher-ID-only order remains readable without invented voucher metadata", () => {
    const list = normalizeOrderPage({ content: [legacyVoucherIdOnlyOrder], pageNumber: 2, pageSize: 10, totalElements: 25, totalPages: 3, last: true });
    assert.equal(list.items[0].voucherId, 1);
    assert.equal(list.items[0].voucherCode, null);

    const detail = normalizeOrderDetail(legacyVoucherIdOnlyOrder);
    assert.equal(detail.voucherId, 1);
    assert.equal(detail.voucherCode, null);
    assert.equal(detail.voucherCampaignName, null);
    assert.equal(detail.voucherCampaignVersion, null);
    assert.equal(detail.discountAmount, 0);
    assert.equal(detail.items[0].discountAmount, 0);

    const withLegacyFields = normalizeOrderDetail({ ...legacyVoucherIdOnlyOrder, voucherCampaignName: "Historical name", voucherCampaignVersion: 0 });
    assert.equal(withLegacyFields.voucherCampaignName, "Historical name");
    assert.equal(withLegacyFields.voucherCampaignVersion, 0);
    assert.throws(() => normalizeOrderDetail({ ...legacyVoucherIdOnlyOrder, voucherCode: "" }), /trục trặc/);
    assert.throws(() => normalizeOrderDetail({ ...legacyVoucherIdOnlyOrder, discountAmount: undefined }), /trục trặc/);
    assert.throws(() => normalizeOrderDetail({ ...legacyVoucherIdOnlyOrder, voucherCampaignVersion: -1 }), /trục trặc/);
    assert.throws(() => normalizeOrderDetail({ ...baseOrder, discountAmount: undefined }), /trục trặc/);
    assert.throws(() => normalizeOrderDetail({ ...baseOrder, items: [{ ...baseOrder.items[0], discountAmount: undefined }] }), /trục trặc/);
  });

  test("checkout with a requested voucher requires the matching complete persisted snapshot", async () => {
    const pendingLegacyShape = { ...legacyVoucherIdOnlyOrder, status: "PENDING" };
    assert.throws(() => normalizeCheckoutOrder(pendingLegacyShape, "SAVE10"), /trục trặc/);
    assert.throws(() => normalizeCheckoutOrder({ ...baseOrder, voucherCode: "OTHER" }, "SAVE10"), /trục trặc/);
    assert.equal(normalizeCheckoutOrder(baseOrder, " save10 ").voucherCampaignVersion, 2);

    await withFetch(
      async () => jsonResponse(envelope(pendingLegacyShape)),
      async () => {
        await assert.rejects(
          createCustomerOrder({ ...validCheckout, shippingFee: 0, voucherCode: "SAVE10", quoteFingerprint: "a".repeat(64), expectedMerchandiseAmountDue: 300000, checkoutKey: "checkout-test" }),
          (error) => error instanceof CommerceError && error.status === 502,
        );
      },
    );
  });

  test("checkout create response rejects unexpected voucher and preserves no-voucher, points-only, and requested-voucher orders", async () => {
    const plainNoVoucher = {
      ...baseOrder, discountAmount: 0, totalAmount: 115000, voucherId: null, voucherCode: null,
      voucherCampaignName: null, voucherCampaignVersion: null, redeemedPoints: 0, pointsDiscount: 0,
      loyaltyPolicyId: null, loyaltyPolicyVersion: null, redeemCurrencyPerPointSnapshot: null,
    };
    const pointsOnly = {
      ...plainNoVoucher, discountAmount: 2000, totalAmount: 113000, redeemedPoints: 2,
      pointsDiscount: 2000, loyaltyPolicyId: 7, loyaltyPolicyVersion: 2, redeemCurrencyPerPointSnapshot: 1000,
    };
    const input = { ...validCheckout, quoteFingerprint: "a".repeat(64), expectedMerchandiseAmountDue: 100000, checkoutKey: "checkout-test" };
    let responseOrder = plainNoVoucher;
    await withFetch(
      async () => jsonResponse(envelope(responseOrder)),
      async () => {
        assert.equal((await createCustomerOrder(input)).voucherId, null);

        responseOrder = pointsOnly;
        const pointsOrder = await createCustomerOrder({ ...input, redeemedPoints: 2 });
        assert.equal(pointsOrder.voucherId, null);
        assert.equal(pointsOrder.pointsDiscount, 2000);

        responseOrder = baseOrder;
        assert.equal((await createCustomerOrder({ ...input, voucherCode: "SAVE10" })).voucherCode, "SAVE10");

        responseOrder = { ...legacyVoucherIdOnlyOrder, orderId: 10, status: "PENDING", voucherId: 73, discountAmount: 10 };
        await assert.rejects(createCustomerOrder(input), (error) => error instanceof CommerceError && error.status === 502);
      },
    );
  });

  test("cart quote requires complete S2 fields, preserves sale lines, and surfaces localized v1.4 errors", async () => {
    const raw = {
      items: [
        { skuId: 3, productName: "Tee", quantity: 1, unitPrice: 70000, totalPrice: 70000, discountAmount: 0, pointsDiscountAmount: 0, originalUnitPrice: 100000, saleRemaining: 3 },
        { skuId: 4, productName: "Cap", quantity: 1, unitPrice: 50000, totalPrice: 50000, discountAmount: 0, pointsDiscountAmount: 0 },
      ],
      subTotal: 120000, voucherCode: "SAVE10", voucherDiscount: 10000, remainingMerchandiseAmount: 110000,
      redeemedPoints: 0, pointsDiscount: 0, allowedRedeemedPoints: 0, availablePoints: null, policyStatus: "UNCONFIGURED",
      loyaltyPolicyId: null, loyaltyPolicyVersion: null, redeemCurrencyPerPoint: null, merchandiseAmountDue: 110000,
      quoteFingerprint: "a".repeat(64),
    };
    const valid = normalizeCartQuote(raw);
    assert.equal(valid.merchandiseAmountDue, 110000);
    assert.equal(valid.availablePoints, null);
    assert.equal(valid.items[0].originalUnitPrice, 100000);
    assert.equal(valid.items[0].saleRemaining, 3);
    assert.equal(valid.items[1].originalUnitPrice, null);
    assert.equal(valid.items[1].saleRemaining, null);
    assert.throws(() => normalizeCartQuote({ ...raw, quoteFingerprint: "ABC" }), /trục trặc/);
    assert.throws(() => normalizeCartQuote({ ...raw, merchandiseAmountDue: 0 }), /trục trặc/);
    assert.throws(() => normalizeCartQuote({ ...raw, pointsDiscount: 1 }), /trục trặc/);

    await withFetch(
      async () =>
        jsonResponse(
          { success: false, code: 4204, message: "Điểm vượt quá giới hạn.", result: null, errors: [{ field: "redeemedPoints", reason: "Allowed maximum: 4" }] },
          409,
        ),
      async () => {
        await assert.rejects(quoteCustomerCart(null, 5), (error) => {
          assert.ok(error instanceof CommerceError);
          assert.equal(error.status, 409);
          assert.equal(error.code, "4204");
          assert.match(error.message, /Điểm vượt quá/);
          assert.equal(error.message.includes("Allowed maximum"), false);
          return true;
        });
      },
    );
  });
});

describe("checkout & shipping validation", () => {
  test("checkout BFF whitelists fields, validates phone, selectedSkuIds, coordinates, and quote confirmation", () => {
    assert.deepEqual(
      checkoutBody({ ...validCheckout, totalAmount: 1, discountAmount: 999999, subTotal: 1, unitPrice: 0, pointsDiscount: 999999, availablePoints: 999999 }),
      { ok: true, body: validCheckout },
    );

    for (const fields of [{ province: undefined }, { ward: "" }, { ward: "x".repeat(101) }]) {
      const result = checkoutBody({ ...validCheckout, ...fields, deliveryLatitude: 10.8, deliveryLongitude: 106.6 });
      assert.equal(result.ok, false);
      assert.equal(result.code, "INVALID_SHIPPING_ADDRESS");
    }

    assert.equal(checkoutBody({ ...validCheckout, receiverPhone: "+84900000000" }).ok, true);
    assert.equal(checkoutBody({ ...validCheckout, receiverPhone: "090000000" }).ok, false);
    assert.equal(checkoutBody({ ...validCheckout, receiverPhone: "09000000000" }).ok, false);

    assert.deepEqual(checkoutBody({ ...validCheckout, selectedSkuIds: [101, 102, 101] }), {
      ok: true,
      body: { ...validCheckout, selectedSkuIds: [101, 102] },
    });
    assert.equal(checkoutBody({ ...validCheckout, selectedSkuIds: [] }).ok, false);

    const withVoucher = checkoutBody({ ...validCheckout, voucherCode: " save10 ", quoteFingerprint: fingerprint, expectedMerchandiseAmountDue: 90000, checkoutKey: "attempt-1", totalAmount: 1 });
    assert.deepEqual(withVoucher, { ok: true, body: { ...validCheckout, voucherCode: "SAVE10", quoteFingerprint: fingerprint, expectedMerchandiseAmountDue: 90000, checkoutKey: "attempt-1" } });
    assert.equal(checkoutBody({ ...validCheckout, voucherCode: "SAVE10" }).ok, false);
    assert.deepEqual(checkoutBody({ ...validCheckout, redeemedPoints: 2, quoteFingerprint: fingerprint, expectedMerchandiseAmountDue: 70000, checkoutKey: "attempt-2", pointsDiscount: 999999 }), {
      ok: true,
      body: { ...validCheckout, redeemedPoints: 2, quoteFingerprint: fingerprint, expectedMerchandiseAmountDue: 70000, checkoutKey: "attempt-2" },
    });

    for (const bad of [
      { redeemedPoints: 1 }, { redeemedPoints: 1.5 }, { redeemedPoints: Number.MAX_SAFE_INTEGER + 1 },
      { quoteFingerprint: fingerprint },
      { quoteFingerprint: "A".repeat(64), expectedMerchandiseAmountDue: 1, checkoutKey: "attempt" },
      { voucherCode: "X".repeat(51), quoteFingerprint: fingerprint, expectedMerchandiseAmountDue: 1, checkoutKey: "attempt" },
    ]) assert.equal(checkoutBody({ ...validCheckout, ...bad }).ok, false);

    assert.deepEqual(checkoutBody({ ...validCheckout, deliveryLatitude: 10.8070354, deliveryLongitude: 106.6287031 }), {
      ok: true,
      body: { ...validCheckout, deliveryLatitude: 10.8070354, deliveryLongitude: 106.6287031 },
    });
    assert.equal(checkoutBody({ ...validCheckout, deliveryLatitude: 0, deliveryLongitude: 0 }).ok, true);
    for (const pair of [{ deliveryLatitude: 10 }, { deliveryLongitude: 106 }, { deliveryLatitude: NaN, deliveryLongitude: 106 }, { deliveryLatitude: 91, deliveryLongitude: 106 }, { deliveryLatitude: 10, deliveryLongitude: 181 }, { deliveryLatitude: null, deliveryLongitude: null }]) {
      assert.equal(checkoutBody({ ...validCheckout, ...pair }).ok, false);
    }
  });

  test("shipping normalization, out-of-city pin error, and PDP shipping estimate", () => {
    const raw = { shippingFee: 0, estimatedDays: "1 - 3 ngày", distanceKm: 12.345, method: "estimate", baseFee: 35000, shippingDiscount: 35000 };
    assert.deepEqual(normalizeShipping(raw), raw);
    assert.throws(() => normalizeShipping({ ...raw, distanceKm: -1 }));
    assert.equal(normalizeShipping({ shippingFee: 25000 }).shippingFee, 25000);
    assert.equal(normalizeShipping({ shippingFee: 25000 }).method, "flat");

    const pinErr = formatCommerceUpstreamError(400, { code: 4111, errors: [{ field: "deliveryLatitude", reason: "Internal reason" }] }, true);
    assert.equal(pinErr.body.message, "Ghim giao hàng phải nằm trong TP.HCM.");
    assert.equal(pinErr.body.errors, undefined);

    const base = { province: "Thành phố Hồ Chí Minh", ward: "Phường Bến Thành" };
    const est334 = shippingQuoteBody({ ...base, estimateOnly: true, totalWeightGram: calculateCartWeightGram(334) });
    assert.equal(est334.ok, true);
    if (est334.ok) {
      assert.equal(est334.body.estimateOnly, true);
      assert.equal(est334.body.quantity, 334);
    }
    const est999 = shippingQuoteBody({ ...base, estimateOnly: true, totalWeightGram: calculateCartWeightGram(999) });
    assert.equal(est999.ok, true);
    if (est999.ok) {
      assert.equal(est999.body.estimateOnly, true);
      assert.equal(est999.body.quantity, 999);
    }
    const wholeCart = shippingQuoteBody({ ...base, totalWeightGram: calculateCartWeightGram(2) });
    assert.equal(wholeCart.ok, true);
    if (wholeCart.ok) {
      assert.equal(wholeCart.body.estimateOnly, undefined);
      assert.equal(wholeCart.body.quantity, undefined);
    }
    const selectedCart = shippingQuoteBody({ ...base, selectedSkuIds: [101, 102], totalWeightGram: calculateCartWeightGram(1200) });
    assert.equal(selectedCart.ok, true);
    if (selectedCart.ok) {
      assert.equal(selectedCart.body.estimateOnly, undefined);
      assert.equal(selectedCart.body.quantity, undefined);
      assert.deepEqual(selectedCart.body.selectedSkuIds, [101, 102]);
    }
    const badEstimate = shippingQuoteBody({ ...base, estimateOnly: "yes", totalWeightGram: 300 });
    assert.equal(badEstimate.ok, false);
    const tooHeavy = shippingQuoteBody({ ...base, totalWeightGram: 999 * DEFAULT_WEIGHT_PER_ITEM_GRAM + 1 });
    assert.equal(tooHeavy.ok, false);
    if (!tooHeavy.ok) assert.equal(tooHeavy.code, "INVALID_WEIGHT");
    for (const bad of [0, -1, 1.5, "300"]) {
      const res = shippingQuoteBody({ ...base, totalWeightGram: bad });
      assert.equal(res.ok, false);
      if (!res.ok) assert.equal(res.code, "INVALID_WEIGHT");
    }
  });
});
