import assert from "node:assert/strict";
import test, { describe, beforeEach } from "node:test";
import {
  BUY_NOW_KEY,
  BUY_NOW_TTL_MS,
  LEGACY_BUY_NOW_KEY,
  addLocalLineCapped,
  buyNowCheckoutHref,
  buyNowQtyMismatch,
  carryBuyNowLine,
  clearBuyNowIntent,
  parseBuyNowIntent,
  parseBuyNowParam,
  readBuyNowIntent,
  resolveBuyNowScope,
  writeBuyNowIntent,
} from "../src/components/customer-commerce/buy-now.ts";
import { safeCustomerAuthReturn, customerAuthHref } from "../src/lib/customer-auth-return.ts";
import {
  SIGNED_IN_SELECTION_KEY,
  prunePurchasedSkus,
  reconcileSelection,
} from "../src/components/customer-commerce/cart-selection.ts";

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    clear: () => map.clear(),
    get size() { return map.size; },
  };
}

beforeEach(() => {
  globalThis.window = { sessionStorage: memoryStorage(), localStorage: memoryStorage() };
});

describe("P1-2: Buy now is a scoped override, never a selection rewrite", () => {
  test("checkout URL carries the SKU; normal checkout links carry none", () => {
    assert.equal(buyNowCheckoutHref(42), "/thanh-toan?mua-ngay=42");
    assert.equal(parseBuyNowParam("42"), 42);
    for (const bad of [null, "", "0", "-1", "1.5", "abc", "042", "99999999999999999999"]) assert.equal(parseBuyNowParam(bad), null, String(bad));
  });

  test("intent read/write leaves the persisted cart selection untouched", () => {
    const sel = JSON.stringify({ selected: [1, 2], known: [1, 2] });
    window.localStorage.setItem(SIGNED_IN_SELECTION_KEY, sel);
    writeBuyNowIntent({ skuId: 3, productId: 9, qty: 1 }, 1000);
    assert.deepEqual(readBuyNowIntent(1000), { skuId: 3, productId: 9, qty: 1, at: 1000 });
    writeBuyNowIntent({ skuId: 4, productId: 9, qty: 2 }, 2000); // repeated Buy now
    clearBuyNowIntent(); // abandon
    assert.equal(window.localStorage.getItem(SIGNED_IN_SELECTION_KEY), sel);
    assert.equal(readBuyNowIntent(), null);
  });

  test("intent lives in sessionStorage (tab-scoped), legacy localStorage marker is removed", () => {
    window.localStorage.setItem(LEGACY_BUY_NOW_KEY, JSON.stringify({ skuId: 3, at: Date.now(), prev: null }));
    writeBuyNowIntent({ skuId: 3, productId: 9, qty: 1 });
    assert.equal(window.localStorage.getItem(LEGACY_BUY_NOW_KEY), null);
    assert.equal(window.localStorage.getItem(BUY_NOW_KEY), null);
    assert.ok(window.sessionStorage.getItem(BUY_NOW_KEY));
  });

  test("stale, future-dated or malformed intents are ignored and removed", () => {
    const at = 1_000_000;
    assert.ok(parseBuyNowIntent(JSON.stringify({ skuId: 1, productId: 2, qty: 1, at }), at + BUY_NOW_TTL_MS));
    assert.equal(parseBuyNowIntent(JSON.stringify({ skuId: 1, productId: 2, qty: 1, at }), at + BUY_NOW_TTL_MS + 1), null);
    assert.equal(parseBuyNowIntent(JSON.stringify({ skuId: 1, productId: 2, qty: 1, at }), at - 1), null);
    for (const raw of ["{", "null", "[]", JSON.stringify({ skuId: 0, productId: 2, qty: 1, at }), JSON.stringify({ skuId: 1, productId: -2, qty: 1, at }), JSON.stringify({ skuId: 1, productId: 2, qty: 0, at }), JSON.stringify({ skuId: 1, productId: 2, qty: 1, at: "x" })]) {
      assert.equal(parseBuyNowIntent(raw, at), null, raw);
    }
    window.sessionStorage.setItem(BUY_NOW_KEY, "{broken");
    assert.equal(readBuyNowIntent(), null);
    assert.equal(window.sessionStorage.getItem(BUY_NOW_KEY), null);
  });

  test("storage that throws never breaks Buy now", () => {
    globalThis.window = { get sessionStorage() { throw new Error("blocked"); }, localStorage: memoryStorage() };
    assert.doesNotThrow(() => writeBuyNowIntent({ skuId: 1, productId: 1, qty: 1 }));
    assert.equal(readBuyNowIntent(), null);
    assert.doesNotThrow(() => clearBuyNowIntent());
  });

  test("after the order only the bought SKU leaves the saved selection", () => {
    const saved = { selected: [1, 2], known: [1, 2] };
    // Buy now on SKU 3 (added to cart, auto-known as new line) then ordered.
    const afterAdd = reconcileSelection([1, 2, 3], [1, 2, 3], saved);
    assert.deepEqual(prunePurchasedSkus(afterAdd, [3]).selected.sort(), [1, 2]);
  });

  test("sign-in return keeps ?mua-ngay=", () => {
    assert.equal(safeCustomerAuthReturn("/thanh-toan?mua-ngay=42"), "/thanh-toan?mua-ngay=42");
    assert.equal(customerAuthHref(buyNowCheckoutHref(42)), "/dang-nhap?next=%2Fthanh-toan%3Fmua-ngay%3D42");
  });
});

