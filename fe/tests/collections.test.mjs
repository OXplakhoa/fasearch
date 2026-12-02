import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { collectionDescription, collectionName, isCollectionSlug, normalizeCollection } from "../src/lib/collections.ts";
import { collectionLook, selectDetailHeroMedia, selectMosaicTiles } from "../src/app/bo-suu-tap/collection-looks.ts";

const RAW = {
  id: 3,
  slug: "thu-dong-2026",
  name: "Thu Đông 2026",
  nameEn: "Autumn Winter 2026",
  season: "AUTUMN_WINTER",
  description: "Áo khoác",
  descriptionEn: " Jackets ",
  heroImageUrl: "/api/v1/products/images/abc.jpg",
  productCount: 25,
  previewImages: ["/api/v1/products/images/a.jpg", "https://evil.example/x.jpg", 5],
};

test("collection slug accepts only lowercase kebab case", () => {
  for (const ok of ["thu-dong-2026", "tet", "a1"]) assert.ok(isCollectionSlug(ok), ok);
  for (const bad of ["", "Thu-Dong", "a--b", "-a", "a/b", "a b", "a".repeat(101), "../x"]) assert.ok(!isCollectionSlug(bad), bad);
});

test("collection normalizer routes images through the same-origin BFF and drops foreign ones", () => {
  const c = normalizeCollection(RAW);
  assert.equal(c.heroImageUrl, "/api/catalog/product-images/abc.jpg");
  assert.deepEqual(c.previewImages, ["/api/catalog/product-images/a.jpg"]);
  assert.equal(c.productCount, 25);
  assert.equal(c.descriptionEn, "Jackets");
});

test("collection normalizer rejects malformed rows", () => {
  for (const bad of [null, {}, { ...RAW, id: "3" }, { ...RAW, slug: "Bad Slug" }, { ...RAW, name: " " }]) {
    assert.throws(() => normalizeCollection(bad));
  }
});

test("names and descriptions follow the language with a Vietnamese fallback", () => {
  const c = normalizeCollection({ ...RAW, descriptionEn: null });
  assert.equal(collectionName("vi", c), "Thu Đông 2026");
  assert.equal(collectionName("en", c), "Autumn Winter 2026");
  assert.equal(collectionDescription("en", c), "Áo khoác");
  assert.equal(collectionName("ja", c), "2026年 秋冬コレクション");
  assert.match(collectionDescription("ja", c) ?? "", /ジャケット/);
  assert.equal(collectionName("ja", { slug: "other-collection", name: "Bộ sưu tập khác", nameEn: "Other" }), "Bộ sưu tập khác");
});

test("homepage season slide links to the Thu Đông collection", () => {
  const source = fs.readFileSync(new URL("../src/components/home/hero-carousel.tsx", import.meta.url), "utf8");
  assert.match(source, /id: "season"[\s\S]*?href: "\/bo-suu-tap\/thu-dong-2026"/);
});

test("editorial look photos map the three seasonal slugs and leave tet-2027 untouched", () => {
  for (const slug of ["thu-dong-2026", "xuan-he-2026", "le-hoi-2026"]) {
    const look = collectionLook(slug);
    assert.ok(look, slug);
    const filePath = new URL(`../public${look.src}`, import.meta.url);
    assert.ok(fs.existsSync(filePath), look.src);
  }
  assert.equal(collectionLook("tet-2027"), null);
});

test("mosaic tile selector puts look photo in large tile and two cutouts in small tiles", () => {
  const mosaic = selectMosaicTiles("xuan-he-2026", "/api/catalog/product-images/two-dresses.jpg", [
    "/api/catalog/product-images/xinh-tee.jpg",
    "/api/catalog/product-images/red-shorts.jpg",
    "/api/catalog/product-images/two-dresses.jpg",
  ]);
  assert.equal(mosaic.look?.src, "/collections/xuan-he-2026-look.jpg");
  assert.equal(mosaic.heroFallback, null);
  assert.deepEqual(mosaic.smallTiles, [
    "/api/catalog/product-images/xinh-tee.jpg",
    "/api/catalog/product-images/red-shorts.jpg",
  ]);

  const tet = selectMosaicTiles("tet-2027", "/api/catalog/product-images/hero.png", [
    "/api/catalog/product-images/hero.png",
    "/api/catalog/product-images/sub1.png",
    "/api/catalog/product-images/sub2.png",
  ]);
  assert.equal(tet.look, null);
  assert.equal(tet.heroFallback, "/api/catalog/product-images/hero.png");
  assert.deepEqual(tet.smallTiles, [
    "/api/catalog/product-images/sub1.png",
    "/api/catalog/product-images/sub2.png",
  ]);
});

