import assert from "node:assert/strict";
import test, { describe } from "node:test";
import {
  guestLineKey,
  isCartItemOutOfStock,
  prunePurchasedSkus,
  reconcileSelection,
  toggleSelectAll,
  toggleSelectionItem,
} from "../src/components/customer-commerce/cart-selection.ts";
import { formatCommerceUpstreamError, normalizeCart } from "../src/lib/customer-commerce.ts";
import { parseDemoQuoteItems, parseSelectedSkuIds } from "../src/lib/server/customer-commerce-validation.ts";
import { customerCartMode, demoCheckoutCart, LOCAL_CART_KEYS } from "../src/lib/customer-cart-mode.ts";
import { applyCartLine, createCartWrites } from "../src/app/gio-hang/cart-writes.ts";
import { restoreCartLines } from "../src/app/gio-hang/cart-undo.ts";

describe("cart selection & hidden/OOS normalization", () => {
  test("reconcileSelection defaults all selectable items on first visit and persists choices", () => {
    const first = reconcileSelection([101, 102, 103], [101, 102], null);
    assert.deepEqual(first, { selected: [101, 102], known: [101, 102, 103] });

    const unchecked = toggleSelectionItem(first, 101, [101, 102]);
    assert.deepEqual(unchecked.selected, [102]);

    const reloaded = reconcileSelection([101, 102, 103, 104], [101, 102, 104], unchecked);
    assert.deepEqual(reloaded, { selected: [102, 104], known: [101, 102, 103, 104] });

    const afterRemove = reconcileSelection([101, 103, 104], [101, 104], reloaded);
    assert.deepEqual(afterRemove, { selected: [104], known: [101, 103, 104] });
  });

  test("toggleSelectAll toggles between all selectable items and zero, ignoring OOS items", () => {
    const initial = { selected: [101], known: [101, 102, 103] };
    const all = toggleSelectAll(initial, [101, 102]);
    assert.deepEqual(all.selected, [101, 102]);

    const none = toggleSelectAll(all, [101, 102]);
    assert.deepEqual(none.selected, []);
    assert.deepEqual(toggleSelectionItem(none, 103, [101, 102]).selected, []);
    assert.deepEqual(reconcileSelection([101, 102, 103], [101, 102], none).selected, []);
  });

  test("prunePurchasedSkus removes only bought SKUs and keeps unselected items", () => {
    const snap = { selected: [101], known: [101, 102] };
    assert.deepEqual(prunePurchasedSkus(snap, [101]), { selected: [], known: [102] });
    assert.equal(prunePurchasedSkus(null, [101]), null);
  });

  test("guestLineKey and isCartItemOutOfStock handle SKU and legacy guest shapes", () => {
    assert.equal(guestLineKey({ id: 5, skuId: 42, meta: "M" }), "sku:42");
    assert.equal(guestLineKey({ id: 5, meta: "Black · M" }), "item:5:Black · M");
    assert.equal(isCartItemOutOfStock({ availableStock: 0 }), true);
    assert.equal(isCartItemOutOfStock({ availableStock: 3 }), false);
    assert.equal(isCartItemOutOfStock({ availableStock: null }), false);
    assert.equal(isCartItemOutOfStock({}), false);
  });

  test("normalizeCart preserves availableStock and stays backward compatible when omitted", () => {
    const cart = normalizeCart({
      cartId: 1,
      totalItems: 2,
      subTotal: 300000,
      items: [
        { skuId: 11, productName: "Tee", color: "Đen", size: "M", barcode: null, imageUrl: null, unitPrice: 150000, originalUnitPrice: null, quantity: 1, totalPrice: 150000, availableStock: 5 },
        { skuId: 12, productName: "Cap", color: null, size: null, barcode: null, imageUrl: null, unitPrice: 150000, originalUnitPrice: null, quantity: 1, totalPrice: 150000 },
      ],
    });
    assert.equal(cart.items[0].availableStock, 5);
    assert.equal(cart.items[1].availableStock, null);
  });

  test("a hidden SKU survives normalization, stays in badge count, and leaves checkout selection", () => {
    const cart = normalizeCart({
      cartId: 1, totalItems: 3, subTotal: 150000,
      items: [
        { skuId: 11, productName: "Tee", quantity: 1, unitPrice: 150000, totalPrice: 150000 },
        { skuId: 12, productName: "Cap", imageUrl: "/cap.jpg", quantity: 2, unitPrice: 0, totalPrice: 0, available: false, unavailableReason: "HIDDEN" },
      ],
    });
    const [active, hidden] = cart.items;
    assert.equal(cart.totalItems, 3);
    assert.equal(hidden.productName, "Cap");
    assert.equal(hidden.imageUrl, "/cap.jpg");
    assert.equal(hidden.unavailableReason, "HIDDEN");
    assert.equal(isCartItemOutOfStock(hidden), true);
    const selectable = cart.items.filter((item) => !isCartItemOutOfStock(item)).map((item) => item.skuId);
    assert.deepEqual(reconcileSelection([11, 12], selectable, { selected: [11, 12], known: [11, 12] }).selected, [active.skuId]);

    const { status, body } = formatCommerceUpstreamError(409, { code: 4110, errorCode: "CART_SKU_UNAVAILABLE" }, true);
    assert.equal(status, 409);
    assert.equal(body.code, 4110);
    assert.equal(body.message, "Sản phẩm không còn bán.");
  });

  test("parseSelectedSkuIds validates and deduplicates selectedSkuIds", () => {
    assert.deepEqual(parseSelectedSkuIds(undefined), { ok: true, selectedSkuIds: undefined });
    assert.deepEqual(parseSelectedSkuIds([10, 20, 10]), { ok: true, selectedSkuIds: [10, 20] });
    for (const bad of [[], [0], [-5], [1.5], "10"]) {
      assert.equal(parseSelectedSkuIds(bad).ok, false);
    }
  });
});

