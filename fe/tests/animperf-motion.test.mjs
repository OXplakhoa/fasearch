// Lane animperf: signature motions stay gated (reduced motion, html[data-motion=off]),
// rest in their visible end state, and only use composite-friendly properties.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (p) => fs.readFileSync(new URL(`../src/${p}`, import.meta.url), "utf8");
const HERO_CSS = read("components/home/hero-carousel.css");
const HERO_TSX = read("components/home/hero-carousel.tsx");
const HOME_AI_CSS = read("components/home/home-ai-search.css");
const AI_CSS = read("components/ai/ai-search-shared.css");
const HEADER_CSS = read("components/storefront/customer-header.css");
const THEME_TSX = read("components/storefront/customer-theme-menu.tsx");
const FLY_TS = read("lib/fly-to-cart.ts");

/** Body of the first `@media (prefers-reduced-motion: no-preference) {…}` after `from`. */
function noPrefBlock(css, from = 0) {
  const start = css.indexOf("@media (prefers-reduced-motion: no-preference)", from);
  assert.ok(start >= 0, "no-preference block missing");
  let depth = 0;
  for (let i = css.indexOf("{", start); i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}" && --depth === 0) return css.slice(start, i + 1);
  }
  throw new Error("unbalanced");
}

const keyframeBody = (css, name) => {
  const start = css.indexOf(`@keyframes ${name}`);
  assert.ok(start >= 0, `@keyframes ${name} missing`);
  let depth = 0;
  for (let i = css.indexOf("{", start); i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}" && --depth === 0) return css.slice(start, i + 1);
  }
  throw new Error("unbalanced");
};

test("hero signature entrance is gated by reduced motion and the motion toggle", () => {
  const sigStart = HERO_CSS.indexOf("Signature entrance");
  assert.ok(sigStart > 0);
  const block = noPrefBlock(HERO_CSS, sigStart);
  for (const name of ["hm-sig-wipe", "hm-sig-mask", "hm-sig-rise", "hm-sig-settle", "hm-sig-snap", "hm-sig-sweep"]) {
    assert.match(block, new RegExp(`\\.hmCarousel\\[data-motion="on"\\][^{]*\\{[^}]*${name}`), `${name} gated`);
  }
  assert.match(HERO_CSS, /html\[data-motion="off"\] \.hmCarousel :is\([^)]*\.hmFinder[^)]*\)[\s\S]*?animation: none !important/);
  // Only slide 1 carries the finder, decorative only.
  assert.match(HERO_TSX, /slide\.id === "photo"[\s\S]{0,200}className="hmFinder" aria-hidden="true"/);
});

test("hero signature never hides content at rest and animates only cheap properties", () => {
  const restStart = HERO_CSS.indexOf(".hmCarousel .hmFinder {");
  const rest = HERO_CSS.slice(restStart, HERO_CSS.indexOf("}", restStart));
  assert.doesNotMatch(rest, /opacity:\s*0[;\s]/);
  for (const name of ["hm-sig-wipe", "hm-sig-mask", "hm-sig-rise", "hm-sig-settle", "hm-sig-snap", "hm-sig-sweep", "hm-hero-lift", "hm-hero-drift"]) {
    const body = keyframeBody(HERO_CSS, name);
    const props = [...body.matchAll(/([a-z-]+)\s*:/g)].map((m) => m[1]);
    for (const prop of props) assert.ok(["opacity", "transform", "clip-path", "translate"].includes(prop), `${name} animates ${prop}`);
  }
  // Entrance fills backwards only: no permanent clip/transform left behind.
  for (const line of HERO_CSS.match(/animation: hm-sig-(?:wipe|mask|rise|settle|snap)[^;]*;/g) ?? []) assert.match(line, /backwards/);
});

