// Run: node --test tests/home-data.test.mjs (from fe/)
//
// Home refresh 2026-11-25: demo dùng sản phẩm THẬT (id đã kiểm), vòng demo lặp
// không có khung trống, và rail trộn danh mục.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  DEMO_HOLD_MS,
  HOME_DEMO,
  HOME_DEMO_STEPS,
  INITIAL_DEMO_STAGE,
  demoStepIndex,
  nextDemoStage,
  resolveShownDemoStage,
} from "../src/app/home-data.ts";
import heroLooksJson from "../src/components/home/hero-looks.json" with { type: "json" };
import {
  HOME_CATEGORY_COVERS,
  HOME_DEMO_IDS,
  HOME_DEMO_SNAPSHOT,
  HOME_HERO_LOOKS,
  HOME_HERO_LOOK_SNAPSHOT,
  HOME_MATERIAL_SHOWCASES,
  HOME_MATERIAL_SHOWCASE_IDS,
  HOME_PHOTO_IDS,
  HOME_PHOTO_SNAPSHOT,
  HOME_PICK_IDS,
  isSellable,
  mixByCategory,
  parseHomeFeed,
  pickInOrder,
  toFeedProduct,
} from "../src/lib/home-feed.ts";

const item = (id, categoryId) => ({ id, name: `P${id}`, price: 100000, imageUrl: null, categoryId, categoryName: null, categoryNameEn: null, brandName: null });

describe("vòng demo AI", () => {
  it("ba bước theo thứ tự Mô tả → Gợi ý → Xem món đồ", () => {
    assert.deepEqual(HOME_DEMO_STEPS.map((s) => s.id), ["describe", "suggest", "explore"]);
  });

  it("bắt đầu ở bước 01 (Mô tả) và chạy đúng thứ tự 01 → 02 → 03, không có khung trống", () => {
    assert.equal(demoStepIndex(INITIAL_DEMO_STAGE), 0, "khung đầu tiên phải sáng bước 01");
    const seen = [];
    const steps = [];
    let stage = INITIAL_DEMO_STAGE;
    for (let i = 0; i < 9; i += 1) {
      seen.push(stage);
      steps.push(demoStepIndex(stage));
      stage = nextDemoStage(stage);
    }
    assert.deepEqual(seen, ["intro", "tags", "processing", "result", "typing", "tags", "processing", "result", "typing"]);
    assert.deepEqual(steps, [0, 1, 1, 2, 0, 1, 1, 2, 0]);
    assert.equal(nextDemoStage("complete"), null, "khung tĩnh không tự chạy");
    assert.equal(nextDemoStage("describe"), null);
    assert.equal(demoStepIndex("describe"), 0);
    assert.equal(demoStepIndex("suggest"), 1);
    assert.equal(demoStepIndex("complete"), 2);
    for (const s of ["intro", "tags", "processing", "result"]) assert.ok(DEMO_HOLD_MS[s] > 0, s);
  });

  it("Xem lại và chế độ giảm chuyển động đều khởi đầu ở bước 01", () => {
    const replayStages = [];
    let s = "typing";
    for (let i = 0; i < 4; i += 1) {
      replayStages.push(demoStepIndex(s));
      s = nextDemoStage(s);
    }
    assert.deepEqual(replayStages, [0, 1, 1, 2]);
    assert.equal(resolveShownDemoStage(INITIAL_DEMO_STAGE, false, false), "describe");
    assert.equal(demoStepIndex(resolveShownDemoStage(INITIAL_DEMO_STAGE, false, false)), 0);
    assert.equal(resolveShownDemoStage("suggest", false, true), "suggest");
    assert.equal(demoStepIndex(resolveShownDemoStage("suggest", false, true)), 1);
  });

  it("demo dùng sản phẩm thật có mã, giá số và đường dẫn ảnh catalog", () => {
    assert.match(HOME_DEMO.query, /Áo khoác đen/);
    const all = [HOME_DEMO_SNAPSHOT.main, ...HOME_DEMO_SNAPSHOT.suggestions];
    assert.deepEqual(all.map((p) => p.id), [HOME_DEMO_IDS.main, ...HOME_DEMO_IDS.suggestions]);
    for (const p of [...all, ...HOME_PHOTO_SNAPSHOT]) {
      assert.ok(Number.isInteger(p.id) && p.id > 0);
      assert.equal(typeof p.price, "number");
      assert.match(p.imageUrl, /^\/api\/catalog\/product-images\/[0-9a-f-]+\.(jpg|png)$/);
    }
    assert.deepEqual(HOME_PHOTO_SNAPSHOT.map((p) => p.id), [...HOME_PHOTO_IDS]);
  });

  it("không còn ảnh/sản phẩm minh họa giả trên Home", () => {
    // Regression guard: prevents re-introducing placeholder Unsplash URLs or hardcoded fake prices in home-sections.tsx.
    const src = fs.readFileSync(new URL("../src/app/home-sections.tsx", import.meta.url), "utf8");
    assert.doesNotMatch(src, /unsplash|549\.000|HOME_PHOTOS/i);
  });
});