describe("customer & demo cart mode", () => {
  test("only demo customer identities use demo storage and skip account cart handling", () => {
    assert.equal(customerCartMode(null), "guest");
    assert.equal(customerCartMode({ role: "CUSTOMER" }), "account");
    assert.equal(customerCartMode({ role: "CUSTOMER", isDemo: false }), "account");
    assert.equal(customerCartMode({ role: "CUSTOMER", isDemo: true }), "demo");
    assert.equal(customerCartMode({ role: "STAFF", isDemo: true }), "account");
    assert.notEqual(LOCAL_CART_KEYS.demo, LOCAL_CART_KEYS.guest);
  });

  test("demo checkout takes valid SKU quantities from the local cart", () => {
    const cart = demoCheckoutCart([
      { skuId: 7, qty: 2, name: "Áo khoác", price: 10 },
      { skuId: 8, qty: 3, name: "Áo sơ mi", price: 11 },
      { skuId: 9, qty: 9999, name: "Quần dài", price: 12 },
      { qty: 2, name: "Áo", price: 10 },
    ]);
    assert.deepEqual(cart.items.map(({ skuId, quantity }) => ({ skuId, quantity })), [{ skuId: 7, quantity: 2 }, { skuId: 8, quantity: 3 }]);
    assert.equal(cart.totalItems, 5);
  });

  test("quote validation accepts bounded SKU quantities and forwards only the two quote fields", () => {
    assert.deepEqual(parseDemoQuoteItems({}), { ok: true });
    assert.deepEqual(parseDemoQuoteItems({ demoItems: [{ skuId: 7, quantity: 999, price: 1 }] }), {
      ok: true,
      demoItems: [{ skuId: 7, quantity: 999 }],
    });
    for (const body of [
      { demoItems: [] }, { demoItems: null }, { demoItems: [{ skuId: 7, quantity: 1 }], selectedSkuIds: [7] },
      { demoItems: [{ skuId: -7, quantity: 1 }] }, { demoItems: [{ skuId: 7, quantity: 0 }] },
      { demoItems: [{ skuId: 7, quantity: 1000 }] }, { demoItems: [{ skuId: 7, quantity: 1.5 }] },
      { demoItems: [{ skuId: 7, quantity: "2" }] }, { demoItems: [{ skuId: 7, quantity: 1 }, { skuId: 7, quantity: 2 }] },
      { demoItems: Array.from({ length: 201 }, (_, index) => ({ skuId: index + 1, quantity: 1 })) },
    ]) assert.equal(parseDemoQuoteItems(body).ok, false);
  });
});

