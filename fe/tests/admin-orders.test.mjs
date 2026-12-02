import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { act, createElement } from "react";
import {
  cancelAdminOrder,
  getOrder,
  normalizeStatusHistory,
  recordCashCollection,
} from "../src/lib/admin-order-client.ts";
import { eligibleBulkStep, processBulk } from "../src/components/admin-b/order-print-logic.ts";
import {
  parseCustomerOrderNote,
  parseOrderNote,
  stripRecipientToken,
} from "../src/lib/order-recipient.ts";
import { orderDeliveryNote } from "../src/lib/order-delivery-note.ts";
import { envelope, jsonResponse, withFetch } from "./helpers/fetch-mock.mjs";
import { registerNextAlias } from "./helpers/next-alias.mjs";

const base = {
  orderId: 7,
  orderCode: "DH-1",
  status: "SHIPPING",
  items: [],
  subTotal: 100000,
  totalAmount: 100000,
  createdAt: "2026-11-28T10:00:00",
};

async function mountAdminComponent(t, url) {
  const { window } = new JSDOM('<div id="root"></div>', { url });
  t.after(() => window.close());
  window.HTMLDialogElement.prototype.showModal ??= function showModal() { this.open = true; };
  window.HTMLDialogElement.prototype.close ??= function close() { this.open = false; };
  for (const [key, value] of Object.entries({
    window,
    self: window,
    document: window.document,
    HTMLElement: window.HTMLElement,
    sessionStorage: window.sessionStorage,
    getComputedStyle: window.getComputedStyle.bind(window),
    IS_REACT_ACT_ENVIRONMENT: true,
  })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous);
      else Reflect.deleteProperty(globalThis, key);
    });
  }
  t.after(registerNextAlias({ components: true }));

  const [{ createRoot }, { AdminIdentityContext }] = await Promise.all([
    import("react-dom/client"),
    import("../src/components/admin-b/admin-frame.tsx"),
  ]);
  const container = window.document.getElementById("root");
  const root = createRoot(container);
  return {
    container,
    document: window.document,
    render: (isDemo, ...children) => act(async () => {
      const identity = { id: 1, role: "ADMIN", status: "ACTIVE", isDemo };
      root.render(createElement(AdminIdentityContext.Provider, { value: identity }, ...children));
    }),
    unmount: () => act(() => root.unmount()),
  };
}

describe("admin order actions", () => {
  it("reads server actions and drops unknown stop values", () =>
    withFetch(
      async () =>
        jsonResponse(
          envelope({
            ...base,
            fulfillmentStop: "BOGUS",
            fulfillmentRefundId: 9,
            adminActions: { collectCash: true, complete: 1, stop: "FAILED_DELIVERY" },
          }),
        ),
      async () => {
        const order = await getOrder("7");
        assert.equal(order.fulfillmentStop, undefined);
        assert.equal(order.fulfillmentRefundId, 9);
        assert.deepEqual(order.adminActions, {
          collectCash: true,
          complete: false,
          dispatch: false,
          reconcileCash: false,
          cancel: false,
          stop: "FAILED_DELIVERY",
        });
      },
    ));

  it("cancel sends explicit outcome and stock confirmation", () =>
    withFetch(
      async (url, init) => {
        assert.equal(url, "/api/admin/orders/7/cancel");
        assert.deepEqual(JSON.parse(init.body), {
          reason: "Khách không nhận",
          outcome: "FAILED_DELIVERY",
          stockRecovered: true,
        });
        return jsonResponse(envelope({ ...base, status: "CANCELLED", fulfillmentStop: "FAILED_DELIVERY" }));
      },
      async () => {
        const order = await cancelAdminOrder("7", {
          reason: "Khách không nhận",
          outcome: "FAILED_DELIVERY",
          stockRecovered: true,
        });
        assert.equal(order.fulfillmentStop, "FAILED_DELIVERY");
      },
    ));

  it("cash collection marks reconciliation explicitly and surfaces refusals", () =>
    withFetch(
      async (_url, init) => {
        const body = JSON.parse(init.body);
        if (body.intent === "RECONCILE") return jsonResponse(envelope({}));
        return jsonResponse(
          { success: false, message: "Phương thức thu tiền không phù hợp với đơn." },
          400,
        );
      },
      async () => {
        await recordCashCollection("7", 100000, "Phiếu thu", true);
        await assert.rejects(() => recordCashCollection("7", 100000, null), /không phù hợp/);
      },
    ));

  it("order status history keeps actor, time and note exactly, drops unknown statuses", () => {
    const events = normalizeStatusHistory([
      {
        id: 4,
        status: "CONFIRMED",
        at: "2026-11-28T09:30:00",
        actor: "an.nguyen",
        note: "Gọi khách | xác nhận ] lại: [PACKING]",
      },
      { id: 5, status: "PACKING", at: null, actor: " ", note: null },
      { id: 6, status: "WHATEVER", at: "x", actor: "y", note: "z" },
      "junk",
    ]);
    assert.equal(events.length, 2);
    assert.equal(events[0].note, "Gọi khách | xác nhận ] lại: [PACKING]");
    assert.equal(events[0].actor, "an.nguyen");
    assert.deepEqual(events[1], { id: 5, status: "PACKING", at: null, actor: null, note: null });
    assert.deepEqual(normalizeStatusHistory(undefined), []);
  });
});

