import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { groupByMatch, parseAiResults, toCatalogImageUrl, validateLimit, validateQuery } from "../src/lib/ai-search.ts";
import { colorSwatch } from "../src/lib/color-swatch.ts";
import { checkImageDimensions, composedFallbackMode, PHOTO_KINDS, PHOTO_KIND_LABELS, toPhotoKind, validateComposed, validateImageFile } from "../src/lib/ai-full.ts";
import {
  AI_HANDOFF_KEY,
  AI_HANDOFF_TTL_MS,
  buildAiHandoffHref,
  historyRerunHref,
  consumeAiHandoff,
  hitToCard,
  isSafeImageDataUrl,
  normalizeHandoffQuery,
  saveAiHandoff,
} from "../src/lib/ai-handoff.ts";
import { fitWithin } from "../src/lib/image-normalize.ts";
import { createMemoryStorage } from "./helpers/memory-storage.mjs";

function envelope(results) {
  return { success: true, code: 200, message: "ok", result: { results } };
}

const hit = (over = {}) => ({
  sourceId: "p1", score: 0.42, productId: 7, name: "Áo thun trắng", brandName: "Davies", price: 199000,
  imageUrl: "/api/catalog/product-images/abc.jpg", colors: ["Trắng", "Đen"], ...over,
});

describe("validateQuery & validateLimit", () => {
  it("normalizes query and enforces 1..200 codepoints", () => {
    assert.equal(validateQuery("  black shirt  "), "black shirt");
    assert.throws(() => validateQuery("   "), /1–200/);
    assert.throws(() => validateQuery("a".repeat(201)), /200/);
    assert.equal(validateQuery("a".repeat(200)).length, 200);
  });

  it("defaults empty limit to 12 and enforces 1..24 integer bounds", () => {
    assert.equal(validateLimit(""), 12);
    assert.equal(validateLimit("1"), 1);
    assert.equal(validateLimit("24"), 24);
    for (const bad of ["0", "25", "2.5", "abc"]) assert.throws(() => validateLimit(bad), /1–24/);
  });
});

describe("parseAiResults & toCatalogImageUrl", () => {
  it("parses product cards, preserves upstream order, and strips internal dataset fields", () => {
    const hits = parseAiResults(envelope([
      { ...hit(), fileName: "seed-1.jpg", catalog: "dataset", nguonDuLieu: "AI dataset" },
      hit({ sourceId: "p2", productId: 8, name: "Quần jean", brandName: null, imageUrl: null, colors: [] }),
    ]));
    assert.deepEqual(hits.map((h) => h.productId), [7, 8]);
    assert.deepEqual(hits[0], { sourceId: "p1", score: 0.42, productId: 7, name: "Áo thun trắng", brandName: "Davies", price: 199000, imageUrl: "/api/catalog/product-images/abc.jpg", colors: ["Trắng", "Đen"] });
    assert.equal(hits[1].brandName, null);
    for (const k of ["fileName", "catalog", "nguonDuLieu", "phienBanDuLieu", "tenHienThi", "maSpLienKet"]) assert.equal(k in hits[0], false);
    assert.deepEqual(parseAiResults(envelope([])), []);
  });

  it("rejects malformed results, non-finite scores, and missing product fields", () => {
    assert.throws(() => parseAiResults(envelope([hit({ score: NaN })])), /trục trặc/);
    assert.throws(() => parseAiResults(envelope([hit({ sourceId: "" })])), /trục trặc/);
    assert.throws(() => parseAiResults(envelope([hit({ productId: null })])), /trục trặc/);
    assert.throws(() => parseAiResults(envelope([hit({ productId: 0 })])), /trục trặc/);
    assert.throws(() => parseAiResults(envelope([hit({ name: "  " })])), /trục trặc/);
    assert.throws(() => parseAiResults(envelope([hit({ price: undefined })])), /trục trặc/);
    assert.throws(() => parseAiResults({ success: true, result: {} }), /trục trặc/);
  });

  it("drops foreign or traversal imageUrls and validates same-origin catalog URLs", () => {
    const hits = parseAiResults(envelope([
      hit({ imageUrl: "https://evil.test/x.jpg" }),
      hit({ imageUrl: "/api/ai/image?path=%2Fapi%2Fv1%2Fsearch%2Fimages%2Fa.jpg" }),
      hit({ imageUrl: "/api/catalog/product-images/../secret" }),
      hit({ imageUrl: "/api/catalog/product-images/" }),
    ]));
    for (const h of hits) assert.equal(h.imageUrl, null);
    assert.equal(toCatalogImageUrl("/api/catalog/product-images/abc-1.jpg"), "/api/catalog/product-images/abc-1.jpg");
    assert.equal(toCatalogImageUrl("//evil.test/x"), null);
    assert.equal(toCatalogImageUrl(null), null);
    assert.equal(toCatalogImageUrl(42), null);
  });
});

