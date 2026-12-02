// [customer:write] "Mua ngay" on the PDP. Buy now is a one-shot checkout scope
// (/thanh-toan?mua-ngay=<sku>): it checks out only that SKU, never rewrites the saved
// cart selection, fails closed when the SKU is missing, respects the stock cap, and a
// double-click adds once. Covers signed-in, guest (sticky bar → sign-in) and demo.
// Writes cart rows only (never creates an order). Clean-up empties the cart afterwards.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { cfg } from "../lib/config.mjs";
import { suite } from "../lib/suite.mjs";
import { launch, loginContext } from "../lib/browser.mjs";
import { requireCreds, hasCreds } from "../lib/fixtures.mjs";
import { step } from "../lib/steps.mjs";

const PRODUCT = Number(process.env.E2E_BUY_NOW_PRODUCT || 3127);
const SEL_KEY = "fasearch-cart-sel-v1";
const GUEST_CART = "fasearch-cart-v1";
const DEMO_CART = "fasearch-demo-cart-v1";
const DEMO_SEL = "fasearch-demo-cart-sel-v1";
const readLS = (page, k) => page.evaluate((key) => { try { return JSON.parse(localStorage.getItem(key) || "null"); } catch { return null; } }, k);
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

suite("customer", "PDP Mua ngay", () => {
  let browser;
  let v;
  before(async () => {
    browser = await launch();
    const probe = await browser.newContext();
    const pj = await (await probe.request.get(`${cfg.baseUrl}/api/catalog/products/${PRODUCT}`)).json();
    await probe.close();
    const all = (pj?.result?.variants ?? []).filter((x) => x.skuId && x.size);
    const roomy = all.filter((x) => x.availableStock >= 5);
    const low = all.find((x) => x.availableStock >= 1 && x.availableStock <= 3);
    v = roomy.length >= 2 ? { target: roomy[0], other: roomy[1], low } : null;
  });
  after(async () => { await browser?.close(); });

  async function pickSize(page, size) {
    await page.waitForSelector(".cat-option-chip", { timeout: 10000 });
    // Low-stock chips are labelled "<size>, sắp hết": match the size prefix exactly.
    await page.locator(`.cat-option-chip[aria-label="${size}"], .cat-option-chip[aria-label^="${size},"]`).first().click();
    await page.waitForSelector(".cat-buy-actions .cat-primary:not([disabled])", { timeout: 8000 });
  }
  const lines = (page) => page.locator(".co-line").count();
  const checkoutUrl = (sku) => new RegExp(`/thanh-toan\\?mua-ngay=${sku}$`);

  test("signed in: double-click Mua ngay → checkout of only that SKU; saved selection and other line untouched (write)", { timeout: 240000 }, async (t) => {
    if (!v) return t.skip(`product ${PRODUCT} needs two sizes with stock ≥ 5`);
    const { c, req } = await loginContext(browser, "CUSTOMER");
    const page = await c.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e?.message ?? e)));
    const quoteBodies = [];
    page.on("request", (r) => { const b = r.postData(); if (r.method() === "POST" && b && b.includes("selectedSkuIds")) quoteBodies.push(b); });
    try {
      await step(t, "cart starts with one other line, selected", async () => {
        await req("/api/customer-commerce/cart", "DELETE", {});
        const r = await req("/api/customer-commerce/cart/items", "POST", { skuId: v.other.skuId, quantity: 1 });
        assert.ok([200, 201].includes(r.http), `seed HTTP ${r.http}`);
        await c.addInitScript(([k, sku]) => { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.setItem(k, JSON.stringify({ selected: [sku], known: [sku] })); } }, [SEL_KEY, v.other.skuId]);
      });
      await page.goto(`${cfg.baseUrl}/san-pham/${PRODUCT}`);
      await page.waitForSelector("h1");
      await step(t, "Add to cart (outline) then Buy now (primary), same order as the sticky bar", async () => {
        const labels = await page.locator(".cat-buy-actions .cat-button").allInnerTexts();
        assert.match(labels[0], /Thêm vào giỏ/);
        assert.match(labels[1], /Mua ngay/);
      });
      await step(t, "without a size Buy now nudges instead of navigating", async () => {
        await page.locator(".cat-buy-actions .cat-primary").click();
        await page.waitForTimeout(400);
        assert.match(new URL(page.url()).pathname, new RegExp(`/san-pham/${PRODUCT}$`));
      });
      await step(t, "double-click Mua ngay lands on the scoped checkout", async () => {
        await pickSize(page, v.target.size);
        await Promise.all([
          page.waitForURL(checkoutUrl(v.target.skuId), { timeout: 15000 }),
          page.locator(".cat-buy-actions .cat-primary").dblclick(),
        ]);
      });
      await step(t, "checkout shows exactly one line and quotes only that SKU", async () => {
        await page.waitForSelector(".co-line", { timeout: 15000 });
        assert.equal(await lines(page), 1);
        await page.waitForTimeout(1200);
        const sent = quoteBodies.map((b) => JSON.parse(b).selectedSkuIds).filter(Boolean);
        assert.ok(sent.length > 0, "checkout quoted the selection");
        for (const ids of sent) assert.deepEqual(ids, [v.target.skuId]);
      });
      await step(t, "double-click added once; the other line is still in the cart", async () => {
        const cart = await req("/api/customer-commerce/cart");
        const items = cart.data?.items ?? [];
        assert.deepEqual(items.map((i) => i.skuId).sort(), [v.other.skuId, v.target.skuId].sort());
        assert.equal(items.find((i) => i.skuId === v.target.skuId)?.quantity, 1);
      });
      await step(t, "the saved cart selection was not rewritten", async () => {
        const sel = await readLS(page, SEL_KEY);
        assert.ok(sel?.selected?.includes(v.other.skuId), `other still selected: ${JSON.stringify(sel)}`);
      });
      await step(t, "abandon → cart still has the other line selected", async () => {
        await page.goto(`${cfg.baseUrl}/gio-hang`);
        await page.waitForSelector(".cart-select-all-label", { timeout: 15000 });
        await page.waitForTimeout(800);
        const sel = await readLS(page, SEL_KEY);
        assert.ok(sel?.selected?.includes(v.other.skuId), `other still selected: ${JSON.stringify(sel)}`);
        assert.equal(await page.evaluate(() => sessionStorage.getItem("fasearch-buy-now-v2")), null);
      });
      await step(t, "a plain checkout link is not hijacked by Buy now", async () => {
        await page.goto(`${cfg.baseUrl}/thanh-toan?voucher=NOPE`);
        await page.waitForSelector(".co-line", { timeout: 15000 });
        assert.ok(await lines(page) >= 2, "both selected lines are shown");
      });
      await step(t, "no uncaught page errors", async () => { assert.deepEqual(errors, []); });
    } finally {
      await req("/api/customer-commerce/cart", "DELETE", {});
      await c.close();
    }
  });

  test("signed in: Mua ngay when the cart already holds all stock adds nothing (write)", { timeout: 180000 }, async (t) => {
    if (!v?.low) return t.skip(`product ${PRODUCT} needs a size with stock 1–3`);
    const { c, req } = await loginContext(browser, "CUSTOMER");
    const page = await c.newPage();
    try {
      await req("/api/customer-commerce/cart", "DELETE", {});
      const r = await req("/api/customer-commerce/cart/items", "POST", { skuId: v.low.skuId, quantity: v.low.availableStock });
      assert.ok([200, 201].includes(r.http), `seed HTTP ${r.http}`);
      await page.goto(`${cfg.baseUrl}/san-pham/${PRODUCT}`);
      await page.waitForSelector("h1");
      await pickSize(page, v.low.size);
      await step(t, "Add to cart is locked, Buy now goes to the scoped checkout", async () => {
        assert.equal(await page.locator(".cat-buy-actions .cat-outline").isDisabled(), true);
        await Promise.all([
          page.waitForURL(checkoutUrl(v.low.skuId), { timeout: 15000 }),
          page.locator(".cat-buy-actions .cat-primary").click(),
        ]);
        await page.waitForSelector(".co-line", { timeout: 15000 });
        assert.equal(await lines(page), 1);
      });
      await step(t, "quantity stayed at available stock", async () => {
        const cart = await req("/api/customer-commerce/cart");
        assert.equal(cart.data?.items?.find((i) => i.skuId === v.low.skuId)?.quantity, v.low.availableStock);
      });
      await step(t, "checkout says the order holds the cart's quantity, not the 1 picked", async () => {
        const notice = page.getByTestId("buy-now-qty-notice");
        if (v.low.availableStock === 1) {
          assert.equal(await notice.count(), 0);
        } else {
          await notice.waitFor({ timeout: 10000 });
          const text = await notice.innerText();
          assert.ok(text.includes(String(v.low.availableStock)) && text.includes("1"), text);
        }
      });
    } finally {
      await req("/api/customer-commerce/cart", "DELETE", {});
      await c.close();
    }
  });

  test("signed in: Buy-now SKU missing from the cart fails closed (write)", { timeout: 120000 }, async (t) => {
    if (!v) return t.skip(`product ${PRODUCT} needs two sizes with stock ≥ 5`);
    const { c, req } = await loginContext(browser, "CUSTOMER");
    const page = await c.newPage();
    try {
      await req("/api/customer-commerce/cart", "DELETE", {});
      await req("/api/customer-commerce/cart/items", "POST", { skuId: v.other.skuId, quantity: 1 });
      await page.goto(`${cfg.baseUrl}/thanh-toan?mua-ngay=${v.target.skuId}`);
      await step(t, "alert shown, no other line offered for checkout", async () => {
        await page.getByRole("alert").filter({ hasText: "Không mua ngay được" }).waitFor({ timeout: 15000 });
        assert.equal(await lines(page), 0);
        assert.equal(await page.locator("form button[type=submit]").count(), 0);
      });
    } finally {
      await req("/api/customer-commerce/cart", "DELETE", {});
      await c.close();
    }
  });

  test("guest 390: sticky-bar Mua ngay → sign-in → checkout of only that SKU (write)", { timeout: 240000 }, async (t) => {
    if (!v) return t.skip(`product ${PRODUCT} needs two sizes with stock ≥ 5`);
    let creds;
    try { creds = requireCreds("CUSTOMER"); } catch (e) { return t.skip(`no CUSTOMER fixture: ${e.message}`); }
    const seeded = await loginContext(browser, "CUSTOMER");
    await seeded.req("/api/customer-commerce/cart", "DELETE", {});
    await seeded.req("/api/customer-commerce/cart/items", "POST", { skuId: v.other.skuId, quantity: 1 });
    await seeded.c.close();

    const c = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
    const page = await c.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e?.message ?? e)));
    try {
      await page.goto(`${cfg.baseUrl}/san-pham/${PRODUCT}`);
      await page.waitForSelector("h1");
      await pickSize(page, v.target.size);
      await step(t, "sticky bar Mua ngay sends the guest to sign-in with the scoped return", async () => {
        await page.evaluate(() => {
          const b = document.querySelector(".cat-buy-actions .cat-outline");
          window.scrollTo(0, window.scrollY + b.getBoundingClientRect().bottom + 120);
        });
        await page.waitForSelector(".cat-buybar.is-on", { timeout: 8000 });
        await Promise.all([
          page.waitForURL(new RegExp(`/dang-nhap\\?next=${esc(encodeURIComponent(`/thanh-toan?mua-ngay=${v.target.skuId}`))}`), { timeout: 15000 }),
          page.locator(".cat-buybar .cat-primary").click(),
        ]);
      });
      await step(t, "after sign-in checkout shows only the bought SKU; account cart keeps both", async () => {
        await page.fill("#login-username", creds.username);
        await page.fill("#login-password", creds.password);
        await Promise.all([
          page.waitForURL(checkoutUrl(v.target.skuId), { timeout: 20000 }),
          page.locator("form button[type=submit]").first().click(),
        ]);
        await page.waitForSelector(".co-line", { timeout: 20000 });
        assert.equal(await lines(page), 1);
        const check = await loginContext(browser, "CUSTOMER");
        const cart = await check.req("/api/customer-commerce/cart");
        await check.c.close();
        assert.deepEqual((cart.data?.items ?? []).map((i) => i.skuId).sort(), [v.other.skuId, v.target.skuId].sort());
      });
      await step(t, "no uncaught page errors", async () => { assert.deepEqual(errors, []); });
    } finally {
      const clean = await loginContext(browser, "CUSTOMER");
      await clean.req("/api/customer-commerce/cart", "DELETE", {});
      await clean.c.close();
      await c.close();
    }
  });

  test("guest: Mua ngay never pushes the local cart past stock", { timeout: 120000 }, async (t) => {
    if (!v?.low) return t.skip(`product ${PRODUCT} needs a size with stock 1–3`);
    const c = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await c.addInitScript(([k, line]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify([line])); },
      [GUEST_CART, { id: PRODUCT, name: "x", price: 1, qty: v.low.availableStock, skuId: v.low.skuId, size: v.low.size }]);
    const page = await c.newPage();
    try {
      await page.goto(`${cfg.baseUrl}/san-pham/${PRODUCT}`);
      await page.waitForSelector("h1");
      await pickSize(page, v.low.size);
      await Promise.all([
        page.waitForURL(/\/dang-nhap\?next=/, { timeout: 15000 }),
        page.locator(".cat-buy-actions .cat-primary").click(),
      ]);
      const cart = await readLS(page, GUEST_CART);
      assert.equal(cart.find((l) => l.skuId === v.low.skuId)?.qty, v.low.availableStock);
    } finally {
      await c.close();
    }
  });

  test("demo account: Mua ngay with quantity 2 checks out only that line; demo selection untouched", { timeout: 180000 }, async (t) => {
    if (!v) return t.skip(`product ${PRODUCT} needs two sizes with stock ≥ 5`);
    if (!hasCreds("DEMO")) return t.skip("no DEMO fixture (demo.json)");
    const f = requireCreds("DEMO");
    const base = cfg.baseUrl;
    const c = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await c.addCookies([{ name: "fasearch-auth-current-3139", value: randomUUID(), url: base }]);
    const r = await c.request.post(base + "/api/customer-auth/login", { headers: { origin: base }, data: { username: f.username, password: f.password } });
    assert.equal(r.status(), 200, "demo login");
    const otherKey = `sku:${v.other.skuId}`;
    await c.addInitScript(([cartK, selK, line, key]) => {
      if (sessionStorage.getItem("seeded")) return;
      sessionStorage.setItem("seeded", "1");
      localStorage.setItem(cartK, JSON.stringify([line]));
      localStorage.setItem(selK, JSON.stringify({ selected: [key], known: [key] }));
    }, [DEMO_CART, DEMO_SEL, { id: PRODUCT, name: "x", price: 1, qty: 1, skuId: v.other.skuId, size: v.other.size }, otherKey]);
    const page = await c.newPage();
    try {
      await page.goto(`${base}/san-pham/${PRODUCT}`);
      await page.waitForSelector("h1");
      await pickSize(page, v.target.size);
      await page.getByRole("button", { name: "Tăng số lượng" }).click();
      await Promise.all([
        page.waitForURL(checkoutUrl(v.target.skuId), { timeout: 15000 }),
        page.locator(".cat-buy-actions .cat-primary").click(),
      ]);
      await page.waitForSelector(".co-line", { timeout: 15000 });
      assert.equal(await lines(page), 1);
      const cart = await readLS(page, DEMO_CART);
      assert.equal(cart.find((l) => l.skuId === v.target.skuId)?.qty, 2);
      assert.ok(cart.some((l) => l.skuId === v.other.skuId), "other demo line kept");
      const sel = await readLS(page, DEMO_SEL);
      assert.ok(sel?.selected?.includes(otherKey), `demo selection untouched: ${JSON.stringify(sel)}`);
    } finally {
      await c.close();
    }
  });
}, { write: true });
