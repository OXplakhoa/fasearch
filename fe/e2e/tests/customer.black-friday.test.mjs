import assert from "node:assert/strict";
import { test } from "node:test";
import { launch, shotDir } from "../lib/browser.mjs";
import { cfg } from "../lib/config.mjs";
import { suite } from "../lib/suite.mjs";

const widths = [320, 390, 480, 481, 520, 560, 561, 768, 845, 900, 901, 1440];
const shotWidths = [390, 520, 768, 1440];

async function mockLiveSale(context) {
  const now = Date.now();
  const day = 86400000;
  const campaign = {
    id: 1,
    slug: "black-friday-layout-test",
    name: "Black Friday",
    status: "LIVE",
    startsAt: new Date(now - 7.1 * day).toISOString(),
    endsAt: new Date(now + 2.9 * day).toISOString(),
    maxPercent: 50,
    productCount: 3,
  };
  const content = ["knit", "leather", "fleece"].map((material, index) => ({
    id: index + 1,
    productName: material,
    imageUrl: `/home/material-${material}.webp`,
    price: 720000,
    salePrice: 360000 + index * 40000,
  }));

  await context.route("**/api/catalog/sale-campaigns**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    let result = campaign;
    if (path.endsWith("/sale-campaigns")) result = [campaign];
    if (path.endsWith("/products")) result = { content, totalElements: content.length };
    await route.fulfill({ json: { success: true, result } });
  });
  await context.route("**/api/customer-auth/me", (route) => route.fulfill({ status: 401, json: { success: false } }));
}

async function heroGeometry(page) {
  return page.locator(".bfHero").evaluate((hero) => {
    const elements = {
      cloud: hero.querySelector(".bfSkyCloud--a"),
      moon: hero.querySelector(".bfSkyMoon"),
      kicker: hero.querySelector(".bfKicker"),
      K: hero.querySelector(".bfWmBlack .bfLt:last-child"),
      bubble: hero.querySelector(".bfBubble"),
    };
    const hidden = Object.entries(elements).flatMap(([name, element]) => (
      element?.getClientRects().length && getComputedStyle(element).visibility === "visible" ? [] : [`${name} is hidden`]
    ));
    const animations = hero.getAnimations({ subtree: true });
    function seek(name, fraction, target) {
      const animation = animations.find((effect) => effect.animationName === name && (!target || effect.effect.target === target));
      if (!animation) throw new Error(`Expected active animation ${name}`);
      const { delay, duration } = animation.effect.getTiming();
      animation.pause();
      animation.currentTime = delay + duration * fraction;
    }

    seek("bf-slide", 1);
    seek("bf-pop", 1);
    for (const animation of animations) {
      if (animation.animationName === "bf-slot") animation.finish();
    }
    if (hidden.length) return hidden;

    function snapshot(peak) {
      seek("bf-drift", peak ? 1 : 0);
      seek("bf-moon-drift", peak ? 0 : 1);
      seek("bf-moon-bob", peak ? 0 : 0.5);
      seek("bf-bubble-hop", peak ? 0.04 : 0);
      seek("bf-wave-b", peak ? 0.10 : 0, elements.K);
      return Object.fromEntries(Object.entries(elements).map(([name, element]) => [name, element.getBoundingClientRect()]));
    }

    // Use both ends of each motion to cover the full swept area, including steps between the ends.
    const start = snapshot(false);
    const end = snapshot(true);
    const kickerRects = Array.from(elements.kicker.children, (child) => {
      if (child.childNodes.length !== 1 || child.firstChild.nodeType !== Node.TEXT_NODE) return [child.getBoundingClientRect()];
      const text = document.createRange();
      text.selectNodeContents(child);
      return [...text.getClientRects()];
    }).flat();
    const boxes = Object.keys(elements).map((name) => [name, name === "kicker" ? kickerRects : [{
      left: Math.min(start[name].left, end[name].left),
      right: Math.max(start[name].right, end[name].right),
      top: Math.min(start[name].top, end[name].top),
      bottom: Math.max(start[name].bottom, end[name].bottom),
    }]]);
    const frame = hero.getBoundingClientRect();
    const inside = (rect) => rect.left >= frame.left && rect.right <= frame.right && rect.top >= frame.top && rect.bottom <= frame.bottom;
    const overlap = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    const problems = [];
    const progress = elements.kicker.querySelector(".bfProgress").getBoundingClientRect();
    const percent = elements.kicker.querySelector(".bfKickerPct").getBoundingClientRect();
    if (innerWidth > 480 && innerWidth <= 560 && (progress.bottom <= percent.top || percent.bottom <= progress.top)) {
      problems.push("percent wraps away from progress bar");
    }
    for (const [i, [name, rects]] of boxes.entries()) {
      if (!rects.every(inside)) problems.push(`${name} clips`);
      for (const [other, otherRects] of boxes.slice(i + 1)) {
        if (rects.some((rect) => otherRects.some((otherRect) => overlap(rect, otherRect)))) problems.push(`${name} overlaps ${other}`);
      }
    }
    return problems;
  });
}