describe("cart write queue & undo", () => {
  function deferred() {
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
    return { promise, resolve, reject };
  }
  const flush = () => new Promise((r) => setTimeout(r, 0));
  const line = (skuId, quantity, price = 100000) => ({ skuId, quantity, productName: `Product ${skuId}`, color: "Blue", size: "M", unitPrice: price, totalPrice: price * quantity });
  const cartOf = (...items) => ({
    cartId: 1,
    items,
    totalItems: items.reduce((s, i) => s + i.quantity, 0),
    subTotal: items.reduce((s, i) => s + (i.totalPrice ?? i.quantity * 100000), 0),
  });

  function setupHarness(initial = [line(101, 1), line(102, 1)]) {
    let cart = cartOf(...initial);
    const writes = [];
    const reads = [];
    const failures = [];
    const removedSkus = [];
    const reconStates = [];
    let pending = new Map();

    const controller = createCartWrites({
      write: (skuId, quantity) => {
        const d = deferred();
        writes.push({ skuId, quantity, ...d });
        return d.promise;
      },
      apply: (snapshot, skuId) => {
        cart = skuId === undefined ? snapshot : applyCartLine(cart, snapshot, skuId);
      },
      fail: (skuId, error) => {
        failures.push({ skuId, message: error instanceof Error ? error.message : String(error) });
        return Number(error?.status) === 409;
      },
      removed: (skuId) => removedSkus.push(skuId),
      pending: (map) => { pending = map; },
      reconciliation: (state) => reconStates.push(state),
      read: () => {
        const d = deferred();
        reads.push(d);
        return d.promise;
      },
    });
    const qty = (skuId) => cart.items.find((i) => i.skuId === skuId)?.quantity ?? null;
    return { controller, writes, reads, failures, removedSkus, reconStates, get cart() { return cart; }, get pending() { return pending; }, qty };
  }

  test("serializes one SKU and skips intermediate desired quantities", async () => {
    const h = setupHarness([line(101, 1)]);
    h.controller.request(101, 2, 1);
    h.controller.request(101, 3, 1);
    h.controller.request(101, 5, 1);
    assert.equal(h.controller.desired(101), 5);
    assert.equal(h.writes.length, 1);
    assert.equal(h.writes[0].quantity, 2);

    h.writes[0].resolve(cartOf(line(101, 2)));
    await flush();
    assert.equal(h.writes.length, 2);
    assert.equal(h.writes[1].quantity, 5);

    h.writes[1].resolve(cartOf(line(101, 5)));
    await h.controller.whenIdle();
    assert.equal(h.qty(101), 5);
    assert.equal(h.controller.hasPending(), false);
  });

  test("independent SKUs can finish out of order without reverting confirmed changes, then reconcile", async () => {
    const h = setupHarness([line(101, 1), line(102, 1)]);
    h.controller.request(101, 4, 1);
    h.controller.request(102, 7, 1);
    assert.equal(h.writes.length, 2);

    h.writes[1].resolve(cartOf(line(101, 1), line(102, 7)));
    await flush();
    assert.equal(h.qty(102), 7);

    h.writes[0].resolve(cartOf(line(101, 4), line(102, 1)));
    await flush();
    assert.equal(h.qty(101), 4);
    assert.equal(h.qty(102), 7);
    assert.equal(h.reads.length, 1);
    h.reads[0].resolve(cartOf(line(101, 4), line(102, 7)));
    await flush();
    assert.equal(h.reconStates.at(-1), "idle");
  });

  test("a latest failure rolls back only its SKU; a failed superseded request sends latest value", async () => {
    const h = setupHarness([line(101, 1), line(102, 1)]);
    h.controller.request(101, 9, 1);
    h.controller.request(102, 3, 1);
    h.writes[0].reject(new Error("Chỉ còn 2 sản phẩm"));
    await flush();
    assert.equal(h.failures.length, 1);
    assert.equal(h.qty(101), 1);
    h.writes[1].resolve(cartOf(line(101, 1), line(102, 3)));
    await h.controller.whenIdle();
    assert.equal(h.qty(102), 3);

    const h2 = setupHarness([line(101, 1)]);
    h2.controller.request(101, 2, 1);
    h2.controller.request(101, 4, 1);
    h2.writes[0].reject(new Error("temporary"));
    await flush();
    assert.equal(h2.failures.length, 0);
    assert.equal(h2.writes.length, 2);
    assert.equal(h2.writes[1].quantity, 4);
    h2.writes[1].resolve(cartOf(line(101, 4)));
    await h2.controller.whenIdle();
    assert.equal(h2.qty(101), 4);
  });

  test("an older reconciliation read cannot overwrite a newer edit, and removal cannot be resurrected", async () => {
    const h = setupHarness([line(101, 1), line(102, 1)]);
    h.controller.request(101, 2, 1);
    h.controller.request(102, 2, 1);
    h.writes[0].resolve(cartOf(line(101, 2), line(102, 1)));
    h.writes[1].resolve(cartOf(line(101, 2), line(102, 2)));
    await flush();
    assert.equal(h.reads.length, 1);

    h.controller.request(101, 6, 2);
    h.reads[0].resolve(cartOf(line(101, 2), line(102, 2)));
    await flush();
    h.writes[2].resolve(cartOf(line(101, 6), line(102, 2)));
    await h.controller.whenIdle();
    assert.equal(h.qty(101), 6);

    const h2 = setupHarness([line(101, 2), line(102, 1)]);
    h2.controller.request(101, null, 2);
    h2.controller.request(101, 5, 2);
    assert.equal(h2.controller.desired(101), null);
    h2.writes[0].resolve(cartOf(line(102, 1)));
    await h2.controller.whenIdle();
    assert.deepEqual(h2.removedSkus, [101]);
    assert.equal(h2.qty(101), null);
  });

  test("a conflict refresh updates only the affected line and reconciliation retries after failure", async () => {
    const h = setupHarness([line(101, 1), line(102, 2)]);
    h.controller.request(101, 8, 1);
    h.writes[0].reject(Object.assign(new Error("Số lượng vượt tồn"), { status: 409 }));
    await flush();
    assert.equal(h.reads.length, 1);

    h.reads[0].reject(new Error("Mất kết nối"));
    await flush();
    assert.equal(h.reconStates.at(-1), "failed");

    h.controller.retryReconciliation();
    assert.equal(h.reads.length, 2);
    h.reads[1].resolve(cartOf(line(101, 2), line(102, 99)));
    await flush();
    assert.equal(h.qty(101), 2);
    assert.equal(h.qty(102), 2);
    assert.equal(h.reconStates.at(-1), "idle");

    h.controller.request(101, 7, 2);
    h.writes[1].reject(Object.assign(new Error("Số lượng vượt tồn"), { status: 409 }));
    await flush();
    h.reads[2].reject(new Error("Mất kết nối"));
    await flush();
    assert.equal(h.reconStates.at(-1), "failed");
    h.controller.invalidateSnapshot();
    assert.equal(h.reconStates.at(-1), "idle");
  });

  test("whenIdle waits for the entire write batch even when a write coalesces", async () => {
    const h = setupHarness([line(101, 1)]);
    h.controller.request(101, 2, 1);
    h.controller.request(101, 5, 1);
    let done = false;
    const wait = h.controller.whenIdle().then(() => { done = true; });
    h.writes[0].resolve(cartOf(line(101, 2)));
    await flush();
    assert.equal(done, false);
    h.writes[1].resolve(cartOf(line(101, 5)));
    await wait;
    assert.equal(done, true);
  });

  test("cart undo continues after failure and reconciles ambiguous writes", async () => {
    let cart = cartOf(line(101, 1));
    let unavailable = true;
    const calls = [];
    const readCart = async () => cart;
    const addItem = async (sku, quantity) => {
      calls.push([sku, quantity]);
      if (sku === 102 && unavailable) throw new Error("Out of stock");
      const current = cart.items.find((item) => item.skuId === sku)?.quantity ?? 0;
      cart = cartOf(...cart.items.filter((item) => item.skuId !== sku), line(sku, current + quantity));
      return cart;
    };
    const first = await restoreCartLines({ lines: [line(101, 2), line(102, 4), line(103, 2)], readCart, addItem });
    assert.deepEqual(first.cart.items.map((i) => [i.skuId, i.quantity]), [[101, 3], [103, 2]]);
    assert.deepEqual(first.remaining, [{ ...line(102, 4), targetQuantity: 4 }]);
    unavailable = false;
    const retry = await restoreCartLines({ lines: first.remaining, readCart, addItem });
    assert.deepEqual(retry.remaining, []);
    assert.deepEqual(calls, [[101, 2], [102, 4], [103, 2], [102, 4]]);

    for (const failReadBack of [false, true]) {
      let c2 = cartOf();
      let reads = 0;
      let writes = 0;
      const r2 = async () => { if (++reads === 2 && failReadBack) throw new Error("Read failed"); return c2; };
      const a2 = async (sku, quantity) => { writes += 1; c2 = cartOf(line(sku, quantity)); throw new Error("Response lost"); };
      const res1 = await restoreCartLines({ lines: [line(101, 2)], readCart: r2, addItem: a2 });
      assert.equal(res1.remaining.length, failReadBack ? 1 : 0);
      const res2 = await restoreCartLines({ lines: res1.remaining, readCart: r2, addItem: a2 });
      assert.deepEqual(res2.remaining, []);
      assert.deepEqual(res2.cart.items, [line(101, 2)]);
      assert.equal(writes, 1);
    }
  });
});
