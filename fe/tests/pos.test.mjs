import assert from "node:assert/strict";
import test, { describe } from "node:test";
import { NextRequest } from "next/server.js";
import { CommerceError } from "../src/lib/customer-commerce.ts";
import {
  normalizePosReceipt,
  posCreateDraft,
  posFindCustomer,
  posListDrafts,
  posPay,
  posQuote,
  posSearchProducts,
} from "../src/lib/pos-client.ts";
import { posDraftBody, posPaymentBody, posQuoteBody } from "../src/lib/server/pos-validation.ts";
import { forgetPosDraftRequest, getPosDraftRequest } from "../src/app/quan-tri/pos/request-key.ts";
import { envelope, jsonResponse, withFetch } from "./helpers/fetch-mock.mjs";
import { createMemoryStorage } from "./helpers/memory-storage.mjs";
import { registerNextAlias } from "./helpers/next-alias.mjs";

const requestKey = "590bf89f-4c5f-4b66-97af-6073d13c2cf6";
const fingerprint = "a".repeat(64);

describe("POS client contracts", () => {
  test("POS draft uses contract-native customerPhone and SKU lines", async () => {
    const calls = [];
    await withFetch(
      async (url, init) => {
        calls.push({ url: String(url), method: init.method, body: init.body });
        return jsonResponse(
          envelope({
            orderId: 15,
            status: "DRAFT",
            customer: { customerId: 7, fullName: "Test", phoneNumber: "0901234567" },
            items: [{ skuId: 3, productName: "Áo", quantity: 2, unitPrice: 50000 }],
          }),
          201,
        );
      },
      async () => {
        const draft = await posCreateDraft(
          { customerPhone: "0901234567", replacesDraftId: 11, items: [{ maSku: 3, soLuong: 2 }] },
          requestKey,
        );
        assert.equal(draft.maDonHang, 15);
        assert.equal(draft.customerName, "Test");
        assert.match(calls[0].url, /\/api\/staff\/pos\/drafts$/);
        assert.deepEqual(JSON.parse(calls[0].body), {
          requestKey,
          replacesDraftId: 11,
          customerPhone: "0901234567",
          items: [{ skuId: 3, quantity: 2 }],
        });
      },
    );
  });

  test("POS quote uses the v1.4 endpoint, business fields, and exact fingerprint", async () => {
    const calls = [];
    await withFetch(
      async (url, init) => {
        calls.push({ url: String(url), method: init.method, body: init.body });
        return jsonResponse(
          envelope({
            orderId: 15,
            items: [{ skuId: 3, productName: "Áo", quantity: 2, unitPrice: 100000, totalPrice: 200000, discountAmount: 20000, pointsDiscountAmount: 2000 }],
            subTotal: 200000,
            voucherCode: "SAVE10",
            voucherDiscount: 20000,
            remainingMerchandiseAmount: 180000,
            redeemedPoints: 2,
            pointsDiscount: 2000,
            allowedRedeemedPoints: 10,
            availablePoints: 15,
            policyStatus: "ENABLED",
            loyaltyPolicyId: 4,
            loyaltyPolicyVersion: 2,
            redeemCurrencyPerPoint: 1000,
            merchandiseAmountDue: 178000,
            quoteFingerprint: fingerprint,
          }),
        );
      },
      async () => {
        const quote = await posQuote(15, { voucherCode: "SAVE10", diemSuDung: 2 });
        assert.equal(quote.tongThanhToan, 178000);
        assert.equal(quote.diemDuocPhep, 10);
        assert.equal(quote.quoteFingerprint, fingerprint);
        assert.equal(quote.items[0].pointsDiscountAmount, 2000);
        assert.equal(quote.redeemCurrencyPerPoint, 1000);
        assert.match(calls[0].url, /\/api\/staff\/pos\/orders\/15\/quote$/);
        assert.deepEqual(JSON.parse(calls[0].body), { voucherCode: "SAVE10", redeemedPoints: 2 });
      },
    );
  });

  test("POS quote rejects a mismatched order id or inconsistent contract totals", async () => {
    const invalidQuotes = [
      { orderId: 16, items: [], subTotal: 200000, voucherCode: "SAVE10", voucherDiscount: 20000, remainingMerchandiseAmount: 180000, redeemedPoints: 2, pointsDiscount: 2000, allowedRedeemedPoints: 10, availablePoints: 15, policyStatus: "ENABLED", loyaltyPolicyId: 4, loyaltyPolicyVersion: 2, redeemCurrencyPerPoint: 1000, merchandiseAmountDue: 178000, quoteFingerprint: fingerprint },
      { orderId: 15, items: [], subTotal: 200000, voucherCode: "SAVE10", voucherDiscount: 20000, remainingMerchandiseAmount: 180000, redeemedPoints: 2, pointsDiscount: 2000, allowedRedeemedPoints: 10, availablePoints: 15, policyStatus: "ENABLED", loyaltyPolicyId: 4, loyaltyPolicyVersion: 2, redeemCurrencyPerPoint: 1000, merchandiseAmountDue: 0, quoteFingerprint: fingerprint },
    ];
    await withFetch(
      async () => jsonResponse(envelope(invalidQuotes.shift())),
      async () => {
        await assert.rejects(posQuote(15), (error) => error instanceof CommerceError && error.status === 502);
        await assert.rejects(posQuote(15), (error) => error instanceof CommerceError && error.status === 502);
      },
    );
  });

  test("POS pay sends quote fingerprint then joins the invoice to the persisted order snapshot", async () => {
    const calls = [];
    await withFetch(
      async (url, init) => {
        calls.push({ url: String(url), method: init.method, body: init.body });
        const result = init.method === "POST"
          ? { invoiceId: 9, orderId: 15, totalActualPaid: 178000, cashReceived: 200000, cashChange: 22000, redeemedPoints: 2, pointsDiscount: 2000, earnedPoints: 4, loyaltyPolicyId: 4, loyaltyPolicyVersion: 2, redeemCurrencyPerPointSnapshot: 1000 }
          : { orderId: 15, totalAmount: 178000, discountAmount: 20000, voucherId: 3, redeemedPoints: 2, pointsDiscount: 2000, earnedPoints: 4, loyaltyPolicyId: 4, loyaltyPolicyVersion: 2, redeemCurrencyPerPointSnapshot: 1000, items: [{ skuId: 3, productName: "Áo", quantity: 2, totalPrice: 200000, discountAmount: 20000, pointsDiscountAmount: 2000 }] };
        return jsonResponse(envelope(result));
      },
      async () => {
        const receipt = await posPay(15, { amountPaid: 200000, quoteFingerprint: fingerprint, voucherCode: "SAVE10", redeemedPoints: 2 });
        assert.equal(receipt.maHoaDon, 9);
        assert.equal(receipt.maDonHang, 15);
        assert.equal(receipt.tienThua, 22000);
        assert.equal(receipt.earnedPoints, 4);
        assert.match(calls[0].url, /\/api\/staff\/pos\/payments\/process$/);
        assert.deepEqual(JSON.parse(calls[0].body), {
          orderId: 15,
          paymentMethodCode: "CASH",
          amountPaid: 200000,
          voucherCode: "SAVE10",
          redeemedPoints: 2,
          quoteFingerprint: fingerprint,
        });
        assert.match(calls[1].url, /\/api\/staff\/pos\/receipts\/15$/);
      },
    );
  });

  test("POS searches map products and exact-phone customer projection, and list preserves server page", async () => {
    await withFetch(
      async (url) => {
        const s = String(url);
        if (s.includes("products")) {
          return jsonResponse(envelope([{ skuId: 2, productId: 1, productName: "Áo", price: 50000, availableStock: 4 }]));
        }
        if (s.includes("customers")) {
          assert.match(s, /customers\?phone=0901234567$/);
          return jsonResponse(envelope({ customerId: 4, fullName: "Lê An", availablePoints: 12, tierName: "Silver" }));
        }
        assert.match(s, /drafts\?page=1$/);
        return jsonResponse(envelope({ content: [{ orderId: 11, status: "DRAFT", items: [] }], pageNumber: 1, pageSize: 10, totalElements: 11, totalPages: 2 }));
      },
      async () => {
        const products = await posSearchProducts("áo");
        assert.equal(products.data[0].maSku, 2);
        assert.equal(products.data[0].soLuongKhaDung, 4);

        const customer = await posFindCustomer("0901234567");
        assert.equal(customer.maKh, 4);
        assert.equal(customer.hoTen, "Lê An");
        assert.equal(customer.diemTichLuy, 12);

        const page = await posListDrafts(1);
        assert.equal(page.page, 1);
        assert.equal(page.totalPages, 2);
        assert.equal(page.totalElements, 11);
        assert.deepEqual(page.data.map((draft) => draft.maDonHang), [11]);
      },
    );
  });
});

