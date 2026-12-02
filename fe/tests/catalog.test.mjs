import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { dedupeFacetValues } from "../src/lib/catalog.ts";
import { KEYWORD_DEBOUNCE_MS, SLOW_LOAD_MS, shouldDebounceKeyword, visibleWithActive } from "../src/lib/catalog-live.ts";
import { PRICE_STEP, clampThumb, optionFingerprint } from "../src/lib/study-helpers.ts";
import { parseExactPrice } from "../src/lib/study-price.ts";
import { pageWindow, parseJumpInput, visibleRange } from "../src/lib/pagination.ts";
import { RECENT_MAX, pushRecent, readRecent, recordRecent } from "../src/lib/recently-viewed.ts";
import { createMemoryStorage } from "./helpers/memory-storage.mjs";

describe("catalog facet deduplication & live search", () => {
  it("dedupeFacetValues folds accents/case, drops blanks, and preserves distinct colors", () => {
    assert.deepEqual(dedupeFacetValues(["DEN", "Đen", "Trắng", "TRANG"]), ["Đen", "Trắng"]);
    assert.deepEqual(dedupeFacetValues(["", "  ", "Xanh", "Đỏ"]), ["Xanh", "Đỏ"]);
    assert.deepEqual(dedupeFacetValues(["Be", "Kem"]), ["Be", "Kem"]);
  });

  it("live keyword debounces 400-500ms, skips IME composition and unchanged terms", () => {
    assert.ok(KEYWORD_DEBOUNCE_MS >= 400 && KEYWORD_DEBOUNCE_MS <= 500);
    assert.ok(SLOW_LOAD_MS < KEYWORD_DEBOUNCE_MS);
    assert.equal(shouldDebounceKeyword("ao so", "", true), false);
    assert.equal(shouldDebounceKeyword("áo sơ mi", "", false), true);
    assert.equal(shouldDebounceKeyword("ao", "ao", false), false);
  });

  it("optionFingerprint distinguishes equal-count lists with different members", () => {
    assert.notEqual(optionFingerprint(["all", "bape"]), optionFingerprint(["all", "adidas"]));
  });

  it("price clamp and exact price parser", () => {
    assert.deepEqual(clampThumb([0, 1000001], 0, 0, 5000000), [0, 1000001]);
    assert.equal(PRICE_STEP, 50000);
    assert.deepEqual(parseExactPrice(""), { kind: "blank" });
    assert.deepEqual(parseExactPrice("500000"), { kind: "value", value: 500000 });
    assert.equal(parseExactPrice("-5").kind, "invalid");
    assert.equal(parseExactPrice("1,5").kind, "invalid");
  });

  it("visibleWithActive pins an active row beyond the limit", () => {
    const items = Array.from({ length: 12 }, (_, i) => i);
    assert.deepEqual(visibleWithActive(items, 8, (x) => x === 3, false), items.slice(0, 8));
    const v = visibleWithActive(items, 8, (x) => x === 10, false);
    assert.equal(v.length, 9);
    assert.equal(v[8], 10);
    assert.equal(visibleWithActive(items, 8, () => false, false).length, 8);
    assert.equal(visibleWithActive(items, 8, () => false, true).length, 12);
  });
});

describe("pagination", () => {
  it("pageWindow lists small totals, centers ±2, avoids redundant gaps, and stays in bounds", () => {
    assert.deepEqual(pageWindow(1, 1).map((t) => t.kind), ["page"]);
    assert.deepEqual(pageWindow(3, 5).filter((t) => t.kind === "page").map((t) => t.page), [1, 2, 3, 4, 5]);
    const w = pageWindow(27, 42);
    assert.deepEqual(w.filter((t) => t.kind === "page").map((t) => t.page), [1, 25, 26, 27, 28, 29, 42]);
    assert.equal(w.filter((t) => t.kind === "gap").length, 2);
    assert.deepEqual(pageWindow(2, 42).filter((t) => t.kind === "page").map((t) => t.page), [1, 2, 3, 4, 5, 6, 7, 42]);
    assert.deepEqual(pageWindow(41, 42).filter((t) => t.kind === "page").map((t) => t.page), [1, 36, 37, 38, 39, 40, 41, 42]);
    for (const total of [8, 42, 366]) {
      for (const cur of [1, 2, total - 1, total]) {
        for (const t of pageWindow(cur, total)) {
          if (t.kind === "page") assert.ok(t.page >= 1 && t.page <= total);
        }
      }
    }
  });

  it("parseJumpInput validates range without clamping", () => {
    assert.deepEqual(parseJumpInput("27", 42), { page: 27 });
    assert.deepEqual(parseJumpInput("  1 ", 42), { page: 1 });
    assert.deepEqual(parseJumpInput("", 42), { error: "empty" });
    assert.deepEqual(parseJumpInput("0", 42), { error: "outOfRange" });
    assert.deepEqual(parseJumpInput("-3", 42), { error: "nan" });
    assert.deepEqual(parseJumpInput("2.5", 42), { error: "nan" });
    assert.deepEqual(parseJumpInput("abc", 42), { error: "nan" });
    assert.deepEqual(parseJumpInput("43", 42), { error: "outOfRange" });
    assert.deepEqual(parseJumpInput("99999999999999999999", 42), { error: "outOfRange" });
  });

  it("visibleRange computes 1-based ranges and returns null for empty/overrun pages", () => {
    assert.deepEqual(visibleRange(2, 6, 2195), { from: 13, to: 18 });
    assert.deepEqual(visibleRange(365, 6, 2195), { from: 2191, to: 2195 });
    assert.equal(visibleRange(0, 6, 0), null);
    assert.equal(visibleRange(5, 6, 12), null);
  });
});