describe("feed Home", () => {
  it("chỉ nhận dòng ACTIVE (+ PUBLISHED khi có trường)", () => {
    assert.equal(isSellable({ status: "ACTIVE", publicationStatus: "PUBLISHED" }), true);
    assert.equal(isSellable({ status: "ACTIVE" }), true);
    assert.equal(isSellable({ status: "ACTIVE", publicationStatus: "DRAFT" }), false);
    assert.equal(isSellable({ status: "INACTIVE", publicationStatus: "PUBLISHED" }), false);
    assert.equal(isSellable(null), false);
  });

  it("chuẩn hoá dòng upstream, bỏ dòng hỏng", () => {
    const resolve = (v) => (typeof v === "string" ? v.replace("/api/v1/products/images/", "/api/catalog/product-images/") : null);
    const p = toFeedProduct({ id: 7, productName: " Áo ", price: 1, imageUrl: "/api/v1/products/images/a.jpg", categoryId: 5, brandName: "" }, resolve);
    assert.deepEqual(p, { id: 7, name: "Áo", price: 1, imageUrl: "/api/catalog/product-images/a.jpg", categoryId: 5, categoryName: null, categoryNameEn: null, brandName: null });
    assert.equal(toFeedProduct({ id: 0, productName: "x", price: 1 }, resolve), null);
    assert.equal(toFeedProduct({ id: 1, productName: "", price: 1 }, resolve), null);
    assert.equal(toFeedProduct({ id: 1, productName: "x", price: "1" }, resolve), null);
  });

  it("preserves an optional English product name through the Home feed", () => {
    const translated = toFeedProduct({ id: 7, productName: "Áo sơ mi", name_en: " Linen shirt ", price: 1 }, () => null);
    const sourceOnly = toFeedProduct({ id: 8, productName: "Áo thun", nameEn: " ", price: 1 }, () => null);
    const payload = parseHomeFeed({ heroLooks: { photo: [translated, sourceOnly] } });
    assert.equal(payload.heroLooks.photo[0].nameEn, "Linen shirt");
    assert.equal(payload.heroLooks.photo[1].nameEn, undefined);
    assert.equal(payload.heroLooks.photo[1].name, "Áo thun");
  });

  it("rail trộn danh mục: không có hai món cùng danh mục liền nhau khi còn lựa chọn", () => {
    const shoes = [item(30, 1), item(29, 1), item(28, 1), item(27, 1)];
    const tees = [item(12, 2), item(11, 2)];
    const bags = [item(20, 3)];
    const mixed = mixByCategory([shoes, tees, bags], 5);
    assert.deepEqual(mixed.map((p) => p.id), [30, 20, 12, 29, 11]);
    assert.deepEqual(mixByCategory([shoes], 2, new Set([30])).map((p) => p.id), [29, 28]);
  });

  it("danh sách chọn tay giữ thứ tự và bỏ id không còn bán", () => {
    const found = new Map([[2, item(2, 1)], [5, item(5, 1)]]);
    assert.deepEqual(pickInOrder([5, 9, 2], found).map((p) => p.id), [5, 2]);
  });

  it("id chọn tay không trùng nhau giữa rail chọn lọc, demo, ảnh mẫu và chất liệu", () => {
    const groups = [
      HOME_PICK_IDS,
      HOME_MATERIAL_SHOWCASE_IDS,
      [HOME_DEMO_IDS.main, ...HOME_DEMO_IDS.suggestions],
      HOME_PHOTO_IDS,
      Object.values(HOME_CATEGORY_COVERS),
    ];
    const all = groups.flat();
    assert.equal(new Set(all).size, all.length);
    assert.equal(HOME_MATERIAL_SHOWCASES.length, 3);
    for (const s of HOME_MATERIAL_SHOWCASES) {
      assert.ok(s.productIds.length >= 4, s.id);
      assert.ok(s.href.startsWith("/san-pham?keyword="), s.id);
    }
    for (const slideId of ["photo", "welcome", "new", "season"]) {
      const entries = heroLooksJson.slides[slideId]?.items ?? [];
      assert.equal(entries.length, 3, `${slideId} hero-looks.json items`);
      for (const entry of entries) {
        assert.ok(Number.isInteger(entry.productId) && entry.productId > 0, `${slideId} productId`);
        assert.ok(typeof entry.score === "number" && entry.score > 0 && entry.score <= 1, `${slideId} score`);
        assert.ok(typeof entry.crop === "string" && entry.crop.length > 0, `${slideId} crop`);
      }
      const ids = HOME_HERO_LOOKS[slideId];
      const snap = HOME_HERO_LOOK_SNAPSHOT[slideId];
      assert.deepEqual([...ids], entries.map((e) => e.productId), `${slideId} matches hero-looks.json`);
      assert.equal(new Set(ids).size, ids.length, `${slideId} distinct ids`);
      assert.deepEqual(snap.map((p) => p.id), [...ids], slideId);
      for (const p of snap) {
        assert.ok(Number.isInteger(p.id) && p.id > 0);
        assert.match(p.imageUrl, /^\/api\/catalog\/product-images\/[0-9a-f-]+\.(jpg|png)$/);
      }
    }
  });

  it("parse payload phòng thủ", () => {
    assert.equal(parseHomeFeed(null), null);
    const feed = parseHomeFeed({
      categories: [{ id: 1, name: "Giày", categoryNameEn: "Shoes", productCount: 3, imageUrl: "/x.jpg" }, { id: 2, name: "" }],
      newArrivals: [{ id: 1, name: "A", price: 1 }, { bad: true }],
      demo: { main: null, suggestions: [] },
      showcases: { knitwear: [{ id: 11, name: "Knit", price: 200000 }], fleece: [{ bad: true }] },
      heroLooks: { photo: [{ id: 2567, name: "Blazer", price: 780000 }] },
      collections: [
        { id: 1, slug: "thu-dong-2026", name: "Thu Đông 2026", nameEn: "Autumn Winter 2026", season: "AUTUMN_WINTER", productCount: 25, previewImages: [] },
        { id: "bad", slug: "Bad" },
      ],
      total: 10,
    });
    assert.equal(feed.categories.length, 1);
    assert.equal(feed.newArrivals.length, 1);
    assert.equal(feed.picks.length, 0);
    assert.equal(feed.demo.main, null);
    assert.equal(feed.showcases.knitwear.length, 1);
    assert.equal(feed.showcases.fleece.length, 0);
    assert.equal(feed.showcases.leather.length, 0);
    assert.equal(feed.heroLooks.photo.length, 1);
    assert.equal(feed.heroLooks.welcome.length, 0);
    assert.equal(feed.collections.length, 1);
    assert.equal(feed.collections[0].slug, "thu-dong-2026");
    assert.equal(feed.total, 10);
  });
});