test("detail hero selector uses look photo as main plate and keeps cutout as secondary plate", () => {
  const detail = selectDetailHeroMedia(
    "thu-dong-2026",
    "/api/catalog/product-images/bomber.jpg",
    ["/api/catalog/product-images/astro-tee.jpg"],
    ["/api/catalog/product-images/polo.jpg"],
  );
  assert.equal(detail.look?.src, "/collections/thu-dong-2026-look.jpg");
  assert.equal(detail.heroFallback, null);
  assert.equal(detail.secondary, "/api/catalog/product-images/astro-tee.jpg");

  const tet = selectDetailHeroMedia(
    "tet-2027",
    "/api/catalog/product-images/tet-hero.png",
    ["/api/catalog/product-images/tet-sub.png"],
    [],
  );
  assert.equal(tet.look, null);
  assert.equal(tet.heroFallback, "/api/catalog/product-images/tet-hero.png");
  assert.equal(tet.secondary, "/api/catalog/product-images/tet-sub.png");
});

test("collections scroll reveals are gated by support, reduced motion and the motion toggle", () => {
  const css = fs.readFileSync(new URL("../src/app/bo-suu-tap/collections.css", import.meta.url), "utf8");
  const block = css.slice(css.indexOf("@supports (animation-timeline: view())"));
  assert.match(block, /prefers-reduced-motion: no-preference/);
  assert.match(block, /\.colPage\[data-motion="on"\] \.colProductScroll/);
  assert.match(block, /html\[data-motion="off"\] \.colHeroStage/);
  const card = fs.readFileSync(new URL("../src/app/bo-suu-tap/collection-card.css", import.meta.url), "utf8");
  assert.match(card, /html\[data-motion="off"\] \.colMosaicWrap::before/);
});