test("scroll-linked hand-off is progressive enhancement behind @supports", () => {
  assert.match(HERO_CSS, /@supports \(animation-timeline: scroll\(\)\)\s*\{\s*@media \(prefers-reduced-motion: no-preference\)/);
  assert.match(HOME_AI_CSS, /@supports \(animation-timeline: view\(\)\)\s*\{\s*@media \(prefers-reduced-motion: no-preference\)/);
  assert.match(HOME_AI_CSS, /html\[data-motion="off"\] \.hmAi :is\(\.hmAiStage, \.hmAiStarters, \.hmAiMotif\)\s*\{\s*animation: none !important/);
});

test("AI scan loop and ranked reveal are gated; the rank lock rests invisible", () => {
  const sig = AI_CSS.indexOf("Signature (animperf)");
  assert.ok(sig > 0);
  const block = noPrefBlock(AI_CSS, sig);
  for (const name of ["ai-vf-lock", "ai-scan-sweep", "ai-rank-lead", "ai-vf-snap", "ai-vf-release"]) {
    assert.match(block, new RegExp(name), `${name} inside no-preference`);
  }
  assert.match(block, /html:not\(\[data-motion="off"\]\) \.ai-scan-line/);
  const lockStart = AI_CSS.indexOf("\n.ai-rank-lock {\n  position");
  const lock = AI_CSS.slice(lockStart, AI_CSS.indexOf("}", lockStart));
  assert.match(lock, /opacity: 0/);
  assert.match(lock, /grid-area: 1 \/ 1 \/ 2 \/ 2/);
  assert.match(lock, /pointer-events: none/);
});

test("fly-to-cart skips reduced motion, motion off and hidden tabs; header lands the bump", () => {
  assert.match(FLY_TS, /data-motion"\) === "off"\) return false/);
  assert.match(FLY_TS, /prefers-reduced-motion: reduce\)"\)\.matches\) return false/);
  assert.match(FLY_TS, /visibilityState === "hidden"\) return false/);
  assert.doesNotMatch(FLY_TS, /setState\(|requestAnimationFrame\(/);
  assert.match(HEADER_CSS, /\.chCart\[data-flight\] \.chCartCount\[data-bump\]\s*\{[^}]*animation-delay: var\(--fa-land, 0ms\)/);
});

test("theme toggle reveal falls back to an instant switch", () => {
  assert.match(THEME_TSX, /if \(!doc\.startViewTransition \|\| motionReduced\(root\)\) \{ apply\(\); return; \}/);
  assert.match(THEME_TSX, /if \(root\.getAttribute\("data-motion"\) === "off"\) return true;/);
  assert.match(THEME_TSX, /prefers-reduced-motion: reduce\)"\)\.matches; \} catch \{ return true; \}/);
  // Reduced/off swap runs one frame without transitions (global 0.01ms rule otherwise
  // turns the default `transition: all` of every element into a live transition).
  assert.match(HEADER_CSS, /html\.fa-theme-swap\.fa-theme-swap \*[\s\S]*?transition: none !important/);
  assert.match(HEADER_CSS, /html\.fa-theme-vt::view-transition-new\(root\)/);
});

test("no permanent will-change in the new signature CSS", () => {
  const sigCss = HERO_CSS.slice(HERO_CSS.indexOf("Signature entrance")) + AI_CSS.slice(AI_CSS.indexOf("Signature (animperf)"));
  assert.doesNotMatch(sigCss, /will-change/);
});

// polish5 (REVIEW-ANIMPERF fixes)
const DETAIL_TSX = read("app/san-pham/[id]/detail-view.tsx");

test("P3-1: only the newest View Transition may clear fa-theme-vt", () => {
  assert.match(THEME_TSX, /let vtToken = 0/);
  assert.match(THEME_TSX, /const mine = \+\+vtToken/);
  assert.match(THEME_TSX, /finished\.finally\(\(\) => \{ if \(mine === vtToken\) root\.classList\.remove\("fa-theme-vt"\)/);
});

test("P3-2 + P2-1: flight fires only after a successful non-buy add", () => {
  assert.match(DETAIL_TSX, /if \(added && !buy\) launchCartFlight\(origin\)/);
  const server = DETAIL_TSX.indexOf("await addCustomerCartItem(sku, cappedQty)");
  const call = DETAIL_TSX.indexOf("if (!reuse && !buy) launchCartFlight(origin)");
  assert.ok(server > 0 && call > server, "server-add flight must come after the awaited add");
});

test("P3-3: rank-lock animation is not gated on aria-busy (no replay), hidden while busy", () => {
  assert.doesNotMatch(AI_CSS, /\.ai-ranked:not\(\[aria-busy="true"\]\) > \.ai-rank-lock/);
  assert.match(AI_CSS, /\.ai-ranked\[aria-busy="true"\] > \.ai-rank-lock\s*\{\s*visibility: hidden/);
});

test("P3-4/5: tablet finder clears the copy column; title mask starts fully clipped", () => {
  assert.match(HERO_CSS, /left: max\(calc\(min\(50cqw, 480px\) \+ 36px\)/);
  assert.match(HERO_CSS, /from \{ transform: translate3d\(0, 1\.05em, 0\); clip-path: inset\(0\.4em /);
});