suite("customer", "Black Friday layout", () => {
  test("hero artwork clears the text and frame with motion enabled, and the header fits", { timeout: 120000 }, async (t) => {
    const browser = await launch();
    t.after(() => browser.close());
    const shots = cfg.keepShots ? shotDir("black-friday-layout") : null;

    for (const [lang, theme] of [["vi", "light"], ["en", "dark"]]) {
      const context = await browser.newContext({ colorScheme: theme, reducedMotion: "no-preference" });
      await context.addCookies([{ name: "fa-lang", value: lang, url: cfg.baseUrl }]);
      await context.addInitScript(() => localStorage.setItem("fa-motion", "on"));
      await mockLiveSale(context);
      const page = await context.newPage();
      await page.clock.setFixedTime(Date.now());
      await page.goto(`${cfg.baseUrl}/black-friday`);
      await page.locator(".bfHero[data-state=LIVE] .bfKickerPct").waitFor();
      await page.evaluate(() => document.fonts.ready.then(() => true));
      if (shots) {
        await page.locator(".bfInv img").evaluateAll(async (images) => {
          for (const img of images) img.loading = "eager";
          await Promise.all(images.map((img) => img.decode()));
        });
      }

      await t.test(`${lang} countdown reserves room for its labels`, async () => {
        const { empty, populated } = await page.locator(".bfHero .bfCountLabel").first().evaluate((label) => {
          const populated = label.getBoundingClientRect().height;
          const text = label.firstChild;
          const value = text.data;
          text.data = " ";
          const empty = label.getBoundingClientRect().height;
          text.data = value;
          return { empty, populated };
        });
        assert.ok(populated > 0);
        assert.equal(empty, populated);
      });

      for (const width of widths) {
        await page.setViewportSize({ width, height: width <= 480 ? 844 : 900 });
        const problems = await heroGeometry(page);
        if (shots && shotWidths.includes(width)) {
          await page.screenshot({ path: shots.SHOT(`hero-${width}-${lang}-${theme}.png`), style: "nextjs-portal { display: none; }" });
        }
        await t.test(`${width}px ${lang} ${theme} hero`, async () => {
          assert.deepEqual(problems, []);
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "page scrolls horizontally");
        });
      }

      await page.setViewportSize({ width: 1200, height: 900 });
      const dot = page.locator(".chNavRight .chOffersDot");
      await dot.waitFor();
      if (shots) await page.locator(".chHeader").screenshot({ path: shots.SHOT(`header-1200-${lang}-${theme}.png`) });
      await t.test(`${lang} desktop offers indicator has a full nav gap`, async () => {
        const { gap, space } = await dot.evaluate((indicator) => ({
          gap: Number.parseFloat(getComputedStyle(indicator.closest(".chNavRight")).columnGap),
          space: indicator.closest("a").nextElementSibling.getBoundingClientRect().left - indicator.getBoundingClientRect().right,
        }));
        assert.ok(space >= gap - 0.5, `space after live dot is ${space}px, expected ${gap}px`);
      });

      const cartLabel = page.locator(".chCart .chStable > .chCartInner .chCartLabel");
      await page.setViewportSize({ width: 581, height: 900 });
      await t.test(`${lang} cart label appears above 580px`, async () => assert.ok(await cartLabel.isVisible()));
      await page.setViewportSize({ width: 580, height: 900 });
      await t.test(`${lang} cart label is hidden at 580px`, async () => assert.equal(await cartLabel.isVisible(), false));
      await page.setViewportSize({ width: 520, height: 900 });
      await t.test(`${lang} theme control clears the wordmark at 520px`, async () => {
        const brand = await page.locator(".chHeader .chBrand").boundingBox();
        const themeControl = await page.locator(".chHeader .chThemeCompact").boundingBox();
        assert.ok(themeControl.x > brand.x + brand.width, "theme control touches the wordmark");
      });
      await context.close();
    }
  });
});