describe("listing scroll & recently viewed", () => {
  it("remembers scrollY + product id and restores only once after popstate", async (t) => {
    const sessionStorage = createMemoryStorage();
    const handlers = {};
    const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
    globalThis.window = {
      scrollY: 640,
      location: { pathname: "/san-pham", search: "?categoryId=15" },
      sessionStorage,
      addEventListener: (name, fn) => { handlers[name] = fn; },
      dispatchEvent: () => true,
    };
    t.after(() => {
      if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
      else Reflect.deleteProperty(globalThis, "window");
    });
    const { rememberListing, takeListingRestore } = await import("../src/lib/listing-scroll.ts?scroll-test");
    const key = "fa-listing-scroll:/san-pham?categoryId=15";
    rememberListing(4189);
    const saved = JSON.parse(sessionStorage.getItem(key));
    assert.equal(saved.y, 640);
    assert.equal(saved.id, 4189);
    assert.equal(takeListingRestore(), null);

    rememberListing(7);
    handlers.popstate();
    const restored = takeListingRestore();
    assert.deepEqual([restored.y, restored.id], [640, 7]);
    assert.equal(takeListingRestore(), null);

    sessionStorage.setItem(key, JSON.stringify({ y: 10, id: 1, at: Date.now() - 31 * 60 * 1000 }));
    handlers.popstate();
    assert.equal(takeListingRestore(), null);
    sessionStorage.setItem(key, "not json");
    assert.equal(takeListingRestore(), null);
  });

  it("recently viewed deduplicates, caps at 12, persists, and drops corrupt entries", () => {
    const item = (id) => ({ id, name: `Áo ${id}`, price: 199000, image: `/img/${id}.jpg`, href: `/san-pham/${id}` });
    assert.deepEqual(pushRecent(pushRecent(pushRecent([], item(1)), item(2)), item(1)).map((x) => x.id), [1, 2]);

    let list = [];
    for (let i = 1; i <= 15; i++) list = pushRecent(list, item(i));
    assert.equal(list.length, RECENT_MAX);
    assert.equal(list[0].id, 15);
    assert.equal(list.at(-1).id, 4);

    const store = createMemoryStorage();
    recordRecent(item(7), store);
    recordRecent(item(8), store);
    assert.deepEqual(readRecent(store).map((x) => x.id), [8, 7]);
    assert.deepEqual(readRecent(createMemoryStorage({ "fa-recently-viewed-v1": "not json" })), []);
    assert.deepEqual(
      readRecent(createMemoryStorage({ "fa-recently-viewed-v1": JSON.stringify([{ id: "x" }, item(3), { ...item(4), href: "javascript:alert(1)" }]) })).map((x) => x.id),
      [3],
    );
  });
});

it("category names in ja use a known Japanese label, else English, else source name", async () => {
  const { localizedCategoryName } = await import("../src/lib/customer-catalog.ts");
  const { saleCategoryName } = await import("../src/lib/sale-campaign.ts");
  assert.equal(localizedCategoryName("ja", "Áo thun", "T-shirts"), "Tシャツ");
  assert.equal(localizedCategoryName("ja", "Đồ lạ", "Oddities"), "Oddities");
  assert.equal(localizedCategoryName("ja", "Đồ lạ", null), "Đồ lạ");
  assert.equal(localizedCategoryName("ja", null, null), null);
  assert.equal(localizedCategoryName("en", "Áo thun", "T-shirts"), "T-shirts");
  assert.equal(localizedCategoryName("vi", "Áo thun", "T-shirts"), "Áo thun");
  assert.equal(saleCategoryName("ja", { name: "Giày", nameEn: "Shoes" }), "シューズ");
  assert.equal(saleCategoryName("ja", { name: "Đồ lạ", nameEn: "Oddities" }), "Oddities");
  assert.equal(saleCategoryName("ja", { name: "Đồ lạ", nameEn: null }), "Đồ lạ");
});