describe("bulk order actions", () => {
  it("requires a uniform eligible status and paid shipping orders", () => {
    const order = (status, paymentStatus = "UNPAID") => ({ status, paymentStatus });
    assert.equal(eligibleBulkStep([]), undefined);
    assert.equal(eligibleBulkStep([order("PENDING"), order("PENDING")]).target, "CONFIRMED");
    assert.equal(eligibleBulkStep([order("PENDING"), order("PACKING")]), undefined);
    assert.equal(eligibleBulkStep([order("SHIPPING", "PAID"), order("SHIPPING")]), undefined);
    assert.equal(eligibleBulkStep([order("SHIPPING", "PAID")]).target, "COMPLETED");
    assert.equal(eligibleBulkStep([order("CANCELLED")]), undefined);
  });

  it("continues after failures and reports each reason", async () => {
    const seen = [];
    const result = await processBulk(
      [1, 2, 3],
      async (id) => {
        seen.push(id);
        if (id === 2) throw new Error("đã thay đổi");
      },
      (id, error) => `${id}: ${error.message}`,
    );
    assert.deepEqual(seen, [1, 2, 3]);
    assert.deepEqual(result, { success: 2, errors: ["2: đã thay đổi"] });
  });
});

describe("order recipient & delivery notes", () => {
  it("reads the recipient token and keeps surrounding note text", () => {
    const r = parseOrderNote("[Người nhận: Lê An - 0961225593] Giao giờ hành chính");
    assert.deepEqual(r.recipient, { name: "Lê An", phone: "0961225593" });
    assert.equal(r.text, "Giao giờ hành chính");

    const mid = parseOrderNote("Gọi trước khi giao [Người nhận: Lê An - 0961225593] để lại bảo vệ");
    assert.equal(mid.recipient?.phone, "0961225593");
    assert.equal(mid.text, "Gọi trước khi giao để lại bảo vệ");

    assert.deepEqual(parseOrderNote("Giao nhanh giúp mình"), { recipient: null, text: "Giao nhanh giúp mình" });
    assert.deepEqual(parseOrderNote(null), { recipient: null, text: "" });
  });

  it("handles hyphens inside recipient names and strips only the token", () => {
    const r = parseOrderNote("[Người nhận: Nguyễn Thị Lan - Anh - 0901234567] ");
    assert.deepEqual(r.recipient, { name: "Nguyễn Thị Lan - Anh", phone: "0901234567" });
    assert.equal(r.text, "");
    assert.equal(stripRecipientToken("a [Người nhận: X - 1] b").replace(/\s+/g, " "), "a b");
  });

  it("prepares a token note for printing without internal status messages", () => {
    const note = parseCustomerOrderNote("Gọi trước [Người nhận: Demo Cầm - 0911000001] | [PACKING]: Đang đóng gói");
    assert.deepEqual(note.recipient, { name: "Demo Cầm", phone: "0911000001" });
    assert.equal(note.text, "Gọi trước");
  });

  it("shipping keeps status-only delivery instructions without recipient or actor markers", () => {
    assert.equal(
      orderDeliveryNote("[Người nhận: Lan - 0900000000] | [PACKING]: Gọi trước khi giao"),
      "Gọi trước khi giao",
    );
    assert.equal(
      orderDeliveryNote(
        "[Người nhận: Lan - 0900000000] Giao buổi sáng | [PACKING]: Gói cẩn thận | [SHIPPING]: Gọi trước | [HỦY ĐƠN - NHÂN VIÊN private_login]: Không nhận",
      ),
      "Giao buổi sáng · Gói cẩn thận · Gọi trước",
    );
    assert.equal(orderDeliveryNote(null), "");
  });

  it("the shipping sheet prints the empty note placeholder for a cancellation-only note", async (t) => {
    const page = await mountAdminComponent(t, "https://admin.example.test/quan-tri/don-hang/in?type=shipping&ids=7");
    Object.defineProperty(page.document, "fonts", { value: { ready: Promise.resolve() } });
    const { OrderPrintPage } = await import("../src/components/admin-b/order-print-page.tsx");
    const actor = "private_staff_fixture";
    const order = { ...base, status: "CANCELLED", note: `[HỦY ĐƠN - NHÂN VIÊN ${actor}]: Không nhận` };
    assert.equal(orderDeliveryNote(order.note), "");

    try {
      await withFetch(async (url) => {
        assert.equal(url, "/api/admin/orders/7");
        return jsonResponse(envelope(order));
      }, async () => {
        await page.render(false, createElement(OrderPrintPage));
        const sheet = page.document.querySelector("#p1-print-root .p1-sheet");
        assert.ok(sheet, "expected the shipping sheet in the print portal");
        assert.equal(sheet.querySelector("h1")?.textContent, "PHIẾU GIAO HÀNG");
        assert.equal(sheet.querySelector(".p1-recipient p")?.textContent, "Ghi chú: Không có");
        assert.equal(sheet.textContent.includes(actor), false);
      });
    } finally {
      await page.unmount();
    }
  });

  for (const isDemo of [true, false]) {
    it(`standalone loyalty controls under a resolved ${isDemo ? "demo" : "operational"} identity`, async (t) => {
      const page = await mountAdminComponent(t, "https://admin.example.test/quan-tri");
      const [{ PointsRecalcButton }, { PointsHistory }] = await Promise.all([
        import("../src/components/admin-b/points-recalc-button.tsx"),
        import("../src/components/admin-b/points-history.tsx"),
      ]);
      const recalcUrl = "/api/admin/loyalty/orders/7/recalc";
      const historyUrl = "/api/admin/loyalty/customers/5/history?page=0&size=10";
      const requests = [];
      const history = {
        content: [{ entryId: 1, type: "EARN", delta: 2, balanceAfter: 12, occurredAt: base.createdAt, note: "Loyalty test entry" }],
        totalPages: 1,
      };

      try {
        await withFetch(async (url, init) => {
          requests.push([init?.method ?? "GET", String(url)]);
          if (url === recalcUrl) return jsonResponse(envelope({ eligible: true, points: 2 }));
          if (url === historyUrl) return jsonResponse(envelope(history));
          throw new Error(`Unexpected request: ${url}`);
        }, async () => {
          await page.render(isDemo,
            createElement("div", { id: "recalc" }, createElement(PointsRecalcButton, { orderId: 7 })),
            createElement("div", { id: "history" }, createElement(PointsHistory, { customerId: 5, refreshKey: 0 })),
          );
          const recalc = page.container.querySelector("#recalc");
          const ledger = page.container.querySelector("#history");
          if (isDemo) {
            assert.deepEqual(requests, []);
            assert.equal(recalc.innerHTML, "");
            assert.equal(ledger.innerHTML, "");
          } else {
            assert.deepEqual(requests.toSorted(), [["GET", recalcUrl], ["GET", historyUrl]].sort());
            assert.equal(recalc.querySelector("button")?.textContent, "Tính lại điểm");
            assert.equal(ledger.querySelector("caption")?.textContent, "Lịch sử điểm của khách hàng");
            assert.match(ledger.querySelector("tbody")?.textContent ?? "", /Loyalty test entry/);
          }
        });
      } finally {
        await page.unmount();
      }
    });
  }

  it("order detail item discount cell includes line tierDiscountAmount", async (t) => {
    const page = await mountAdminComponent(t, "https://admin.example.test/quan-tri/don-hang/7");
    const { OrderDetailClient } = await import("../src/components/admin-b/order-detail.tsx");
    const order = {
      ...base,
      status: "COMPLETED",
      subTotal: 420000,
      discountAmount: 0,
      tierName: "Bạc",
      tierDiscountPercent: 5,
      tierDiscount: 21000,
      tierShippingDiscount: 0,
      shippingFee: 0,
      totalAmount: 399000,
      vatAmount: 36273,
      items: [
        {
          skuId: 12,
          productId: 4,
          productName: "Áo khoác linen",
          color: "Be",
          size: "M",
          imageUrl: null,
          quantity: 1,
          unitPrice: 420000,
          totalPrice: 420000,
          discountAmount: 0,
          tierDiscountAmount: 21000,
          pointsDiscountAmount: 0,
        },
      ],
    };
    try {
      await withFetch(async (url) => {
        if (url === "/api/admin/orders/7") return jsonResponse(envelope(order));
        if (url === "/api/admin/loyalty/orders/7/recalc") return jsonResponse(envelope({ eligible: false }));
        throw new Error(`Unexpected request: ${url}`);
      }, async () => {
        await page.render(false, createElement(OrderDetailClient, { id: "7" }));
        const cell = page.container.querySelector('tbody td[data-label="Giảm"]');
        assert.ok(cell, "expected discount cell in order items table");
        assert.match(cell.textContent ?? "", /−21\.000\s*(?:VND|đ)/);
        assert.match(cell.textContent ?? "", /Hạng thành viên:\s*−21\.000đ/);
      });
    } finally {
      await page.unmount();
    }
  });
});
