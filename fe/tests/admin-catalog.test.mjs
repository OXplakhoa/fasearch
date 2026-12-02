import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { loadLabelItem } from "../src/lib/admin-label-client.ts";
import {
  deleteDraft,
  draftVariantsOf,
  rawDraftImageUrl,
  resolveDraftImageUrl,
} from "../src/lib/admin-catalog-client.ts";
import { buildSkuCombinations, createSkuBatch } from "../src/lib/sku-combinations.ts";
import { envelope, jsonResponse, withFetch } from "./helpers/fetch-mock.mjs";

describe("admin label snapshots", () => {
  it("fetches fresh price per snapshot, blocks failed rows, and retries with updated price", () => {
    let price = 100;
    const failing = new Set([2]);
    return withFetch(
      async (url) => {
        const text = String(url);
        const sku = Number(/variants\/(\d+)\/barcode/.exec(text)?.[1] ?? 0);
        if (text.includes("barcode")) {
          if (failing.has(sku)) {
            return jsonResponse({ success: false, message: "SKU chưa có Barcode." }, 404);
          }
          return jsonResponse(
            envelope({ skuId: sku, productId: 9, productName: "Item", color: null, size: null, barcode: `B${sku}` }),
          );
        }
        return jsonResponse(
          envelope({
            price: price++,
            variants: [
              { skuId: 1, additionalPrice: 5 },
              { skuId: 2, additionalPrice: 0 },
            ],
          }),
        );
      },
      async () => {
        const first = await Promise.allSettled([loadLabelItem(1), loadLabelItem(2)]);
        assert.equal(first[0].status, "fulfilled");
        assert.equal(first[0].value.price, 105);
        assert.equal(first[1].status, "rejected");
        assert.match(String(first[1].reason.message), /Barcode/);

        const refreshed = await loadLabelItem(1);
        assert.ok(refreshed.price > first[0].value.price);

        failing.clear();
        const retried = await loadLabelItem(2);
        assert.equal(retried.barcode, "B2");
        assert.equal(retried.price, 102);
      },
    );
  });
});

describe("draft catalog helpers", () => {
  it("discard accepts a successful empty backend result and rejects failure", () =>
    withFetch(
      async () => jsonResponse({ success: true, message: "deleted" }),
      async () => {
        await deleteDraft(3);
        globalThis.fetch = async () => jsonResponse({ success: false, message: "conflict" }, 409);
        await assert.rejects(deleteDraft(3), /conflict/);
      },
    ));

  it("draft variants keep barcode, surcharge and stock; stored image path never becomes the BFF path", () => {
    const variants = draftVariantsOf({
      draftId: 1,
      productId: 5,
      version: 2,
      status: "DRAFT",
      variants: [
        { color: "Đen", size: "M", barcode: "ABC123", additionalPrice: 5000, stock: 7 },
        { color: " ", size: null, barcode: null, additionalPrice: "x", stock: 1.5 },
      ],
    });
    assert.deepEqual(variants[0], { color: "Đen", size: "M", barcode: "ABC123", additionalPrice: 5000, stock: 7 });
    assert.deepEqual(variants[1], { color: null, size: null, barcode: null, additionalPrice: 0, stock: null });
    const raw = "/api/v1/admin/products/drafts/12/images/a.png";
    assert.equal(rawDraftImageUrl(resolveDraftImageUrl(raw)), raw);
    assert.equal(rawDraftImageUrl("https://cdn.example/x.png"), "https://cdn.example/x.png");
  });
});

describe("SKU combinations & batch creation", () => {
  it("builds the full cross product with normalization", () => {
    const { combinations, skippedDuplicate } = buildSkuCombinations(["Đen", " Trắng "], ["M", "L"], []);
    assert.equal(skippedDuplicate, 0);
    assert.deepEqual(combinations, [
      { color: "Đen", size: "M" },
      { color: "Đen", size: "L" },
      { color: "Trắng", size: "M" },
      { color: "Trắng", size: "L" },
    ]);
  });

  it("skips existing combinations case-insensitively and dedupes within the request", () => {
    const existing = buildSkuCombinations(["đen", "Đỏ"], ["m"], [{ color: "Đen", size: "M" }]);
    assert.equal(existing.skippedDuplicate, 1);
    assert.deepEqual(existing.combinations, [{ color: "Đỏ", size: "m" }]);

    const intra = buildSkuCombinations(["Đen", "đen", ""], ["", null], []);
    assert.equal(intra.skippedDuplicate, 1);
    assert.deepEqual(intra.combinations, [{ color: "Đen", size: null }]);
  });

  it("does not invent stock or barcodes", () => {
    const { combinations } = buildSkuCombinations(["Xanh"], ["41"], []);
    for (const row of combinations) {
      assert.equal("stock" in row, false);
      assert.equal("barcode" in row, false);
    }
  });

  it("SKU batch stops at the first failure and reports the lost-response row as uncertain", async () => {
    const rows = ["A", "B", "C", "D"].map((color) => ({ color, size: "M" }));
    const sent = [];
    const outcome = await createSkuBatch(rows, async (row) => {
      sent.push(row.color);
      if (row.color === "C") throw new Error("lost");
    });
    assert.deepEqual(sent, ["A", "B", "C"]);
    assert.deepEqual(outcome.completed.map((r) => r.color), ["A", "B"]);
    assert.equal(outcome.uncertain?.color, "C");
    assert.deepEqual(outcome.unsent.map((r) => r.color), ["D"]);
    assert.match(String(outcome.failure.message), /lost/);

    const ok = await createSkuBatch(rows, async () => undefined);
    assert.equal(ok.completed.length, 4);
    assert.equal(ok.uncertain, null);
    assert.deepEqual(ok.unsent, []);
  });
});