describe("P1-3: scoped checkout fails closed", () => {
  const intent = { skuId: 3, productId: 77, qty: 1, at: 0 };
  test("no param → normal checkout", () => {
    assert.deepEqual(resolveBuyNowScope(null, [1, 2, 3], intent), { kind: "none" });
  });
  test("param SKU in cart → only that line", () => {
    assert.deepEqual(resolveBuyNowScope(3, [1, 2, 3], intent), { kind: "line", skuId: 3 });
  });
  test("param SKU missing / out of stock → nothing selected, back link to the product", () => {
    assert.deepEqual(resolveBuyNowScope(3, [1, 2], intent), { kind: "missing", skuId: 3, productId: 77 });
    assert.deepEqual(resolveBuyNowScope(3, [], null), { kind: "missing", skuId: 3, productId: null });
  });
  test("mismatched intent never supplies the back link", () => {
    assert.deepEqual(resolveBuyNowScope(5, [1, 2], intent), { kind: "missing", skuId: 5, productId: null });
  });
});

describe("P1-1: local Buy now respects the stock cap", () => {
  const make = (skuId) => (qty) => ({ skuId, qty });
  test("cart already holds all stock → nothing added", () => {
    assert.equal(addLocalLineCapped([{ skuId: 1, qty: 2 }], 1, 1, 2, make(1)), null);
  });
  test("adds are clamped to available stock", () => {
    assert.deepEqual(addLocalLineCapped([{ skuId: 1, qty: 1 }], 1, 5, 3, make(1)), [{ skuId: 1, qty: 3 }]);
    assert.deepEqual(addLocalLineCapped([], 1, 5, 2, make(1)), [{ skuId: 1, qty: 2 }]);
  });
  test("unknown stock is capped at the line max; zero stock adds nothing", () => {
    assert.deepEqual(addLocalLineCapped([{ skuId: 1, qty: 998 }], 1, 5, null, make(1)), [{ skuId: 1, qty: 999 }]);
    assert.equal(addLocalLineCapped([], 1, 1, 0, make(1)), null);
  });
  test("other lines are untouched", () => {
    const other = { skuId: 9, qty: 4 };
    const next = addLocalLineCapped([other, { skuId: 1, qty: 1 }], 1, 1, 5, make(1));
    assert.equal(next[0], other);
  });
});

describe("P2-2: guest → demo sign-in carries only the Buy now line", () => {
  test("demo cart lacking the SKU gets just that guest line", () => {
    const guest = [{ skuId: 1, qty: 1 }, { skuId: 3, qty: 2 }];
    assert.deepEqual(carryBuyNowLine(guest, [{ skuId: 8, qty: 1 }], 3), [{ skuId: 8, qty: 1 }, { skuId: 3, qty: 2 }]);
  });
  test("no-op when demo already has it or guest never had it", () => {
    assert.equal(carryBuyNowLine([{ skuId: 3, qty: 1 }], [{ skuId: 3, qty: 1 }], 3), null);
    assert.equal(carryBuyNowLine([], [], 3), null);
  });
});

describe("buyNowQtyMismatch (REVIEW-MUANGAYFIX P2-1)", () => {
  const intent = { skuId: 3, productId: 7, qty: 1, at: Date.now() };
  test("cart line already held units → both numbers", () => {
    assert.deepEqual(buyNowQtyMismatch({ kind: "line", skuId: 3 }, intent, 3), { picked: 1, inOrder: 3 });
  });
  test("same quantity → no notice", () => {
    assert.equal(buyNowQtyMismatch({ kind: "line", skuId: 3 }, { ...intent, qty: 3 }, 3), null);
  });
  test("no intent, other SKU, not a line, or unknown qty → no notice", () => {
    assert.equal(buyNowQtyMismatch({ kind: "line", skuId: 3 }, null, 3), null);
    assert.equal(buyNowQtyMismatch({ kind: "line", skuId: 3 }, { ...intent, skuId: 4 }, 3), null);
    assert.equal(buyNowQtyMismatch({ kind: "none" }, intent, 3), null);
    assert.equal(buyNowQtyMismatch({ kind: "missing", skuId: 3, productId: 7 }, intent, 3), null);
    assert.equal(buyNowQtyMismatch({ kind: "line", skuId: 3 }, intent, undefined), null);
  });
});