describe("POS receipts", () => {
  const invoice = {
    invoiceId: 10, orderId: 14, totalActualPaid: 150000, cashChange: 50000,
    redeemedPoints: 3, pointsDiscount: 3000, earnedPoints: 2,
    loyaltyPolicyId: 4, loyaltyPolicyVersion: 2, redeemCurrencyPerPointSnapshot: 1000,
  };
  const order = {
    orderId: 14, totalAmount: 150000, discountAmount: 30000, voucherId: 5,
    redeemedPoints: 3, pointsDiscount: 3000, earnedPoints: 2,
    loyaltyPolicyId: 4, loyaltyPolicyVersion: 2, redeemCurrencyPerPointSnapshot: 1000,
    items: [{ skuId: 2, productName: "Áo", quantity: 1, totalPrice: 150000, discountAmount: 30000, pointsDiscountAmount: 3000 }],
  };

  test("joins the contract invoice with its order snapshot and preserves voucher/points allocations", () => {
    const receipt = normalizePosReceipt(invoice, order);
    assert.equal(receipt.maDonHang, 14);
    assert.equal(receipt.maHoaDon, 10);
    assert.equal(receipt.tienThua, 50000);
    assert.equal(receipt.giamVoucher, 30000);
    assert.equal(receipt.giamDiem, 3000);
    assert.equal(receipt.earnedPoints, 2);
    assert.equal(receipt.loyaltyPolicyId, 4);
    assert.deepEqual(receipt.items, [{ maSku: 2, tenSpSnapshot: "Áo", soLuong: 1, tongDong: 150000, tienGiamGia: 30000, diemGiam: 3000 }]);
  });

  test("rejects an invoice/order mismatch and incomplete line snapshots", () => {
    assert.throws(() => normalizePosReceipt({ ...invoice, orderId: 15 }, order), /không khớp đơn hàng/);
    assert.throws(() => normalizePosReceipt(invoice, { ...order, items: undefined }), /không khớp đơn hàng/);
    assert.throws(() => normalizePosReceipt({ ...invoice, pointsDiscount: 1 }, order), /không khớp đơn/);
    assert.throws(() => normalizePosReceipt({ ...invoice, earnedPoints: 3 }, order), /không khớp đơn/);
    assert.throws(() => normalizePosReceipt(invoice, { ...order, items: [{ ...order.items[0], pointsDiscountAmount: null }] }), /Phân bổ điểm/);
  });

  test("legacy cash receipt without an S2 loyalty snapshot remains readable", () => {
    const receipt = normalizePosReceipt(
      { invoiceId: 11, orderId: 14, totalActualPaid: 150000, cashChange: 0 },
      { orderId: 14, totalAmount: 150000, discountAmount: 0, items: [{ skuId: 2, productName: "Áo", quantity: 1, totalPrice: 150000, discountAmount: 0 }] },
    );
    assert.equal(receipt.earnedPoints, null);
    assert.equal(receipt.diemSuDung, null);
  });
});