test("collection hero viewfinder lock is gated by reduced motion and the motion toggle", () => {
  const css = fs.readFileSync(new URL("../src/app/bo-suu-tap/collections.css", import.meta.url), "utf8");
  const start = css.indexOf("/* ---------- Signature: viewfinder lock");
  assert.ok(start > 0, "signature block present");
  const sig = css.slice(start, css.indexOf("/* ---------- Responsive", start));
  // Every motion rule in the signature lives under no-preference and the per-page toggle.
  const noPref = sig.slice(sig.indexOf("@media (prefers-reduced-motion: no-preference)"), sig.indexOf("@media (prefers-reduced-motion: reduce)"));
  for (const anim of ["col-aperture ", "col-aperture-img", "col-finder-lock", "col-label-wipe", "col-focus", "col-rise", "col-fade", "col-plate-sub"]) {
    assert.match(noPref, new RegExp(`\\.colPage\\[data-motion="on"\\][^{]*\\{\\s*animation: ${anim}`), anim);
  }
  // Resting hero text/plates stay visible without JS.
  for (const sel of ["colHeroLede", "colHeroFoot", "colHeroPlateMain", "colHeroPlateSub"]) {
    const rule = css.match(new RegExp(`\\n\\.${sel} \\{([\\s\\S]*?)\\n\\}`));
    assert.ok(rule, sel);
    assert.doesNotMatch(rule[1], /opacity: 0|clip-path/, sel);
  }
  // Reduced motion keeps one opacity-only fade: no movement in the fallback keyframes.
  const reduce = sig.slice(sig.indexOf("@media (prefers-reduced-motion: reduce)"));
  assert.match(reduce, /\.colPage \.colHeroFrame \{\s*animation: col-fade 200ms ease backwards !important/);
  assert.match(reduce, /html\[data-motion="off"\] \.colHeroFrame \{\s*animation: none !important/);
  const fade = css.match(/@keyframes col-fade \{([\s\S]*?)\n\}/)[1];
  assert.doesNotMatch(fade, /transform|translate|scale|clip-path|filter/);
  // Global kill-switches cover the new moving parts.
  assert.match(css, /html\[data-motion="off"\] \.colHeroFinder > span/);
  assert.match(css, /html\[data-motion="off"\] \.colHeroPlateMain \.colHeroImg/);
  const reducedKill = css.slice(css.indexOf("/* ---------- Reduced Motion & Transparency"));
  assert.match(reducedKill, /\.colHeroFinder > span,[\s\S]*?animation: none !important/);
  // Default (unanimated) state stays visible: the frame and brackets carry no hidden resting style.
  const frame = css.match(/\n\.colHeroFrame \{([\s\S]*?)\n\}/)[1];
  assert.doesNotMatch(frame, /opacity: 0|clip-path/);
});

test("viewfinder corner stays sticky below the header without shifting the mosaic", () => {
  const css = fs.readFileSync(new URL("../src/app/bo-suu-tap/collection-card.css", import.meta.url), "utf8");
  assert.match(css, /\.colCard \{[^}]*overflow: clip/);
  assert.match(css, /\.colMosaicWrap \{[^}]*overflow: clip/);
  const sup = css.match(/@supports \(overflow: clip\) \{([\s\S]*?)\n\}/)[1];
  assert.match(sup, /position: sticky/);
  assert.match(sup, /box-sizing: content-box/);
  assert.match(sup, /margin: 0 0 -22px 12px/);
  assert.match(css, /@media \(max-width: 760px\) \{\s*\.colMosaicWrap \{\s*--col-vf-top: 72px/);
});

test("each season maps to exactly one illustrated scene; unknown seasons get none", async () => {
  const { sceneForSeason, SCENE_BY_SEASON, PARTICLE_LIMIT, particleLimit } = await import("../src/app/bo-suu-tap/season-scene.ts");
  assert.deepEqual(
    { aw: sceneForSeason("autumn-winter"), ss: sceneForSeason("spring-summer"), tet: sceneForSeason("lunar-new-year"), hol: sceneForSeason("holiday") },
    { aw: "sleigh", ss: "sun-sea", tet: "mai-lantern", hol: "garland-gift" },
  );
  for (const bad of [null, undefined, "", "default", "AUTUMN_WINTER", "__proto__", "toString"]) assert.equal(sceneForSeason(bad), null, String(bad));
  assert.equal(new Set(Object.values(SCENE_BY_SEASON)).size, 4);
  // seasons that gained a character keep fewer particles than Thu Đông
  for (const s of ["spring-summer", "lunar-new-year", "holiday"]) assert.ok(PARTICLE_LIMIT[s] < PARTICLE_LIMIT["autumn-winter"], s);
  assert.equal(particleLimit("holiday", 3), 3);
  assert.equal(particleLimit("autumn-winter", 9), 9);
  assert.equal(particleLimit("spring-summer", 9), 4);
});

test("holiday garland bulbs hang on the wire inside the 1500px box (wider than any hero, so it is clipped edge to edge)", async () => {
  const { garlandBulbs, garlandWirePath, GARLAND_WIDTH } = await import("../src/app/bo-suu-tap/season-scene.ts");
  const bulbs = garlandBulbs();
  assert.equal(bulbs.length, 25);
  assert.ok(GARLAND_WIDTH >= 1480, "wire must outspan the widest hero");
  for (const b of bulbs) {
    assert.ok(b.x > 0 && b.x < GARLAND_WIDTH);
    assert.ok(b.y >= 6 && b.y <= 32, `y ${b.y}`);
    assert.ok(Math.abs(b.angle) < 25);
    assert.ok(b.delay <= 0);
  }
  // neighbours twinkle out of phase
  for (let i = 1; i < bulbs.length; i += 1) assert.notEqual(bulbs[i].delay, bulbs[i - 1].delay);
  assert.match(garlandWirePath(), /^M0 6( Q[\d.]+ [\d.]+ [\d.]+ 6){5}$/);
});

test("season scenes rest as a static illustration unless motion is allowed", () => {
  const css = fs.readFileSync(new URL("../src/app/bo-suu-tap/seasonal-scenes.css", import.meta.url), "utf8");
  const start = css.indexOf("@media (prefers-reduced-motion: no-preference) {");
  assert.ok(start > 0);
  // the motion block ends at the first top-level @keyframes after it
  const end = css.indexOf("@keyframes", start);
  const motion = css.slice(start, end);
  const resting = css.slice(0, start) + css.slice(end);
  assert.doesNotMatch(resting, /(^|[;{\s])animation(-name)?\s*:/m, "no animation outside the no-preference block");
  for (const rule of motion.match(/[^{}]+\{[^{}]*animation:[^{}]*\}/g) ?? []) {
    assert.match(rule.trim(), /^html:not\(\[data-motion="off"\]\) /, rule);
  }
  assert.match(motion, /\.colScene:not\(\[data-in-view\]\) \*\s*\{\s*animation-play-state: paused !important;/);
  // keyframes move only compositor-friendly properties
  const frames = css.match(/@keyframes [\w-]+ \{[\s\S]*?\n\}/g) ?? [];
  assert.ok(frames.length >= 12, `keyframes found: ${frames.length}`);
  assert.ok((motion.match(/animation:/g) ?? []).length >= 12);
  for (const body of frames) {
    for (const prop of body.match(/[a-z-]+(?=\s*:)/g) ?? []) assert.ok(["transform", "translate", "rotate", "opacity"].includes(prop), `${prop} in ${body.slice(0, 40)}`);
  }
});

test("scenes mount on the detail hero and on index cards only, and pause off-screen or on a hidden tab", () => {
  const read = (p) => fs.readFileSync(new URL(`../src/app/bo-suu-tap/${p}`, import.meta.url), "utf8");
  assert.match(read("collection-detail.tsx"), /<SeasonScene season=\{meta\.key\} \/>/);
  assert.match(read("collection-card.tsx"), /showSeasonScene = false/);
  assert.match(read("collections-index.tsx"), /showSeasonScene \/>/);
  const hook = read("use-scene-in-view.ts");
  assert.match(hook, /IntersectionObserver/);
  assert.match(hook, /visibilitychange/);
  assert.match(hook, /data-in-view/);
  const scenes = read("seasonal-scenes.tsx");
  assert.match(scenes, /aria-hidden="true"/);
  assert.doesNotMatch(scenes, /requestAnimationFrame/);
});

test("every colMotif class used by the ambient particles has a fill or stroke rule", () => {
  const dir = "../src/app/bo-suu-tap/";
  const tsx = fs.readFileSync(new URL(`${dir}seasonal-ambient.tsx`, import.meta.url), "utf8");
  const css = ["collection-card.css", "collections.css", "seasonal-scenes.css"].map((f) => fs.readFileSync(new URL(`${dir}${f}`, import.meta.url), "utf8")).join("\n");
  const used = new Set([...tsx.matchAll(/className="(colMotif\w+)"/g)].map((m) => m[1]));
  assert.ok(used.has("colMotifMai"));
  for (const cls of used) assert.match(css, new RegExp(`\\.${cls}\\s*\\{[^}]*(fill|stroke)\\s*:`), `${cls} has no paint rule`);
});

test("useSceneInView logic follows the latest observer entry and the tab visibility", async () => {
  const { observeSceneInView, sceneIsActive } = await import("../src/app/bo-suu-tap/use-scene-in-view.ts");
  assert.equal(sceneIsActive(true, "visible"), true);
  assert.equal(sceneIsActive(true, "hidden"), false);
  assert.equal(sceneIsActive(false, "visible"), false);

  let callback; let disconnected = false;
  class FakeObserver { constructor(cb) { callback = cb; } observe() {} disconnect() { disconnected = true; } }
  const attrs = new Set();
  const element = { toggleAttribute: (n, on) => (on ? attrs.add(n) : attrs.delete(n)) };
  const listeners = {};
  const doc = { visibilityState: "visible", addEventListener: (t, f) => { listeners[t] = f; }, removeEventListener: (t) => { delete listeners[t]; } };
  const stop = observeSceneInView(element, doc, FakeObserver);

  // two batched entries: the older says visible, the latest says hidden -> latest wins
  callback([{ isIntersecting: true }, { isIntersecting: false }]);
  assert.equal(attrs.has("data-in-view"), false);
  callback([{ isIntersecting: false }, { isIntersecting: true }]);
  assert.equal(attrs.has("data-in-view"), true);
  callback([]); // empty batch is ignored
  assert.equal(attrs.has("data-in-view"), true);
  doc.visibilityState = "hidden"; listeners.visibilitychange();
  assert.equal(attrs.has("data-in-view"), false);
  doc.visibilityState = "visible"; listeners.visibilitychange();
  assert.equal(attrs.has("data-in-view"), true);
  stop();
  assert.equal(disconnected, true);
  assert.equal(listeners.visibilitychange, undefined);
  assert.equal(typeof observeSceneInView(element, doc, undefined), "function");
});