describe("colorSwatch & image validation", () => {
  it("colorSwatch maps VI/EN colors and returns null for unknown", () => {
    assert.equal(colorSwatch("Đen"), "#1c1c1e");
    assert.equal(colorSwatch("White"), "#f5f5f4");
    assert.equal(colorSwatch("Xanh đen"), "#22364f");
    assert.equal(colorSwatch("Xanh rêu"), "#5b6b5c");
    assert.equal(colorSwatch("Họa tiết lạ"), null);
    assert.equal(colorSwatch(""), null);
  });

  it("validateImageFile, checkImageDimensions, and validateComposed enforce limits", () => {
    validateImageFile({ type: "image/jpeg", size: 1024 });
    validateImageFile({ type: "image/png", size: 5 * 1024 * 1024 });
    assert.throws(() => validateImageFile({ type: "image/gif", size: 100 }), /JPEG/);
    assert.throws(() => validateImageFile({ type: "image/jpeg", size: 5 * 1024 * 1024 + 1 }), /5MiB/);

    assert.throws(() => checkImageDimensions(4001, 10), /4000/);
    checkImageDimensions(4000, 4000);
    assert.throws(() => validateComposed("", null), /ảnh/);
    assert.throws(() => validateComposed("", { type: "image/jpeg", size: 10 }), /từ khóa/);
    assert.equal(validateComposed(" black shirt ", { type: "image/png", size: 10 }).q, "black shirt");
  });

  it("fitWithin downsizes to 1600 long side without upscaling and keeps >= 1px", () => {
    assert.deepEqual(fitWithin(4032, 3024), { width: 1600, height: 1200 });
    assert.deepEqual(fitWithin(3024, 4032), { width: 1200, height: 1600 });
    assert.deepEqual(fitWithin(6000, 4000), { width: 1600, height: 1067 });
    assert.deepEqual(fitWithin(800, 600), { width: 800, height: 600 });
    assert.deepEqual(fitWithin(1600, 1600), { width: 1600, height: 1600 });
    assert.deepEqual(fitWithin(16000, 10), { width: 1600, height: 1 });
    assert.throws(() => fitWithin(0, 100));
    assert.throws(() => fitWithin(NaN, 100));
  });
});