describe("POS validation, request key & BFF", () => {
  test("POS draft accepts only a bounded customer and unique valid SKU lines", () => {
    assert.deepEqual(posDraftBody({ requestKey, customerPhone: "0901234567", items: [{ skuId: 7, quantity: 2 }], ignored: 123 }), {
      requestKey,
      customerPhone: "0901234567",
      items: [{ skuId: 7, quantity: 2 }],
    });
    assert.equal(posDraftBody({ items: [{ skuId: 7, quantity: 1 }] }), null);
    assert.equal(posDraftBody({ requestKey, replacesDraftId: -1, items: [{ skuId: 7, quantity: 1 }] }), null);
    assert.equal(posDraftBody({ requestKey, replacesDraftId: 20, items: [{ skuId: 7, quantity: 1 }] }).replacesDraftId, 20);
    assert.equal(posDraftBody({ requestKey, items: [] }), null);
    assert.equal(posDraftBody({ requestKey, items: [{ skuId: 7, quantity: 1 }, { skuId: 7, quantity: 2 }] }), null);
    assert.equal(posDraftBody({ requestKey, customerPhone: "+84901234567", items: [{ skuId: 7, quantity: 1 }] })?.customerPhone, "+84901234567");
    assert.equal(posDraftBody({ requestKey, customerPhone: "+0901234567", items: [{ skuId: 7, quantity: 1 }] }), null);
  });

  test("POS quote canonicalizes a voucher and bounds integer points", () => {
    assert.deepEqual(posQuoteBody({ voucherCode: " save10 ", redeemedPoints: 3 }), { voucherCode: "SAVE10", redeemedPoints: 3 });
    assert.equal(posQuoteBody({ redeemedPoints: -1 }), null);
    assert.equal(posQuoteBody({ voucherCode: "BAD CODE" }), null);
  });

  test("POS payment normalizes benefits and validates supplied fingerprints", () => {
    assert.deepEqual(
      posPaymentBody({
        orderId: 9, paymentMethodCode: "CASH", amountPaid: 120000, voucherCode: "save10",
        redeemedPoints: 3, quoteFingerprint: fingerprint, expectedTotal: 1,
      }),
      {
        orderId: 9, paymentMethodCode: "CASH", amountPaid: 120000, voucherCode: "SAVE10",
        redeemedPoints: 3, quoteFingerprint: fingerprint,
      },
    );
    assert.deepEqual(posPaymentBody({ orderId: 9, paymentMethodCode: "CASH", amountPaid: 120000 }), {
      orderId: 9, paymentMethodCode: "CASH", amountPaid: 120000,
    });
    assert.equal(posPaymentBody({ orderId: 9, paymentMethodCode: "CASH", amountPaid: 120000, quoteFingerprint: "" }), null);
    assert.equal(posPaymentBody({ orderId: 9, paymentMethodCode: "CASH", amountPaid: 120000, quoteFingerprint: "   " }), null);
    assert.equal(posPaymentBody({ orderId: 9, paymentMethodCode: "CASH", amountPaid: 120000, quoteFingerprint: null }), null);
    assert.equal(posPaymentBody({ orderId: 9, paymentMethodCode: "CARD", amountPaid: 120000, quoteFingerprint: fingerprint }), null);
    assert.equal(posPaymentBody({ orderId: 9, paymentMethodCode: "CASH", amountPaid: 120000.5, quoteFingerprint: fingerprint }), null);
  });

  test("retrying the same draft keeps its request key until the server acknowledges it", async (context) => {
    const storage = createMemoryStorage();
    const original = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
    context.after(() => {
      if (original) Object.defineProperty(globalThis, "sessionStorage", original);
      else Reflect.deleteProperty(globalThis, "sessionStorage");
    });
    Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: storage });

    const items = [{ maSku: 12, soLuong: 1 }, { maSku: 4, soLuong: 2 }];
    const input = { items, customerPhone: "0900000000", replacesDraftId: 10 };
    const first = await getPosDraftRequest(5, input);
    const retry = await getPosDraftRequest(5, { ...input, items: items.toReversed() });
    assert.deepEqual(retry, first);
    assert.notEqual((await getPosDraftRequest(5, { ...input, replacesDraftId: 11 })).key, first.key);
    assert.notEqual((await getPosDraftRequest(6, input)).key, first.key);
    assert.equal([...storage._map.keys()].some((key) => key.includes(input.customerPhone)), false);
    forgetPosDraftRequest(first);
    assert.notEqual((await getPosDraftRequest(5, input)).key, first.key);
  });

  test("POS payment BFF forwards no-fingerprint requests and relays the backend decision", async (t) => {
    const origin = "https://pos.example.test";
    const backend = "https://backend.example.test";
    const prevOrigin = process.env.FASEARCH_AUTH_PILOT_ORIGIN;
    const prevBe = process.env.FASEARCH_BACKEND_URL;
    const prevAuthBe = process.env.FASEARCH_CUSTOMER_AUTH_BACKEND_URL;
    process.env.FASEARCH_AUTH_PILOT_ORIGIN = origin;
    process.env.FASEARCH_BACKEND_URL = backend;
    process.env.FASEARCH_CUSTOMER_AUTH_BACKEND_URL = backend;

    const deregister = registerNextAlias();
    t.after(() => {
      deregister();
      if (prevOrigin === undefined) delete process.env.FASEARCH_AUTH_PILOT_ORIGIN;
      else process.env.FASEARCH_AUTH_PILOT_ORIGIN = prevOrigin;
      if (prevBe === undefined) delete process.env.FASEARCH_BACKEND_URL;
      else process.env.FASEARCH_BACKEND_URL = prevBe;
      if (prevAuthBe === undefined) delete process.env.FASEARCH_CUSTOMER_AUTH_BACKEND_URL;
      else process.env.FASEARCH_CUSTOMER_AUTH_BACKEND_URL = prevAuthBe;
    });

    const { POST } = await import("../src/app/api/staff/pos/[...path]/route.ts");
    const { AUTH_ATTEMPT_COOKIE, AUTH_COOKIE } = await import("../src/lib/server/customer-auth.ts");

    const attempt = "pos-test-attempt-01";
    const body = { orderId: 9, paymentMethodCode: "CASH", amountPaid: 120000 };
    const invoice = { invoiceId: 35, orderCode: "POS-20261130-001" };
    let settled = false;
    const payments = [];
    t.mock.method(globalThis, "fetch", async (url, init) => {
      if (url === `${backend}/api/v1/auth/my-info`) {
        return jsonResponse({ result: { id: 1, role: "STAFF", status: "ACTIVE" } });
      }
      assert.equal(url, `${backend}/api/v1/payments/process`);
      assert.equal(init.method, "POST");
      payments.push(JSON.parse(init.body));
      return settled
        ? jsonResponse({ success: true, result: invoice })
        : jsonResponse({ success: false, code: 400, message: "Cần báo giá mới để thu tiền đơn POS." }, 400);
    });

    const pay = () =>
      POST(
        new NextRequest(`${origin}/api/staff/pos/payments/process`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin,
            cookie: `${AUTH_ATTEMPT_COOKIE}=${attempt}; ${AUTH_COOKIE}.${attempt}=test-token`,
          },
          body: JSON.stringify(body),
        }),
        { params: Promise.resolve({ path: ["payments", "process"] }) },
      );

    const draft = await pay();
    assert.equal(draft.status, 400);
    assert.deepEqual(payments, [{ ...body, intent: "POS" }]);

    settled = true;
    const replay = await pay();
    assert.equal(replay.status, 200);
    assert.deepEqual((await replay.json()).result, invoice);
    assert.deepEqual(payments, [{ ...body, intent: "POS" }, { ...body, intent: "POS" }]);
  });
});
