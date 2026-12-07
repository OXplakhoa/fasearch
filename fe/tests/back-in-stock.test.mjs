import assert from "node:assert/strict";
import fs from "node:fs";
import test, { describe } from "node:test";
import {
  backInStockStatusLabel,
  isValidAlertEmail,
  normalizeAlertEmail,
  pickInitialVariantSelection,
} from "../src/lib/back-in-stock.ts";
import { parseAiResults } from "../src/lib/ai-search.ts";
import { hitToCard } from "../src/lib/ai-handoff.ts";
import { vi } from "../src/i18n/vi.ts";
import { en } from "../src/i18n/en.ts";
import { ja } from "../src/i18n/ja.ts";

describe("back-in-stock helpers", () => {
  test("email validation and normalization", () => {
    assert.equal(normalizeAlertEmail("  Guest@Example.COM "), "guest@example.com");
    assert.equal(isValidAlertEmail("guest@example.com"), true);
    assert.equal(isValidAlertEmail("  user+1@sub.domain.vn "), true);
    assert.equal(isValidAlertEmail(""), false);
    assert.equal(isValidAlertEmail("not-an-email"), false);
    assert.equal(isValidAlertEmail("a@b"), false);
    assert.equal(isValidAlertEmail("a".repeat(250) + "@example.com"), false);
  });

  test("pickInitialVariantSelection preselects color/size by ?sku= and ignores sentinels", () => {
    const variants = [
      { skuId: 10, productId: 1, color: "Đen", size: "M", additionalPrice: 0 },
      { skuId: 11, productId: 1, color: "Default Title", size: "L", additionalPrice: 0, colorIsSentinel: true },
      { skuId: 12, productId: 1, color: "Trắng", size: "Không xác định", additionalPrice: 0, sizeIsSentinel: true },
    ];
    assert.deepEqual(pickInitialVariantSelection(variants, "10"), { color: "Đen", size: "M" });
    assert.deepEqual(pickInitialVariantSelection(variants, 11), { color: "", size: "L" });
    assert.deepEqual(pickInitialVariantSelection(variants, "12"), { color: "Trắng", size: "" });
    assert.deepEqual(pickInitialVariantSelection(variants, "999"), { color: "", size: "" });
    assert.deepEqual(pickInitialVariantSelection(variants, "abc"), { color: "", size: "" });
    assert.deepEqual(pickInitialVariantSelection(variants, undefined), { color: "", size: "" });
  });

  test("status labels exist in vi, en, and ja dictionaries", () => {
    const statuses = ["PENDING_CONFIRM", "ACTIVE", "NOTIFIED", "CANCELLED", "EXPIRED"];
    for (const status of statuses) {
      const label = backInStockStatusLabel(status);
      assert.ok(label in vi, `missing vi key: ${label}`);
      assert.ok(label in en, `missing en key: ${label}`);
      assert.ok(label in ja, `missing ja key: ${label}`);
    }
  });
});

describe("AI search out-of-stock badge mapping", () => {
  test("preserves out-of-stock flag only when false and adds badge on card", () => {
    const hits = parseAiResults({
      result: {
        results: [
          {
            sourceId: "p1",
            score: 0.9,
            productId: 1,
            productName: "ignore",
            name: "Áo còn hàng",
            price: 199000,
            imageUrl: "/api/catalog/product-images/a.jpg",
            colors: ["Đen"],
            inStock: true,
          },
          {
            sourceId: "p2",
            score: 0.95,
            productId: 2,
            name: "Áo hết hàng",
            price: 250000,
            imageUrl: "/api/catalog/product-images/b.jpg",
            colors: [],
            inStock: false,
          },
        ],
      },
    });
    assert.equal(hits[0].inStock, undefined);
    assert.equal(hits[1].inStock, false);
    assert.equal(hitToCard(hits[0]).badges, undefined);
    assert.deepEqual(hitToCard(hits[1]).badges, [{ text: "Hết hàng", kind: "plain" }]);
  });
});

describe("PDP out-of-stock UI invariants", () => {
  test("out-of-stock size chips remain selectable and purchase area swaps to back-in-stock alert", () => {
    const source = fs.readFileSync(new URL("../src/app/san-pham/[id]/detail-view.tsx", import.meta.url), "utf8");
    assert.doesNotMatch(source, /disabled=\{out\}/);
    assert.match(source, /soldOut && selected/);
    assert.match(source, /Báo khi có hàng/);
  });
});