describe("homepage AI handoff & lazy-load guard", () => {
  it("normalizes ?q= hand-off queries and builds /tim-kiem-ai URLs", () => {
    assert.equal(normalizeHandoffQuery(undefined), null);
    assert.equal(normalizeHandoffQuery("   "), null);
    assert.equal(normalizeHandoffQuery(["  áo khoác đen  ", "other"]), "áo khoác đen");
    assert.equal(normalizeHandoffQuery("a".repeat(201)), null);
    assert.equal(normalizeHandoffQuery("a".repeat(200)), "a".repeat(200));

    assert.equal(buildAiHandoffHref({ mode: "text", query: "áo thun đen" }), "/tim-kiem-ai?q=%C3%A1o%20thun%20%C4%91en");
    assert.equal(buildAiHandoffHref({ mode: "text", query: "   " }), "/tim-kiem-ai");
    assert.equal(buildAiHandoffHref({ mode: "image" }), "/tim-kiem-ai?handoff=1");
  });

  it("validates safe image data URLs and consumes image hand-off once", () => {
    assert.equal(isSafeImageDataUrl("data:image/jpeg;base64,/9j/4AAQ"), true);
    assert.equal(isSafeImageDataUrl("data:image/png;base64,iVBORw0KGgo="), true);
    assert.equal(isSafeImageDataUrl("data:image/svg+xml;base64,PHN2Zz4="), false);
    assert.equal(isSafeImageDataUrl("https://evil.test/a.jpg"), false);
    assert.equal(isSafeImageDataUrl(null), false);

    const storage = createMemoryStorage();
    const t0 = 1_700_000_000_000;
    assert.equal(saveAiHandoff(storage, { mode: "image", image: "data:image/jpeg;base64,AAAA", fileName: "ao-mau.jpg" }, t0), true);
    assert.deepEqual(consumeAiHandoff(storage, t0 + 1000), { mode: "image", image: "data:image/jpeg;base64,AAAA", fileName: "ao-mau.jpg", at: t0 });
    assert.equal(consumeAiHandoff(storage, t0 + 1000), null);

    saveAiHandoff(storage, { mode: "text", query: "áo khoác" }, t0);
    assert.equal(consumeAiHandoff(storage, t0 + AI_HANDOFF_TTL_MS + 1), null);
    storage.setItem(AI_HANDOFF_KEY, JSON.stringify({ mode: "image", image: "javascript:alert(1)", at: t0 }));
    assert.equal(consumeAiHandoff(storage, t0 + 100), null);
  });

  it("maps AiHit to ProductCard props capping color dots at 4", () => {
    const card = hitToCard({
      sourceId: "v1", score: 0.91, productId: 42, name: "Áo khoác đen", brandName: "SWE", price: 590000,
      imageUrl: "/api/catalog/product-images/a.jpg", colors: ["Đen", "Trắng", "Xám", "Be", "Nâu", "UnknownColor"],
    });
    assert.equal(card.id, 42);
    assert.equal(card.href, "/san-pham/42");
    assert.equal(card.colors?.length, 4);
    assert.equal(card.moreColors, 2);
  });

  it("lazy-loads the heavy search module inside HomeAiSection", () => {
    // Bundle-perf guard: prevents statically importing heavy AI search modules into the homepage initial chunk.
    const wrapper = fs.readFileSync(new URL("../src/components/home/home-ai-section.tsx", import.meta.url), "utf8");
    assert.match(wrapper, /dynamic\(/);
    assert.match(wrapper, /IntersectionObserver/);
    assert.doesNotMatch(wrapper, /from\s+["'][^"']*(?:image-normalize|ai-client|ai-fixtures)/);
  });
});

describe("composed tab fallback", () => {
  it("runs the single-input search when only one input is present", () => {
    const file = new File([new Uint8Array([1])], "a.jpg", { type: "image/jpeg" });
    assert.equal(composedFallbackMode("composed", "", file), "image");
    assert.equal(composedFallbackMode("composed", "   ", file), "image");
    assert.equal(composedFallbackMode("composed", "áo đen", null), "text");
    assert.equal(composedFallbackMode("composed", "áo đen", file), "composed");
    assert.equal(composedFallbackMode("composed", "", null), "composed");
    assert.equal(composedFallbackMode("text", "", file), "text");
    assert.equal(composedFallbackMode("image", "áo", null), "image");
  });
});

it("historyRerunHref re-runs only TEXT entries with a valid query", () => {
  assert.equal(historyRerunHref({ mode: "TEXT", query: " áo thun đen " }), "/tim-kiem-ai?q=%C3%A1o%20thun%20%C4%91en");
  assert.equal(historyRerunHref({ mode: "TEXT", query: "" }), null);
  assert.equal(historyRerunHref({ mode: "TEXT", query: null }), null);
  assert.equal(historyRerunHref({ mode: "IMAGE", query: null }), null);
  assert.equal(historyRerunHref({ mode: "MULTIMODAL", query: "váy" }), null);
  assert.equal(historyRerunHref({ mode: "IMAGE", query: "ao-so-mi.jpg" }), null);
  assert.equal(historyRerunHref({ mode: "TEXT", query: "   " }), null);
  assert.equal(historyRerunHref({ mode: "TEXT", query: "a".repeat(201) }), null);
  assert.equal(historyRerunHref({ mode: "TEXT", query: "áo & quần #1 100% + sale" }).includes("&"), false);
  assert.equal(new URL(historyRerunHref({ mode: "TEXT", query: "áo & quần #1 100% + sale" }), "http://x").searchParams.get("q"), "áo & quần #1 100% + sale");
});

describe("photo + words result groups", () => {
  it("keeps EXACT and NEAR apart and leaves ungrouped answers as one list", () => {
    const hits = parseAiResults(envelope([
      hit({ sourceId: "a", match: "EXACT" }), hit({ sourceId: "b", match: "NEAR" }), hit({ sourceId: "c", match: "EXACT" }),
    ]));
    const groups = groupByMatch(hits);
    assert.deepEqual(groups.exact.map((h) => h.sourceId), ["a", "c"]);
    assert.deepEqual(groups.near.map((h) => h.sourceId), ["b"]);
    assert.equal(groupByMatch(parseAiResults(envelope([hit()]))), null);
    assert.equal("match" in parseAiResults(envelope([hit({ match: "BEST" })]))[0], false);
  });

  it("accepts only the photo kinds the backend knows, each with a label", () => {
    assert.equal(PHOTO_KINDS.length, 16);
    for (const kind of PHOTO_KINDS) assert.equal(toPhotoKind(kind), kind);
    for (const bad of ["", "Shirt", "toString", null, 3]) assert.equal(toPhotoKind(bad), null);
    assert.equal(PHOTO_KIND_LABELS.skirt, "Chân váy");
  });
});

it("hitToCard shows each colour dot once and still counts colours it cannot draw", () => {
  const card = (colors) => hitToCard({ sourceId: "p", score: 1, productId: 7, name: "Balo", brandName: null, price: 1, imageUrl: null, colors });
  const same = card(["Đen", "Black", "Trắng"]);
  assert.equal(same.colors.length, 2);
  assert.equal(same.moreColors, undefined);
  assert.equal(card(["Đen", "Họa tiết lạ"]).moreColors, 1);
});
