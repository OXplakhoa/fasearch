import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { animationProgress, animationStep, easeOutQuart, frameValue, shouldAnimateNumber } from "../src/components/ui/animated-number-math.ts";

test("progress is clamped so an early rAF timestamp never goes negative", () => {
  assert.equal(animationProgress(992, 1000), 0);
  assert.equal(animationProgress(1210, 1000), 0.5);
  assert.equal(animationProgress(5000, 1000), 1);
  assert.equal(easeOutQuart(-0.02), 0);
  assert.equal(easeOutQuart(2), 1);
});

test("money never dips below its start/end range while ticking", () => {
  for (let p = -0.2; p <= 1.2; p += 0.05) {
    const up = frameValue(0, 1_020_000, p);
    assert.ok(up >= 0 && up <= 1_020_000, `up ${p} -> ${up}`);
    const down = frameValue(2_040_000, 1_020_000, p);
    assert.ok(down >= 1_020_000 && down <= 2_040_000, `down ${p} -> ${down}`);
  }
  assert.equal(frameValue(0, 1_020_000, 1), 1_020_000);
});

test("step is 1000 only when both ends are round thousands", () => {
  assert.equal(animationStep(1000, 3000), 1000);
  assert.equal(animationStep(1000, 3250), 1);
});

test("non-finite or equal values do not animate", () => {
  assert.equal(shouldAnimateNumber(0, 5), true);
  assert.equal(shouldAnimateNumber(5, 5), false);
  assert.equal(shouldAnimateNumber(NaN, 5), false);
  assert.equal(shouldAnimateNumber(5, Infinity), false);
});

test("cart badge bump resets on auth transitions and ends on animation end", () => {
  const src = fs.readFileSync(new URL("../src/components/storefront/customer-header.tsx", import.meta.url), "utf8");
  assert.match(src, /if \(!ready\) \{[\s\S]*?setSeen\(null\)/);
  assert.match(src, /onAnimationEnd=\{[\s\S]*?ch-cart-flash[\s\S]*?setBump\(0\)/);
});

test("press scale has reduced-motion and motion-off fallbacks", () => {
  const css = fs.readFileSync(new URL("../src/components/ui/motion.css", import.meta.url), "utf8");
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*:is\(\.authPage, \.acctPage\) \.auth-button:not\(:disabled\):active,\s*\.commercePage \.co-btn:not\(:disabled\):active \{ transform: none/);
  assert.match(css, /html\[data-motion="off"\] :is\(\.authPage, \.acctPage\) \.auth-button/);
  assert.match(css, /var\(--st-brand-hover/);
  const auth = fs.readFileSync(new URL("../src/components/customer-auth/auth.css", import.meta.url), "utf8");
  assert.doesNotMatch(auth, /\.acctPage \.auth-button\.is-primary:hover \{ background: var\(--st-brand-text\)/);
});

test("desktop header columns keep a min-content floor so clusters never overlap the logo", () => {
  const css = fs.readFileSync(new URL("../src/components/storefront/customer-header.css", import.meta.url), "utf8");
  assert.match(css, /@media \(min-width: 1200px\) \{\s*\.chHeader \.chLeft, \.chHeader \.chRight \{ min-width: min-content/);
  assert.doesNotMatch(css, /grid-template-columns: minmax\(0, 1fr\) auto minmax\(0, 1fr\)/);
});
