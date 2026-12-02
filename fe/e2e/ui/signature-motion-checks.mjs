// Runtime coverage for the animperf signatures (review P2-1): fly-to-cart gating and the theme View Transition.
import assert from "node:assert/strict";

export async function runSignatureMotionChecks({ browser, base, check }) {
  const rec = check;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function ctx(opts = {}) {
    const c = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: opts.reduced ? "reduce" : "no-preference" });
    if (opts.off) await c.addInitScript(() => localStorage.setItem("fa-motion", "off"));
    // Count every flight node ever attached (survives navigation via sessionStorage).
    await c.addInitScript(() => {
      const bump = () => sessionStorage.setItem("fa-flights", String(Number(sessionStorage.getItem("fa-flights") || 0) + 1));
      new MutationObserver((records) => {
        for (const r of records) for (const n of r.addedNodes) if (n.classList?.contains("fa-cart-flight")) bump();
      }).observe(document, { childList: true, subtree: true });
      window.__vt = 0;
      const orig = document.startViewTransition?.bind(document);
      if (orig) document.startViewTransition = (cb) => { window.__vt += 1; return orig(cb); };
    });
    return c;
  }
  const flights = (p) => p.evaluate(() => Number(sessionStorage.getItem("fa-flights") || 0));

  const catalog = await (await fetch(base + "/api/catalog/products?size=12")).json();
  let productId;
  for (const { id } of catalog.result.content) {
    const detail = await (await fetch(base + `/api/catalog/products/${id}`)).json();
    const v = detail.result.variants;
    if (v.length === 1 && v[0].availableStock >= 3) { productId = id; break; }
  }
  assert.ok(productId, "needs a single-SKU in-stock product");

  async function addFlights(opts, selector = ".cat-outline") {
    const c = await ctx(opts); const p = await c.newPage();
    await p.goto(base + `/san-pham/${productId}`, { waitUntil: "networkidle" });
    await p.evaluate(() => sessionStorage.setItem("fa-flights", "0"));
    await p.click(selector);
    await sleep(300);
    const during = await flights(p);
    await sleep(1000);
    const left = await p.locator(".fa-cart-flight").count();
    const n = await flights(p);
    await c.close();
    return { during, left, n };
  }

  const on = await addFlights({});
  rec("fly-to-cart: exactly one flight, removed after landing", on.n === 1 && on.left === 0, JSON.stringify(on));
  const reduced = await addFlights({ reduced: true });
  rec("fly-to-cart: none under reduced motion", reduced.n === 0, JSON.stringify(reduced));
  const off = await addFlights({ off: true });
  rec("fly-to-cart: none with Motion Off", off.n === 0, JSON.stringify(off));
  const buy = await addFlights({}, ".cat-buy-now");
  rec("fly-to-cart: Mua ngay does not fly", buy.n === 0, JSON.stringify(buy));

  async function themeCalls(opts, clicks, gap) {
    const c = await ctx(opts); const p = await c.newPage();
    await p.goto(base + "/", { waitUntil: "networkidle" });
    for (let i = 0; i < clicks; i++) { await p.locator(".chThemeBtn:visible").first().click(); if (gap) await sleep(gap); }
    const early = await p.evaluate(() => document.documentElement.classList.contains("fa-theme-vt"));
    await sleep(1500);
    const r = await p.evaluate(() => ({ vt: window.__vt, cls: document.documentElement.classList.contains("fa-theme-vt") }));
    await c.close();
    return { ...r, early };
  }
  const t1 = await themeCalls({}, 1, 0);
  rec("theme: View Transition used with motion on, class cleaned up", t1.vt === 1 && !t1.cls, JSON.stringify(t1));
  const t2 = await themeCalls({ reduced: true }, 1, 0);
  rec("theme: no View Transition under reduced motion", t2.vt === 0 && !t2.cls, JSON.stringify(t2));
  const t3 = await themeCalls({ off: true }, 1, 0);
  rec("theme: no View Transition with Motion Off", t3.vt === 0, JSON.stringify(t3));
  const t4 = await themeCalls({}, 2, 120);
  rec("theme: double click leaves no stuck fa-theme-vt", !t4.cls, JSON.stringify(t4));
}
