// [payments:write] Browser-level glitch tests for checkout, online payments, Mua ngay, and OTP reset.
// Isolated clone DB only. Never hits live stripe.com / sandbox.vnpayment.vn (mocked/local).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { cfg } from "../lib/config.mjs";
import { suite } from "../lib/suite.mjs";
import { launch } from "../lib/browser.mjs";
import { Client } from "../lib/http.mjs";
import { requireCreds } from "../lib/fixtures.mjs";
import { step, res } from "../lib/steps.mjs";

const VNPAY_TMN_CODE = process.env.E2E_VNPAY_TMN_CODE || "GLITCHTEST";
const VNPAY_HASH_SECRET = process.env.E2E_VNPAY_HASH_SECRET || "glitch-local-vnpay-hmac-secret-2026";
const STRIPE_WEBHOOK_SECRET = process.env.E2E_STRIPE_WEBHOOK_SECRET || "whsec_glitch_local_test_secret_2026";
const BE_LOG_PATH = process.env.E2E_BE_LOG || "/tmp/fasearch-glitch-be.log";
const SHOTS_DIR = process.env.E2E_GLITCH_SHOTS || "";
const PG_CONTAINER = process.env.E2E_PG_CONTAINER || "";
const PG_DB = cfg.dbName || "fasearch_clone_glitch";
const MOCK_VNPAY_LOCAL = process.env.E2E_MOCK_VNPAY_URL || "http://127.0.0.1:13229/mock-vnpay";

const SEL_KEY = "fasearch-cart-sel-v1";
const BUY_NOW_KEY = "fasearch-buy-now-v2";

function maskEmail(email) {
  const s = String(email || "").trim();
  const i = s.lastIndexOf("@");
  if (i < 0) return "***";
  const keep = i <= 3 ? Math.min(1, i) : 2;
  return `${s.slice(0, keep)}***${s.slice(i)}`;
}

function javaUrlEncode(value) {
  return encodeURIComponent(String(value))
    .replace(/%20/g, "+")
    .replace(/[!'()~]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
}

function signVnpayParams(params, secret = VNPAY_HASH_SECRET) {
  const sorted = Object.keys(params)
    .filter((k) => k !== "vnp_SecureHash" && k !== "vnp_SecureHashType" && params[k] !== undefined && params[k] !== null)
    .sort();
  const canonical = sorted.map((k) => `${javaUrlEncode(k)}=${javaUrlEncode(params[k])}`).join("&");
  return createHmac("sha512", secret).update(canonical, "utf8").digest("hex");
}

function buildSignedVnpayIpnQuery({ txnRef, amountVnd, responseCode = "00", transactionStatus = "00", transactionNo = "990001", tmnCode = VNPAY_TMN_CODE }) {
  const params = {
    vnp_Amount: String(Math.round(Number(amountVnd) * 100)),
    vnp_BankCode: "NCB",
    vnp_CardType: "ATM",
    vnp_OrderInfo: `Thanh toan ${txnRef}`,
    vnp_PayDate: "20261202090000",
    vnp_ResponseCode: responseCode,
    vnp_TmnCode: tmnCode,
    vnp_TransactionNo: String(transactionNo),
    vnp_TransactionStatus: transactionStatus,
    vnp_TxnRef: txnRef,
  };
  params.vnp_SecureHash = signVnpayParams(params);
  return new URLSearchParams(params).toString();
}

function signStripeWebhook(rawPayload, secret = STRIPE_WEBHOOK_SECRET) {
  const ts = Math.floor(Date.now() / 1000);
  const sig = createHmac("sha256", secret).update(`${ts}.${rawPayload}`, "utf8").digest("hex");
  return `t=${ts},v1=${sig}`;
}

function psql(sql) {
  if (!PG_CONTAINER) return "";
  return execFileSync(
    "docker",
    ["exec", PG_CONTAINER, "psql", "-U", "postgres", "-d", PG_DB, "-tAc", sql],
    { encoding: "utf8" },
  ).trim();
}

async function snap(page, filename) {
  if (!SHOTS_DIR) return;
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  await page.screenshot({
    path: path.join(SHOTS_DIR, filename),
    fullPage: true,
    animations: "disabled",
    style: "nextjs-portal { display: none; }",
  });
}

async function attachMockVnpay(context) {
  await context.route("https://mock-vnpay.local/**", async (route) => {
    const u = new URL(route.request().url());
    const r = await fetch(`${MOCK_VNPAY_LOCAL}${u.search}`);
    const body = await r.text();
    await route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body });
  });
}

async function adminBeToken() {
  const af = requireCreds("ADMIN");
  const r = await fetch(`${cfg.apiUrl}/api/v1/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: af.username, password: af.password }),
  });
  const j = await r.json();
  const tok = j?.result?.accessToken;
  assert.ok(tok, `admin BE login failed (${r.status})`);
  return tok;
}

async function ensurePublicOffers(adminToken) {
  const cur = await (await fetch(`${cfg.apiUrl}/api/v1/promotions`)).json();
  if ((cur?.result ?? []).length >= 2) {
    return cur.result.slice(0, 2).map((o) => String(o.code).toUpperCase());
  }
  const want = [
    { code: `GLITCH10_${Date.now().toString().slice(-4)}`, pct: "10", name: "Glitch Test 10%" },
    { code: `GLITCH15_${Date.now().toString().slice(-4)}`, pct: "15", name: "Glitch Test 15%" },
  ];
  const codes = [];
  const start = new Date(Date.now() - 3600_000).toISOString().slice(0, 19);
  const end = new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 19);
  for (const w of want) {
    const cr = await fetch(`${cfg.apiUrl}/api/v1/khuyen-mai`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        tenCtkm: w.name,
        loaiGiam: "PHAN_TRAM",
        giaTriGiam: Number(w.pct),
        ngayBatDau: start,
        ngayKetThuc: end,
        dieuKienApDung: "E2E glitch test",
      }),
    });
    const cj = await cr.json();
    const maKm = cj?.result?.maKm;
    const ver = cj?.result?.phienBan ?? 0;
    assert.ok(maKm, `create promotion failed: ${cr.status} ${JSON.stringify(cj)}`);
    const act = await fetch(`${cfg.apiUrl}/api/v1/khuyen-mai/${maKm}`, {
      method: "PUT",
      headers: { "content-type": "application/json", authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ trangThai: "HOAT_DONG", phienBan: ver }),
    });
    assert.equal(act.status, 200, `activate promotion failed: ${act.status} ${await act.text()}`);
    const cdr = await fetch(`${cfg.apiUrl}/api/v1/khuyen-mai/${maKm}/codes`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ maCode: w.code, soLuongPhatHanh: 200 }),
    });
    const cdj = await cdr.json();
    assert.equal(cdr.status, 201, `create code failed: ${JSON.stringify(cdj)}`);
    codes.push(w.code);
  }
  return codes;
}

async function createCustomerAccount(adminToken, tag, { points = 200, withAddress = true } = {}) {
  const rand = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const username = `gl_${tag}_${rand}`.slice(0, 30);
  const email = `gl-${tag}-${rand}@example.invalid`;
  const phone = `09${String(Math.floor(10000000 + Math.random() * 89999999))}`;
  const password = "GlitchPassword123!";
  const reg = await fetch(`${cfg.apiUrl}/api/v1/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      username, password, email, firstName: "Glitch", lastName: tag, phoneNumber: phone, gender: "MALE",
    }),
  });
  assert.equal(reg.status, 201, `register ${tag} failed (${reg.status})`);
  const log = await fetch(`${cfg.apiUrl}/api/v1/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  const lj = await log.json();
  const accessToken = lj?.result?.accessToken;
  assert.ok(accessToken, `BE login ${tag} failed`);

  const c = new Client();
  const feLog = await c.login(username, password);
  assert.equal(feLog.code, 200, `FE login ${tag} failed (${feLog.code})`);
  if (withAddress) {
    const p = await c.req("PATCH", "/api/customer-profile", {
      body: {
        firstName: "Glitch",
        lastName: tag,
        phoneNumber: phone,
        address: "14 Demo Street, Phường Bến Thành, Thành phố Hồ Chí Minh",
      },
    });
    assert.equal(p.code, 200, `profile update failed (${p.code})`);
  }
  const prof = await c.req("GET", "/api/customer-profile");
  const customerId = res(prof.j)?.id;
  assert.ok(customerId, "missing customerId");

  if (points > 0) {
    const adj = await fetch(`${cfg.apiUrl}/api/v1/quan-tri/thanh-vien/khach-hang/${customerId}/dieu-chinh`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        delta: points,
        reasonCode: "TANG_THEM",
        note: "e2e glitch points",
        requestId: randomUUID(),
      }),
    });
    assert.ok([200, 201].includes(adj.status), `adjust points failed (${adj.status})`);
  }

  return { username, password, email, maskedEmail: maskEmail(email), phone, customerId, accessToken, client: c };
}

async function openCustomerContext(browser, creds, width = 1440) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } });
  await ctx.addCookies([
    { name: "fa-lang", value: "vi", url: cfg.baseUrl },
    { name: "fasearch-auth-current-3139", value: randomUUID(), url: cfg.baseUrl },
  ]);
  const r = await ctx.request.post(`${cfg.baseUrl}/api/customer-auth/login`, {
    headers: { origin: cfg.baseUrl },
    data: { username: creds.username, password: creds.password },
  });
  assert.equal(r.status(), 200, `browser login failed (${r.status()})`);
  await attachMockVnpay(ctx);
  return ctx;
}

async function waitForCheckoutReady(page) {
  await page.waitForSelector(".co-line", { timeout: 15000 });
  await page.waitForSelector(".co-submit", { timeout: 15000 });
  await page.waitForFunction(() => {
    const btn = document.querySelector(".co-submit");
    if (!btn || btn.hasAttribute("disabled")) return false;
    const summary = document.querySelector(".co-summary");
    if (summary?.getAttribute("aria-busy") === "true") return false;
    const txt = btn.textContent || "";
    if (!txt.includes("Đặt hàng")) return false;
    const offers = document.querySelectorAll(".co-offer");
    if (offers.length > 0 && !document.querySelector('.co-offer[aria-pressed="true"]')) return false;
    return true;
  }, { timeout: 20000 });
  await page.waitForTimeout(450);
  await page.waitForFunction(() => {
    const btn = document.querySelector(".co-submit");
    const summary = document.querySelector(".co-summary");
    return Boolean(btn && !btn.hasAttribute("disabled") && summary?.getAttribute("aria-busy") !== "true");
  }, { timeout: 10000 });
}

async function readBeLogSince(offset) {
  if (!fs.existsSync(BE_LOG_PATH)) return "";
  const buf = fs.readFileSync(BE_LOG_PATH);
  return buf.subarray(Math.min(offset, buf.length)).toString("utf8");
}

async function waitForOtpInLog(sinceOffset, maskedOrLocal) {
  const deadline = Date.now() + 12000;
  while (Date.now() < deadline) {
    const slice = await readBeLogSince(sinceOffset);
    const blocks = slice.split("[mail:log] ");
    for (let i = blocks.length - 1; i >= 1; i--) {
      const b = blocks[i];
      if (b.includes("Mã đặt lại mật khẩu FaSearch:") && (!maskedOrLocal || b.includes(maskedOrLocal))) {
        const m = b.match(/Mã đặt lại mật khẩu FaSearch:\s*(\d{6})/);
        if (m) return m[1];
      }
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error("Timed out waiting for OTP email in BE log");
}

function stockSnapshot(skuId) {
  if (!PG_CONTAINER) return null;
  const line = psql(`SELECT so_luong_vat_ly || ',' || so_luong_tam_giu || ',' || so_luong_kha_dung FROM ton_kho WHERE ma_sku = ${Number(skuId)}`);
  const [physical, reserved, available] = line.split(",").map(Number);
  return { physical, reserved, available };
}

function dbCountsForOrder(orderId) {
  if (!PG_CONTAINER) return null;
  return {
    voucherHolds: Number(psql(`SELECT count(*) FROM su_dung_voucher WHERE ma_don_hang = ${Number(orderId)} AND trang_thai = 'HELD'`)),
    voucherConsumed: Number(psql(`SELECT count(*) FROM su_dung_voucher WHERE ma_don_hang = ${Number(orderId)} AND trang_thai = 'CONSUMED'`)),
    loyaltyHolds: Number(psql(`SELECT count(*) FROM loyalty_order_hold WHERE order_id = ${Number(orderId)} AND status = 'HELD'`)),
    loyaltyConsumed: Number(psql(`SELECT count(*) FROM loyalty_order_hold WHERE order_id = ${Number(orderId)} AND status = 'CONSUMED'`)),
    attempts: Number(psql(`SELECT count(*) FROM payment_attempt WHERE ma_don_hang = ${Number(orderId)}`)),
    invoices: Number(psql(`SELECT count(*) FROM hoa_don WHERE ma_don_hang = ${Number(orderId)} AND da_xoa = false`)),
    payments: Number(psql(`SELECT count(*) FROM thanh_toan t JOIN hoa_don h ON h.ma_hoa_don = t.ma_hoa_don WHERE h.ma_don_hang = ${Number(orderId)} AND t.da_xoa = false`)),
    orderStatus: psql(`SELECT trang_thai FROM don_hang WHERE ma_don_hang = ${Number(orderId)}`),
    paymentMode: psql(`SELECT COALESCE(checkout_payment_mode, '') FROM don_hang WHERE ma_don_hang = ${Number(orderId)}`),
  };
}

suite("payments", "Payment, checkout & OTP glitch flows", () => {
  let browser;
  let adminToken;
  let adminClient;
  let offerCodes;
  let productA;
  let skuA;
  let skuB;
  let skuLast;
  let sharedCust;

  async function orderCount(client) {
    const j = (await client.req("GET", "/api/customer-commerce/orders?size=50")).j;
    return res(j)?.totalElements ?? (res(j)?.content ?? []).length;
  }

  async function latestOrders(client) {
    const j = (await client.req("GET", "/api/customer-commerce/orders?size=20")).j;
    return res(j)?.content ?? [];
  }

  before(async () => {
    browser = await launch();
    adminToken = await adminBeToken();
    adminClient = new Client();
    const af = requireCreds("ADMIN");
    assert.equal((await adminClient.login(af.username, af.password)).code, 200);
    offerCodes = await ensurePublicOffers(adminToken);
    sharedCust = await createCustomerAccount(adminToken, "main", { points: 1000 });

    const cat = await (await fetch(`${cfg.baseUrl}/api/catalog/products?size=10`)).json();
    const list = cat?.result?.content ?? cat?.result ?? [];
    const usable = [];
    for (const p of list) {
      const pid = p.productId ?? p.id;
      const d = await (await fetch(`${cfg.baseUrl}/api/catalog/products/${pid}`)).json();
      const vars = (d?.result?.variants ?? []).filter((v) => v.skuId && v.size && v.availableStock >= 4);
      if (vars.length > 0) usable.push({ pid, vars });
      if (usable.length >= 4) break;
    }
    const multi = usable.find((u) => new Set(u.vars.map((v) => v.size)).size >= 2) || usable.find((u) => u.vars.length >= 2) || usable[0];
    assert.ok(multi && usable.length >= 2, "Need published products with stocked SKUs");
    productA = multi.pid;
    skuA = multi.vars[0];
    skuB = multi.vars.find((v) => v.skuId !== skuA.skuId && v.size !== skuA.size) || multi.vars[1] || usable[1].vars[0];
    skuLast = (usable.find((u) => u.vars.some((v) => v.skuId !== skuA.skuId && v.skuId !== skuB.skuId)) || usable[1]).vars.find((v) => v.skuId !== skuA.skuId && v.skuId !== skuB.skuId) || usable[1].vars[0];
    // Top up skuA and skuB via real Admin import so repeat runs never exhaust test stock.
    const restock = await adminClient.req("POST", "/api/admin/imports", {
      body: {
        supplierName: "E2E Glitch Restock",
        note: "top up test SKUs",
        items: [
          { skuId: skuA.skuId, quantity: 30, importPrice: 100000 },
          { skuId: skuB.skuId, quantity: 20, importPrice: 100000 },
        ],
      },
    });
    assert.ok([200, 201].includes(restock.code), `restock import failed (${restock.code})`);
  });

  after(async () => {
    await browser?.close();
  });

  test("S1: Double-click & Enter spam on checkout submit creates exactly 1 order and 1 hold", { timeout: 180000 }, async (t) => {
    const cust = sharedCust;
    await cust.client.req("DELETE", "/api/customer-commerce/cart", { body: {} });
    const baseOrders = await orderCount(cust.client);
    const ctx = await openCustomerContext(browser, cust);
    const page = await ctx.newPage();
    try {
      // 1a. Double-click + rapid force click
      await cust.client.req("POST", "/api/customer-commerce/cart/items", { body: { skuId: skuA.skuId, quantity: 1 } });
      const stock0 = stockSnapshot(skuA.skuId);
      let orderPostCount1 = 0;
      await page.route("**/api/customer-commerce/orders", async (route) => {
        if (route.request().method() === "POST") {
          orderPostCount1++;
          await new Promise((r) => setTimeout(r, 400));
        }
        await route.continue();
      });

      await page.goto(`${cfg.baseUrl}/thanh-toan`);
      await waitForCheckoutReady(page);
      await page.locator('[role="switch"]').click();
      await waitForCheckoutReady(page);

      await Promise.all([
        page.waitForURL(/\/don-hang\/\d+/, { timeout: 20000 }),
        (async () => {
          const btn = page.locator(".co-submit");
          await btn.dblclick();
          await btn.click({ force: true }).catch(() => {});
        })(),
      ]);
      const orderId1 = Number(new URL(page.url()).pathname.split("/").pop());
      await page.unroute("**/api/customer-commerce/orders");

      await step(t, "1a: double-click sent 1 POST and created 1 order with single holds", async () => {
        assert.equal(orderPostCount1, 1, `Expected 1 POST /orders, got ${orderPostCount1}`);
        assert.equal(await orderCount(cust.client), baseOrders + 1);
        const stock1 = stockSnapshot(skuA.skuId);
        if (stock0 && stock1) {
          assert.equal(stock1.reserved, stock0.reserved + 1);
          assert.equal(stock1.available, stock0.available - 1);
        }
        const db = dbCountsForOrder(orderId1);
        if (db) {
          assert.equal(db.voucherHolds, 1, "expected 1 voucher hold");
          assert.equal(db.loyaltyHolds, 1, "expected 1 loyalty hold");
        }
      });

      // 1b. Enter key spam
      await cust.client.req("POST", "/api/customer-commerce/cart/items", { body: { skuId: skuA.skuId, quantity: 1 } });
      const stockBeforeEnter = stockSnapshot(skuA.skuId);
      let orderPostCount2 = 0;
      await page.route("**/api/customer-commerce/orders", async (route) => {
        if (route.request().method() === "POST") {
          orderPostCount2++;
          await new Promise((r) => setTimeout(r, 400));
        }
        await route.continue();
      });

      await page.goto(`${cfg.baseUrl}/thanh-toan`);
      await waitForCheckoutReady(page);
      await page.locator(".co-note-add").click();
      await page.locator("#checkout-note").focus();
      await Promise.all([
        page.waitForURL(/\/don-hang\/\d+/, { timeout: 20000 }),
        (async () => {
          for (let i = 0; i < 5; i++) {
            await page.keyboard.press("Enter");
            await page.waitForTimeout(40);
          }
        })(),
      ]);
      const orderId2 = Number(new URL(page.url()).pathname.split("/").pop());
      await snap(page, "s01-enter-spam-order.png");

      await step(t, "1b: Enter spam sent 1 POST and created 1 order with single holds", async () => {
        assert.equal(orderPostCount2, 1, `Expected 1 POST /orders on Enter spam, got ${orderPostCount2}`);
        assert.equal(await orderCount(cust.client), baseOrders + 2);
        const stockAfterEnter = stockSnapshot(skuA.skuId);
        if (stockBeforeEnter && stockAfterEnter) {
          assert.equal(stockAfterEnter.reserved, stockBeforeEnter.reserved + 1);
        }
        const db2 = dbCountsForOrder(orderId2);
        if (db2) {
          assert.equal(db2.voucherHolds, 1);
        }
      });
    } finally {
      await ctx.close();
    }
  });

  test("S2: F5 on /thanh-toan before submit restores cart, address, voucher, points, tier rows with zero side effects", { timeout: 180000 }, async (t) => {
    const cust = await createCustomerAccount(adminToken, "s2", { points: 300 });
    // Complete one >2M COD order so customer reaches Silver tier ("Hạng Bạc") & has real tier rows
    await cust.client.req("POST", "/api/customer-commerce/cart/items", { body: { skuId: skuA.skuId, quantity: 3 } });
    const qPre = res((await cust.client.req("POST", "/api/customer-commerce/cart/quote", { body: { voucherCode: null, redeemedPoints: 0, selectedSkuIds: [skuA.skuId] } })).j);
    const sPre = res((await cust.client.req("POST", "/api/customer-commerce/shipping", { body: { province: "Thành phố Hồ Chí Minh", ward: "Phường Bến Thành", totalWeightGram: 900, selectedSkuIds: [skuA.skuId] } })).j);
    const ordPre = res((await cust.client.req("POST", "/api/customer-commerce/orders", {
      body: {
        deliveryAddress: "14 Demo Street, Phường Bến Thành, Thành phố Hồ Chí Minh",
        province: "Thành phố Hồ Chí Minh",
        ward: "Phường Bến Thành",
        receiverName: "Glitch S2",
        receiverPhone: cust.phone,
        paymentMethod: "COD",
        shippingFee: sPre.shippingFee,
        selectedSkuIds: [skuA.skuId],
        quoteFingerprint: qPre.quoteFingerprint,
        expectedMerchandiseAmountDue: qPre.merchandiseAmountDue,
        checkoutKey: randomUUID().replace(/-/g, ""),
      },
    })).j);
    assert.ok(ordPre?.orderId, "seed tier order failed");
    for (const st of ["CONFIRMED", "PACKING", "SHIPPING"]) {
      assert.equal((await adminClient.req("PATCH", `/api/admin/orders/${ordPre.orderId}/status`, { body: { status: st } })).code, 200);
    }
    assert.equal((await adminClient.req("POST", `/api/admin/orders/${ordPre.orderId}/cash-collection`, { body: { amountPaid: ordPre.totalAmount, note: "tier seed" } })).code, 201);
    assert.equal((await adminClient.req("PATCH", `/api/admin/orders/${ordPre.orderId}/status`, { body: { status: "COMPLETED" } })).code, 200);

    const ctx = await openCustomerContext(browser, cust);
    const page = await ctx.newPage();
    try {
      await cust.client.req("POST", "/api/customer-commerce/cart/items", { body: { skuId: skuA.skuId, quantity: 1 } });
      let quotePosts = 0;
      page.on("request", (req) => {
        if (req.method() === "POST" && req.url().includes("/api/customer-commerce/cart/quote")) quotePosts++;
      });

      await page.goto(`${cfg.baseUrl}/thanh-toan`);
      await waitForCheckoutReady(page);

      // Edit address/note, manually pick non-best voucher (offerCodes[0]), toggle points ON, select VNPAY
      await page.locator(".co-edit").click();
      await page.locator("#checkout-street").fill("99 Unsaved Glitch Street");
      await page.locator(".co-note-add").click();
      await page.locator("#checkout-note").fill("Note before F5");
      await page.locator(".co-offer", { hasText: offerCodes[0] }).click();
      await page.locator('[role="switch"]').click();
      await page.locator('input[name="pay-method"][value="VNPAY"]').check();
      await waitForCheckoutReady(page);
      await page.waitForTimeout(400);

      const before = await page.evaluate(() => ({
        lines: document.querySelectorAll(".co-line").length,
        street: document.querySelector("#checkout-street")?.value ?? "",
        note: document.querySelector("#checkout-note")?.value ?? "",
        pressedOffer: document.querySelector('.co-offer[aria-pressed="true"] .co-offer-code')?.textContent ?? "",
        pointsOn: document.querySelector('[role="switch"]')?.getAttribute("aria-checked"),
        tierRows: [...document.querySelectorAll(".co-row.is-save")].map((el) => el.textContent?.trim()),
        payMethod: document.querySelector('input[name="pay-method"]:checked')?.value,
      }));
      await snap(page, "s02-before-f5.png");
      const stockBeforeReload = stockSnapshot(skuA.skuId);
      const quotePostsBefore = quotePosts;

      await page.reload({ waitUntil: "domcontentloaded" });
      await waitForCheckoutReady(page);
      await page.waitForTimeout(600);
      await snap(page, "s02-after-f5.png");

      const after = await page.evaluate(() => ({
        lines: document.querySelectorAll(".co-line").length,
        shiptoAddr: document.querySelector(".co-shipto-addr")?.textContent ?? "",
        street: document.querySelector("#checkout-street")?.value ?? "",
        note: document.querySelector("#checkout-note")?.value ?? "",
        pressedOffer: document.querySelector('.co-offer[aria-pressed="true"] .co-offer-code')?.textContent ?? "",
        pointsOn: document.querySelector('[role="switch"]')?.getAttribute("aria-checked"),
        tierRows: [...document.querySelectorAll(".co-row.is-save")].map((el) => el.textContent?.trim()),
        payMethod: document.querySelector('input[name="pay-method"]:checked')?.value,
      }));

      t.diagnostic(`S2 before=${JSON.stringify(before)} after=${JSON.stringify(after)} quotePostsBefore=${quotePostsBefore} totalQuotePosts=${quotePosts}`);

      await step(t, "2a: server cart lines, saved profile address & tier rows restored; zero order/stock/voucher side effects", async () => {
        assert.equal(after.lines, before.lines, "cart line count mismatch");
        assert.ok(before.tierRows.some((r) => /Hạng/i.test(r)), `expected tier row before F5: ${JSON.stringify(before.tierRows)}`);
        assert.ok(after.tierRows.some((r) => /Hạng/i.test(r)), `expected tier row after F5: ${JSON.stringify(after.tierRows)}`);
        const stockAfterReload = stockSnapshot(skuA.skuId);
        assert.deepEqual(stockAfterReload, stockBeforeReload, "stock must not change on quote/F5");
        assert.equal(await orderCount(cust.client), 1, "only seed order should exist");
      });

      await step(t, "2b: unsaved edits, manual voucher, points toggle, and payment method restored after F5", async () => {
        const lost = [];
        if (after.pressedOffer !== before.pressedOffer) lost.push(`voucher (${before.pressedOffer} -> ${after.pressedOffer})`);
        if (after.pointsOn !== before.pointsOn) lost.push(`points (${before.pointsOn} -> ${after.pointsOn})`);
        if (after.payMethod !== before.payMethod) lost.push(`payMethod (${before.payMethod} -> ${after.payMethod})`);
        if (!after.street && !after.shiptoAddr.includes("99 Unsaved")) lost.push(`unsaved street (reverted to saved profile: ${after.shiptoAddr})`);
        if (after.note !== before.note) lost.push(`note (${before.note} -> ${after.note})`);
        assert.equal(lost.length, 0, `Lost checkout UI state on F5: ${lost.join("; ")}`);
      });
    } finally {
      await ctx.close();
    }
  });

  test("S3: F5 right after submit while in-flight / after redirect to provider → no duplicate order", { timeout: 180000 }, async (t) => {
    // 3a: F5 while POST /orders is in-flight
    const cust3a = sharedCust;
    await cust3a.client.req("DELETE", "/api/customer-commerce/cart", { body: {} });
    const baseOrders3a = await orderCount(cust3a.client);
    const ctx3a = await openCustomerContext(browser, cust3a);
    const page3a = await ctx3a.newPage();
    try {
      await cust3a.client.req("POST", "/api/customer-commerce/cart/items", { body: { skuId: skuA.skuId, quantity: 1 } });
      await page3a.goto(`${cfg.baseUrl}/thanh-toan`);
      await waitForCheckoutReady(page3a);
      await page3a.locator('input[name="pay-method"][value="VNPAY"]').check();
      await waitForCheckoutReady(page3a);

      let orderReqSent = false;
      await page3a.route("**/api/customer-commerce/orders", async (route) => {
        if (route.request().method() === "POST") {
          const resp = await route.fetch();
          orderReqSent = true;
          await new Promise((r) => setTimeout(r, 1000));
          await route.fulfill({ response: resp }).catch(() => {});
          return;
        }
        await route.continue().catch(() => {});
      });

      await page3a.locator(".co-submit").click();
      while (!orderReqSent) await page3a.waitForTimeout(30);
      await page3a.reload({ waitUntil: "domcontentloaded" });
      await page3a.waitForTimeout(2000);
      await snap(page3a, "s03a-after-inflight-order-f5.png");

      await step(t, "3a: F5 while POST /orders in-flight leaves exactly 1 order, empty cart, no orphan attempts", async () => {
        assert.equal(await orderCount(cust3a.client), baseOrders3a + 1, "Expected +1 order");
        const cart = res((await cust3a.client.req("GET", "/api/customer-commerce/cart")).j);
        assert.equal(cart.items.length, 0, "Cart should be empty after order committed");
        const bodyText = await page3a.locator("body").innerText();
        t.diagnostic(`S3a reloaded UI text snippet: ${bodyText.slice(0, 220).replace(/\s+/g, " ")}`);
      });
    } finally {
      await ctx3a.close();
    }

    // 3b: F5 on provider page & return check
    const cust3b = sharedCust;
    await cust3b.client.req("DELETE", "/api/customer-commerce/cart", { body: {} });
    const baseOrders3b = await orderCount(cust3b.client);
    const ctx3b = await openCustomerContext(browser, cust3b);
    const page3b = await ctx3b.newPage();
    try {
      await cust3b.client.req("POST", "/api/customer-commerce/cart/items", { body: { skuId: skuA.skuId, quantity: 1 } });
      await page3b.goto(`${cfg.baseUrl}/thanh-toan`);
      await waitForCheckoutReady(page3b);
      await page3b.locator('input[name="pay-method"][value="VNPAY"]').check();
      await waitForCheckoutReady(page3b);

      await Promise.all([
        page3b.waitForURL(/^https:\/\/mock-vnpay\.local\/vpcpay\.html/, { timeout: 20000 }),
        page3b.locator(".co-submit").click(),
      ]);
      const urlBefore = new URL(page3b.url());
      const txnRefBefore = urlBefore.searchParams.get("vnp_TxnRef");
      const retBefore = new URL(urlBefore.searchParams.get("vnp_ReturnUrl"));
      const orderId = Number(retBefore.searchParams.get("orderId"));
      const attemptId = Number(retBefore.searchParams.get("attemptId"));

      await page3b.reload({ waitUntil: "domcontentloaded" });
      await page3b.waitForSelector("#mock-txn-ref", { timeout: 10000 });
      const txnRefAfter = await page3b.locator("#mock-txn-ref").innerText();

      await page3b.locator("#mock-return").click();
      await page3b.waitForURL(/\/thanh-toan\/ket-qua/, { timeout: 15000 });
      await page3b.waitForSelector(".kq-card", { timeout: 15000 });
      await snap(page3b, "s03b-return-after-provider-f5.png");

      await step(t, "3b: F5 on provider keeps same vnp_TxnRef, 1 order, 1 attempt, and return shows same order/attempt", async () => {
        assert.equal(txnRefAfter, txnRefBefore);
        assert.equal(await orderCount(cust3b.client), baseOrders3b + 1);
        const orders = await latestOrders(cust3b.client);
        const ord = orders.find((x) => x.orderId === orderId);
        assert.ok(ord, "created order not found in customer order list");
        const db = dbCountsForOrder(orderId);
        if (db) assert.equal(db.attempts, 1, `Expected 1 attempt, got ${db.attempts}`);
        const cardText = await page3b.locator(".kq-card").innerText();
        assert.ok(cardText.includes(ord.orderCode), `Result card missing order code ${ord.orderCode}`);
        assert.ok(attemptId > 0);
      });
    } finally {
      await ctx3b.close();
    }
  });

  test("S4: Back button from VNPay page → order pending/repayable, cart sensible, holds once, repay reuses attempt", { timeout: 180000 }, async (t) => {
    const cust = sharedCust;
    await cust.client.req("DELETE", "/api/customer-commerce/cart", { body: {} });
    const ctx = await openCustomerContext(browser, cust);
    const page = await ctx.newPage();
    try {
      // Seed 2 items in cart, select ONLY skuA in localStorage
      await cust.client.req("POST", "/api/customer-commerce/cart/items", { body: { skuId: skuA.skuId, quantity: 1 } });
      await cust.client.req("POST", "/api/customer-commerce/cart/items", { body: { skuId: skuB.skuId, quantity: 1 } });
      await page.goto(`${cfg.baseUrl}/gio-hang`);
      await page.evaluate(([k, a, b]) => {
        localStorage.setItem(k, JSON.stringify({ selected: [a], known: [a, b] }));
      }, [SEL_KEY, skuA.skuId, skuB.skuId]);

      await page.goto(`${cfg.baseUrl}/thanh-toan`);
      await waitForCheckoutReady(page);
      await page.locator('[role="switch"]').click();
      await page.locator('input[name="pay-method"][value="VNPAY"]').check();
      await waitForCheckoutReady(page);

      await Promise.all([
        page.waitForURL(/^https:\/\/mock-vnpay\.local\/vpcpay\.html/, { timeout: 20000 }),
        page.locator(".co-submit").click(),
      ]);
      const providerUrl = new URL(page.url());
      const retUrl = new URL(providerUrl.searchParams.get("vnp_ReturnUrl"));
      const orderId = Number(retUrl.searchParams.get("orderId"));
      const attemptId = Number(retUrl.searchParams.get("attemptId"));

      await page.goBack({ waitUntil: "domcontentloaded" });
      await page.waitForTimeout(1500);
      await snap(page, "s04-after-back-from-vnpay.png");

      const backPath = new URL(page.url()).pathname;
      const backBody = await page.locator("body").innerText();
      t.diagnostic(`S4 after goBack path=${backPath} snippet=${backBody.slice(0, 260).replace(/\s+/g, " ")}`);

      await step(t, "4a: cart keeps unselected skuB intact, order is PENDING, holds are single", async () => {
        const cart = res((await cust.client.req("GET", "/api/customer-commerce/cart")).j);
        assert.deepEqual(cart.items.map((i) => i.skuId), [skuB.skuId], "unselected skuB must remain in cart");
        const ord = res((await cust.client.req("GET", `/api/customer-commerce/orders/${orderId}`)).j);
        assert.equal(ord.status, "PENDING");
        const db = dbCountsForOrder(orderId);
        if (db) {
          assert.equal(db.voucherHolds, 1);
          assert.equal(db.loyaltyHolds, 1);
          assert.equal(db.attempts, 1);
          assert.equal(db.paymentMode, "VNPAY");
        }
      });

      await page.goto(`${cfg.baseUrl}/don-hang/${orderId}`);
      await page.waitForSelector("h2", { timeout: 15000 });
      await page.waitForTimeout(800);
      await snap(page, "s04-order-detail-repay.png");

      const orderDetailText = await page.locator(".acctPage").innerText();
      const hasWrongCodText = orderDetailText.includes("Thanh toán khi nhận hàng (COD)");
      const stripeBtnVisible = await page.getByRole("button", { name: "Trả bằng Stripe" }).isVisible().catch(() => false);
      t.diagnostic(`S4 orderDetail hasWrongCodText=${hasWrongCodText} stripeBtnVisibleOnVnpayOrder=${stripeBtnVisible}`);

      await step(t, "4b: repay by VNPAY reuses existing attempt and navigates to same checkoutUrl", async () => {
        await Promise.all([
          page.waitForURL(/^https:\/\/mock-vnpay\.local\/vpcpay\.html/, { timeout: 20000 }),
          page.getByRole("button", { name: "Trả bằng VNPAY" }).click(),
        ]);
        const repayRet = new URL(new URL(page.url()).searchParams.get("vnp_ReturnUrl"));
        assert.equal(Number(repayRet.searchParams.get("attemptId")), attemptId, "must reuse same attemptId");
        const db = dbCountsForOrder(orderId);
        if (db) {
          assert.equal(db.attempts, 1);
          assert.equal(db.voucherHolds, 1);
          assert.equal(db.loyaltyHolds, 1);
        }
      });

      await step(t, "4c: order detail page should accurately reflect online payment method (not COD) and hide wrong provider button", async () => {
        assert.equal(hasWrongCodText, false, "Order detail page displays 'Phương thức thanh toán: Thanh toán khi nhận hàng (COD)' for an unpaid VNPAY order");
        assert.equal(stripeBtnVisible, false, "Order detail page exposes 'Trả bằng Stripe' on a VNPAY-locked order (OrderPaymentRules rejects it)");
      });
    } finally {
      await ctx.close();
    }
  });

  test("S5: F5 / reopen on /thanh-toan/ket-qua during PENDING and after SETTLED → polling stops, no duplicates", { timeout: 180000 }, async (t) => {
    const cust = sharedCust;
    await cust.client.req("DELETE", "/api/customer-commerce/cart", { body: {} });
    const ctx = await openCustomerContext(browser, cust);
    const page = await ctx.newPage();
    try {
      await cust.client.req("POST", "/api/customer-commerce/cart/items", { body: { skuId: skuA.skuId, quantity: 1 } });
      await page.goto(`${cfg.baseUrl}/thanh-toan`);
      await waitForCheckoutReady(page);
      await page.locator('input[name="pay-method"][value="VNPAY"]').check();
      await waitForCheckoutReady(page);

      await Promise.all([
        page.waitForURL(/^https:\/\/mock-vnpay\.local\/vpcpay\.html/, { timeout: 20000 }),
        page.locator(".co-submit").click(),
      ]);
      const u = new URL(page.url());
      const txnRef = u.searchParams.get("vnp_TxnRef");
      const amountVnd = Number(u.searchParams.get("vnp_Amount")) / 100;
      const retUrl = new URL(u.searchParams.get("vnp_ReturnUrl"));
      const orderId = Number(retUrl.searchParams.get("orderId"));
      const attemptId = Number(retUrl.searchParams.get("attemptId"));

      let attemptPolls = 0;
      page.on("request", (req) => {
        if (req.url().includes(`/api/customer-commerce/payments/attempts/${attemptId}`)) attemptPolls++;
      });

      await page.locator("#mock-return").click();
      await page.waitForSelector(".kq-card", { timeout: 15000 });
      await snap(page, "s05-pending.png");

      await step(t, "5a: PENDING state polls, survives F5 and bare /ket-qua in same tab, missing in fresh tab", async () => {
        assert.match(await page.locator(".kq-card h2").innerText(), /Đang chờ xác nhận thanh toán/);
        await page.waitForTimeout(3000);
        assert.ok(attemptPolls >= 2, `Expected polling while PENDING, got ${attemptPolls}`);

        await page.reload({ waitUntil: "domcontentloaded" });
        await page.waitForSelector(".kq-card", { timeout: 15000 });
        assert.match(await page.locator(".kq-card h2").innerText(), /Đang chờ xác nhận thanh toán/);

        // Bare /thanh-toan/ket-qua in same tab uses sessionStorage hint
        await page.goto(`${cfg.baseUrl}/thanh-toan/ket-qua`);
        await page.waitForSelector(".kq-card", { timeout: 15000 });
        assert.match(await page.locator(".kq-card h2").innerText(), /Đang chờ xác nhận thanh toán/);

        // Fresh tab with empty sessionStorage shows missing
        const page2 = await ctx.newPage();
        await page2.goto(`${cfg.baseUrl}/thanh-toan/ket-qua`);
        await page2.waitForSelector(".kq-card", { timeout: 15000 });
        assert.match(await page2.locator(".kq-card h2").innerText(), /Chưa tìm thấy giao dịch/);
        await page2.close();
      });

      // Return to param URL and deliver IPN
      await page.goto(`${cfg.baseUrl}/thanh-toan/ket-qua?orderId=${orderId}&attemptId=${attemptId}`);
      await page.waitForSelector(".kq-card", { timeout: 15000 });

      const qs = buildSignedVnpayIpnQuery({ txnRef, amountVnd, transactionNo: "550001" });
      const ipnRes = await fetch(`${cfg.apiUrl}/api/v1/payments/vnpay/ipn?${qs}`);
      const ipnJson = await ipnRes.json();
      assert.equal(ipnJson.RspCode, "00", `IPN failed: ${JSON.stringify(ipnJson)}`);

      await page.waitForFunction(() => {
        const h = document.querySelector(".kq-card h2")?.textContent || "";
        return h.includes("Thanh toán thành công");
      }, { timeout: 10000 });
      await snap(page, "s05-settled.png");

      await step(t, "5b: polling stops after SETTLED and stays stopped after F5", async () => {
        const countAtSettled = attemptPolls;
        await page.waitForTimeout(6000);
        assert.equal(attemptPolls, countAtSettled, "Polling continued after SETTLED");

        await page.reload({ waitUntil: "domcontentloaded" });
        await page.waitForSelector(".kq-card", { timeout: 15000 });
        assert.match(await page.locator(".kq-card h2").innerText(), /Thanh toán thành công/);
        const countAfterReload = attemptPolls;
        await page.waitForTimeout(6000);
        assert.equal(attemptPolls, countAfterReload, "Polling started after F5 on SETTLED");

        const db = dbCountsForOrder(orderId);
        if (db) {
          assert.equal(db.invoices, 1);
          assert.equal(db.payments, 1);
          assert.equal(db.orderStatus, "CONFIRMED");
        }
      });
    } finally {
      await ctx.close();
    }
  });

  test("S6: Duplicate provider callback (VNPay IPN & Stripe webhook, plus late success after cancel)", { timeout: 180000 }, async (t) => {
    const cust = sharedCust;
    await cust.client.req("DELETE", "/api/customer-commerce/cart", { body: {} });
    const ctx = await openCustomerContext(browser, cust);
    const page = await ctx.newPage();
    try {
      // 6a: VNPay IPN twice + different TransactionNo on settled order
      await cust.client.req("POST", "/api/customer-commerce/cart/items", { body: { skuId: skuA.skuId, quantity: 1 } });
      await page.goto(`${cfg.baseUrl}/thanh-toan`);
      await waitForCheckoutReady(page);
      await page.locator('input[name="pay-method"][value="VNPAY"]').check();
      await waitForCheckoutReady(page);
      await Promise.all([
        page.waitForURL(/^https:\/\/mock-vnpay\.local\/vpcpay\.html/, { timeout: 20000 }),
        page.locator(".co-submit").click(),
      ]);
      const u1 = new URL(page.url());
      const txnRef1 = u1.searchParams.get("vnp_TxnRef");
      const amt1 = Number(u1.searchParams.get("vnp_Amount")) / 100;
      const ord1 = Number(new URL(u1.searchParams.get("vnp_ReturnUrl")).searchParams.get("orderId"));

      const qs1 = buildSignedVnpayIpnQuery({ txnRef: txnRef1, amountVnd: amt1, transactionNo: "660001" });
      const r1 = await (await fetch(`${cfg.apiUrl}/api/v1/payments/vnpay/ipn?${qs1}`)).json();
      const r2 = await (await fetch(`${cfg.apiUrl}/api/v1/payments/vnpay/ipn?${qs1}`)).json();
      const qs1b = buildSignedVnpayIpnQuery({ txnRef: txnRef1, amountVnd: amt1, transactionNo: "660002" });
      const r3 = await (await fetch(`${cfg.apiUrl}/api/v1/payments/vnpay/ipn?${qs1b}`)).json();

      await step(t, "6a: VNPay IPN delivered multiple times produces 1 payment & RspCode 02 on duplicates", async () => {
        assert.equal(r1.RspCode, "00");
        assert.equal(r2.RspCode, "02");
        assert.equal(r3.RspCode, "02");
        const db = dbCountsForOrder(ord1);
        if (db) {
          assert.equal(db.invoices, 1);
          assert.equal(db.payments, 1);
        }
      });

      // 6b: VNPay late success after order cancelled -> REVIEW_REQUIRED
      await cust.client.req("POST", "/api/customer-commerce/cart/items", { body: { skuId: skuA.skuId, quantity: 1 } });
      await page.goto(`${cfg.baseUrl}/thanh-toan`);
      await waitForCheckoutReady(page);
      await page.locator('input[name="pay-method"][value="VNPAY"]').check();
      await waitForCheckoutReady(page);
      await Promise.all([
        page.waitForURL(/^https:\/\/mock-vnpay\.local\/vpcpay\.html/, { timeout: 20000 }),
        page.locator(".co-submit").click(),
      ]);
      const u2 = new URL(page.url());
      const txnRef2 = u2.searchParams.get("vnp_TxnRef");
      const amt2 = Number(u2.searchParams.get("vnp_Amount")) / 100;
      const ret2 = new URL(u2.searchParams.get("vnp_ReturnUrl"));
      const ord2 = Number(ret2.searchParams.get("orderId"));
      const att2 = Number(ret2.searchParams.get("attemptId"));

      const cancel2 = await cust.client.req("POST", `/api/customer-commerce/orders/${ord2}/cancel`, { body: { reason: "huy truoc IPN" } });
      assert.equal(cancel2.code, 200);
      const stockAfterCancel = stockSnapshot(skuA.skuId);

      const qs2 = buildSignedVnpayIpnQuery({ txnRef: txnRef2, amountVnd: amt2, transactionNo: "660003" });
      const rLate = await (await fetch(`${cfg.apiUrl}/api/v1/payments/vnpay/ipn?${qs2}`)).json();
      assert.equal(rLate.RspCode, "00");

      await page.goto(`${cfg.baseUrl}/thanh-toan/ket-qua?orderId=${ord2}&attemptId=${att2}`);
      await page.waitForSelector(".kq-card", { timeout: 15000 });
      await snap(page, "s06-vnpay-late-review.png");

      await step(t, "6b: late VNPay IPN after cancel flags attempt REVIEW_REQUIRED without creating invoice or locking stock", async () => {
        assert.match(await page.locator(".kq-card h2").innerText(), /Chúng tôi đã nhận thanh toán của bạn/);
        const attRes = res((await cust.client.req("GET", `/api/customer-commerce/payments/attempts/${att2}`)).j);
        assert.equal(attRes.status, "REVIEW_REQUIRED");
        assert.deepEqual(stockSnapshot(skuA.skuId), stockAfterCancel);
        const db = dbCountsForOrder(ord2);
        if (db) {
          assert.equal(db.orderStatus, "CANCELLED");
          assert.equal(db.invoices, 0);
          assert.equal(db.payments, 0);
        }
      });

      // 6c: Stripe webhook duplicate & late success after cancel
      const createStripeOrderAndAttempt = async () => {
        await cust.client.req("POST", "/api/customer-commerce/cart/items", { body: { skuId: skuA.skuId, quantity: 1 } });
        const q = res((await cust.client.req("POST", "/api/customer-commerce/cart/quote", { body: { voucherCode: null, redeemedPoints: 0, selectedSkuIds: [skuA.skuId] } })).j);
        const s = res((await cust.client.req("POST", "/api/customer-commerce/shipping", { body: { province: "Thành phố Hồ Chí Minh", ward: "Phường Bến Thành", totalWeightGram: 300, selectedSkuIds: [skuA.skuId] } })).j);
        const o = res((await cust.client.req("POST", "/api/customer-commerce/orders", {
          body: {
            deliveryAddress: "14 Demo Street, Phường Bến Thành, Thành phố Hồ Chí Minh",
            province: "Thành phố Hồ Chí Minh",
            ward: "Phường Bến Thành",
            receiverName: "Glitch S6 Stripe",
            receiverPhone: cust.phone,
            paymentMethod: "STRIPE",
            shippingFee: s.shippingFee,
            selectedSkuIds: [skuA.skuId],
            quoteFingerprint: q.quoteFingerprint,
            expectedMerchandiseAmountDue: q.merchandiseAmountDue,
            checkoutKey: randomUUID().replace(/-/g, ""),
          },
        })).j);
        const ar = await fetch(`${cfg.apiUrl}/api/v1/payments/attempts`, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${cust.accessToken}` },
          body: JSON.stringify({ orderId: o.orderId, provider: "STRIPE", idempotencyKey: `stripe-${o.orderId}` }),
        });
        assert.equal(ar.status, 201);
        const aj = await ar.json();
        const providerRef = psql(`SELECT provider_reference FROM payment_attempt WHERE ma_payment_attempt = ${aj.result.id}`);
        return { orderId: o.orderId, attemptId: aj.result.id, providerRef, amount: Math.round(aj.result.amount) };
      };

      const st1 = await createStripeOrderAndAttempt();
      const stripeBody1 = JSON.stringify({
        id: `evt_glitch_${randomUUID().slice(0, 8)}`,
        type: "checkout.session.completed",
        data: { object: { id: st1.providerRef, payment_status: "paid", amount_total: st1.amount, currency: "vnd" } },
      });
      const w1 = await fetch(`${cfg.apiUrl}/api/v1/payments/stripe/webhook`, {
        method: "POST",
        headers: { "content-type": "application/json", "Stripe-Signature": signStripeWebhook(stripeBody1) },
        body: stripeBody1,
      });
      const w2 = await fetch(`${cfg.apiUrl}/api/v1/payments/stripe/webhook`, {
        method: "POST",
        headers: { "content-type": "application/json", "Stripe-Signature": signStripeWebhook(stripeBody1) },
        body: stripeBody1,
      });

      const st2 = await createStripeOrderAndAttempt();
      assert.equal((await cust.client.req("POST", `/api/customer-commerce/orders/${st2.orderId}/cancel`, { body: { reason: "cancel before stripe webhook" } })).code, 200);
      const stripeBody2 = JSON.stringify({
        id: `evt_glitch_late_${randomUUID().slice(0, 8)}`,
        type: "checkout.session.completed",
        data: { object: { id: st2.providerRef, payment_status: "paid", amount_total: st2.amount, currency: "vnd" } },
      });
      const wLate = await fetch(`${cfg.apiUrl}/api/v1/payments/stripe/webhook`, {
        method: "POST",
        headers: { "content-type": "application/json", "Stripe-Signature": signStripeWebhook(stripeBody2) },
        body: stripeBody2,
      });

      await step(t, "6c: Stripe webhook duplicate is idempotent (1 payment) and late success flags REVIEW_REQUIRED", async () => {
        assert.equal(w1.status, 200);
        assert.equal(w2.status, 200);
        const db1 = dbCountsForOrder(st1.orderId);
        if (db1) {
          assert.equal(db1.invoices, 1);
          assert.equal(db1.payments, 1);
          assert.equal(db1.orderStatus, "CONFIRMED");
        }
        assert.equal(wLate.status, 200);
        const attLate = res((await cust.client.req("GET", `/api/customer-commerce/payments/attempts/${st2.attemptId}`)).j);
        assert.equal(attLate.status, "REVIEW_REQUIRED");
        const db2 = dbCountsForOrder(st2.orderId);
        if (db2) {
          assert.equal(db2.orderStatus, "CANCELLED");
          assert.equal(db2.invoices, 0);
        }
      });
    } finally {
      await ctx.close();
    }
  });

  test("S7: Two tabs checking out same cart and two accounts racing last-stock item → 1 succeeds, stock >= 0", { timeout: 180000 }, async (t) => {
    // 7a: Same user, 2 tabs, same cart
    const custA = sharedCust;
    await custA.client.req("DELETE", "/api/customer-commerce/cart", { body: {} });
    const baseOrdersA = await orderCount(custA.client);
    const ctxA = await openCustomerContext(browser, custA);
    const tab1 = await ctxA.newPage();
    const tab2 = await ctxA.newPage();
    try {
      await custA.client.req("POST", "/api/customer-commerce/cart/items", { body: { skuId: skuA.skuId, quantity: 1 } });
      await Promise.all([tab1.goto(`${cfg.baseUrl}/thanh-toan`), tab2.goto(`${cfg.baseUrl}/thanh-toan`)]);
      await Promise.all([waitForCheckoutReady(tab1), waitForCheckoutReady(tab2)]);

      const orderResps7a = [];
      for (const pg of [tab1, tab2]) {
        pg.on("response", async (r) => {
          if (r.request().method() === "POST" && r.url().includes("/api/customer-commerce/orders")) {
            orderResps7a.push({ status: r.status(), body: await r.text().catch(() => "") });
          }
        });
      }

      await Promise.all([
        tab1.locator(".co-submit").click(),
        tab2.locator(".co-submit").click(),
      ]);
      const dl7a = Date.now() + 8000;
      while (orderResps7a.length < 2 && Date.now() < dl7a) await tab1.waitForTimeout(100);
      await tab1.waitForTimeout(1000);
      const u1 = tab1.url();
      const u2 = tab2.url();
      const winners = [u1, u2].filter((u) => /\/don-hang\/\d+/.test(u));
      const loser = /\/don-hang\/\d+/.test(u1) ? tab2 : tab1;
      await snap(loser, "s07a-same-cart-loser.png");
      const loserMsg = await loser.locator('.commerce-status.is-error, [role="alert"]').first().innerText().catch(() => "");
      t.diagnostic(`S7a winners=${winners.length} loserUrl=${loser.url()} loserMsg=${loserMsg} resps=${JSON.stringify(orderResps7a)}`);

      await step(t, "7a: 2 tabs same cart -> exactly 1 order, loser shows error", async () => {
        assert.equal(await orderCount(custA.client), baseOrdersA + 1);
        assert.equal(winners.length, 1);
        assert.ok(loserMsg.length > 0, "loser tab must show a clear error");
      });
      await step(t, "7a-ui: loser tab displays specific cart/stock message instead of generic 400 fallback", async () => {
        assert.match(loserMsg, /giỏ hàng|hết hàng|tạm hết/i, `Generic fallback masked BFF error: "${loserMsg}"`);
      });
    } finally {
      await ctxA.close();
    }

    // 7b: Two distinct customers racing last-stock item (available = 1)
    assert.ok(PG_CONTAINER, "S7b requires E2E_PG_CONTAINER to safely set a test SKU to available=1 on the clone DB");
    const origStock = stockSnapshot(skuLast.skuId);
    const cust7A = await createCustomerAccount(adminToken, "s7b1", { points: 0 });
    const cust7B = await createCustomerAccount(adminToken, "s7b2", { points: 0 });
    const ctx7A = await openCustomerContext(browser, cust7A);
    const ctx7B = await openCustomerContext(browser, cust7B);
    const p7A = await ctx7A.newPage();
    const p7B = await ctx7B.newPage();
    try {
      psql(`UPDATE ton_kho SET so_luong_vat_ly = 1, so_luong_tam_giu = 0, so_luong_kha_dung = 1 WHERE ma_sku = ${skuLast.skuId}`);
      await cust7A.client.req("POST", "/api/customer-commerce/cart/items", { body: { skuId: skuLast.skuId, quantity: 1 } });
      await cust7B.client.req("POST", "/api/customer-commerce/cart/items", { body: { skuId: skuLast.skuId, quantity: 1 } });
      await Promise.all([p7A.goto(`${cfg.baseUrl}/thanh-toan`), p7B.goto(`${cfg.baseUrl}/thanh-toan`)]);
      await Promise.all([waitForCheckoutReady(p7A), waitForCheckoutReady(p7B)]);

      const orderResps7b = [];
      for (const pg of [p7A, p7B]) {
        pg.on("response", async (r) => {
          if (r.request().method() === "POST" && r.url().includes("/api/customer-commerce/orders")) {
            orderResps7b.push({ status: r.status(), body: await r.text().catch(() => "") });
          }
        });
      }

      await Promise.all([p7A.locator(".co-submit").click(), p7B.locator(".co-submit").click()]);
      const dl7b = Date.now() + 8000;
      while (orderResps7b.length < 2 && Date.now() < dl7b) await p7A.waitForTimeout(100);
      await p7A.waitForTimeout(1000);

      const urlA = p7A.url();
      const urlB = p7B.url();
      const wonA = /\/don-hang\/\d+/.test(urlA);
      const wonB = /\/don-hang\/\d+/.test(urlB);
      const loserPage = wonA ? p7B : p7A;
      await snap(loserPage, "s07b-last-stock-loser.png");
      const loserErr = await loserPage.locator('.commerce-status.is-error, [role="alert"]').first().innerText().catch(() => "");
      const endStock = stockSnapshot(skuLast.skuId);
      t.diagnostic(`S7b wonA=${wonA} wonB=${wonB} loserErr=${loserErr} endStock=${JSON.stringify(endStock)} resps=${JSON.stringify(orderResps7b)}`);

      await step(t, "7b: 2 users racing last-stock SKU -> exactly 1 order, clear error for loser, stock never negative", async () => {
        assert.equal((await orderCount(cust7A.client)) + (await orderCount(cust7B.client)), 1, "exactly 1 order must succeed");
        assert.ok(wonA !== wonB, "exactly 1 tab must navigate to /don-hang/:id");
        assert.ok(loserErr.length > 0, "loser tab must display stock/quote error");
        assert.equal(endStock.available, 0);
        assert.equal(endStock.reserved, 1);
        assert.ok(endStock.available >= 0 && endStock.physical >= 0);
      });
      await step(t, "7b-ui: loser tab displays specific stock-out message instead of generic 400 fallback", async () => {
        assert.match(loserErr, /hết hàng|tồn kho|số lượng/i, `Generic fallback masked BFF stock error: "${loserErr}"`);
      });
    } finally {
      if (origStock) {
        psql(`UPDATE ton_kho SET so_luong_vat_ly = ${origStock.physical}, so_luong_tam_giu = ${origStock.reserved}, so_luong_kha_dung = ${origStock.available} WHERE ma_sku = ${skuLast.skuId}`);
      }
      await ctx7A.close();
      await ctx7B.close();
    }
  });

  test("S8: Logout in another tab mid-checkout → clear message, zero orphan holds", { timeout: 120000 }, async (t) => {
    const cust = await createCustomerAccount(adminToken, "s8", { points: 200 });
    const ctx = await openCustomerContext(browser, cust);
    const tab1 = await ctx.newPage();
    const tab2 = await ctx.newPage();
    try {
      await cust.client.req("POST", "/api/customer-commerce/cart/items", { body: { skuId: skuA.skuId, quantity: 1 } });
      await tab1.goto(`${cfg.baseUrl}/thanh-toan`);
      await waitForCheckoutReady(tab1);
      await tab1.locator('[role="switch"]').click();
      await waitForCheckoutReady(tab1);
      const stockBefore = stockSnapshot(skuA.skuId);

      // Logout in tab2
      await tab2.goto(`${cfg.baseUrl}/tai-khoan`);
      const logoutStatus = await tab2.evaluate(async () => {
        const r = await fetch("/api/customer-auth/logout", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
        return r.status;
      });
      assert.equal(logoutStatus, 200);

      // Submit in stale tab1
      await tab1.bringToFront();
      await tab1.locator(".co-submit").click();
      await tab1.waitForTimeout(2000);
      await snap(tab1, "s08-logout-mid-checkout.png");

      const alertTexts = await tab1.locator('[role="alert"]').allInnerTexts();
      t.diagnostic(`S8 url=${tab1.url()} alerts=${JSON.stringify(alertTexts)}`);

      await step(t, "8a: zero orders and zero orphan stock holds created after logout", async () => {
        assert.equal(await orderCount(cust.client), 0);
        assert.deepEqual(stockSnapshot(skuA.skuId), stockBefore);
      });

      await step(t, "8b: stale checkout tab shows clear session-expired message without false 'order may exist' warning", async () => {
        const combined = alertTexts.join(" | ");
        assert.match(combined, /đăng nhập/i, `Expected login/session prompt, got: ${combined}`);
        assert.doesNotMatch(combined, /Đơn có thể đã được tạo|Chưa rõ đơn/, `False uncertain-order alert on 401: ${combined}`);
      });
    } finally {
      await ctx.close();
    }
  });

  test("S9: Mua ngay then F5 on /thanh-toan, and Mua ngay then Back → other cart lines intact", { timeout: 120000 }, async (t) => {
    const cust = sharedCust;
    await cust.client.req("DELETE", "/api/customer-commerce/cart", { body: {} });
    const ctx = await openCustomerContext(browser, cust);
    const page = await ctx.newPage();
    try {
      await cust.client.req("POST", "/api/customer-commerce/cart/items", { body: { skuId: skuB.skuId, quantity: 1 } });
      await page.goto(`${cfg.baseUrl}/gio-hang`);
      await page.evaluate(([k, b]) => {
        localStorage.setItem(k, JSON.stringify({ selected: [b], known: [b] }));
      }, [SEL_KEY, skuB.skuId]);

      await page.goto(`${cfg.baseUrl}/san-pham/${productA}`);
      await page.waitForSelector(".cat-option-chip", { timeout: 10000 });
      await page.locator(`.cat-option-chip[aria-label="${skuA.size}"], .cat-option-chip[aria-label^="${skuA.size},"]`).first().click();
      await page.waitForSelector(".cat-buy-actions .cat-primary:not([disabled])", { timeout: 8000 });
      await Promise.all([
        page.waitForURL(new RegExp(`/thanh-toan\\?mua-ngay=${skuA.skuId}$`), { timeout: 15000 }),
        page.locator(".cat-buy-actions .cat-primary").click(),
      ]);
      await waitForCheckoutReady(page);
      assert.equal(await page.locator(".co-line").count(), 1);

      const quoteSkusAfterF5 = [];
      page.on("request", (req) => {
        if (req.method() === "POST" && req.url().includes("/api/customer-commerce/cart/quote")) {
          try { quoteSkusAfterF5.push(JSON.parse(req.postData() || "{}").selectedSkuIds); } catch { /* ignore */ }
        }
      });

      await page.reload({ waitUntil: "domcontentloaded" });
      await waitForCheckoutReady(page);
      await page.waitForTimeout(600);
      await snap(page, "s09-buy-now-after-f5.png");

      await step(t, "9a: F5 on /thanh-toan?mua-ngay keeps 1-line Buy Now scope and leaves other cart line untouched", async () => {
        assert.match(page.url(), new RegExp(`/thanh-toan\\?mua-ngay=${skuA.skuId}$`));
        assert.equal(await page.locator(".co-line").count(), 1);
        for (const ids of quoteSkusAfterF5.filter(Boolean)) {
          assert.deepEqual(ids, [skuA.skuId]);
        }
        const sel = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) || "null"), SEL_KEY);
        assert.ok(sel?.selected?.includes(skuB.skuId), `skuB must remain selected: ${JSON.stringify(sel)}`);
      });

      await page.goBack({ waitUntil: "domcontentloaded" });
      await page.waitForSelector("h1", { timeout: 15000 });
      const backUrl = page.url();

      await page.goto(`${cfg.baseUrl}/gio-hang`);
      await page.waitForSelector(".cart-select-all-label", { timeout: 15000 });
      await page.waitForTimeout(600);
      await snap(page, "s09-cart-after-back.png");

      const selAfterCart = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) || "null"), SEL_KEY);
      const buyNowSession = await page.evaluate((k) => sessionStorage.getItem(k), BUY_NOW_KEY);
      const cartAfter = res((await cust.client.req("GET", "/api/customer-commerce/cart")).j);
      t.diagnostic(`S9 backUrl=${backUrl} cartSkus=${JSON.stringify(cartAfter.items.map((i) => i.skuId))} selAfterCart=${JSON.stringify(selAfterCart)} buyNowSession=${buyNowSession}`);

      await step(t, "9b: Back from Mua ngay returns to PDP and keeps other cart line + selection intact", async () => {
        assert.match(backUrl, new RegExp(`/san-pham/${productA}`));
        assert.ok(cartAfter.items.some((i) => i.skuId === skuB.skuId), "skuB must still be in cart");
        assert.ok(selAfterCart?.selected?.includes(skuB.skuId), "skuB must still be selected");
      });
    } finally {
      await ctx.close();
    }
  });

  test("S10: OTP F5 on Step 2 (code entry) and Step 3 (new password) — recovery & no leaked ticket", { timeout: 180000 }, async (t) => {
    // 10a: F5 on Step 2
    const uA = await createCustomerAccount(adminToken, "s10a", { points: 0, withAddress: false });
    const ctxA = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctxA.addCookies([{ name: "fa-lang", value: "vi", url: cfg.baseUrl }]);
    const pageA = await ctxA.newPage();
    try {
      const logOff1 = fs.existsSync(BE_LOG_PATH) ? fs.statSync(BE_LOG_PATH).size : 0;
      await pageA.goto(`${cfg.baseUrl}/quen-mat-khau`);
      await pageA.locator("#forgot-email").fill(uA.email);
      await pageA.getByRole("button", { name: "Gửi mã" }).click();
      await pageA.locator("#forgot-otp").waitFor({ state: "visible" });
      const otp1 = await waitForOtpInLog(logOff1, uA.maskedEmail);

      await pageA.reload({ waitUntil: "domcontentloaded" });
      await pageA.waitForTimeout(500);
      await snap(pageA, "s10a-step2-after-f5.png");

      const stepAfterF5A = await pageA.locator("h1").innerText();
      // Attempt recovery immediately by re-submitting email during 60s cooldown
      await pageA.locator("#forgot-email").fill(uA.email);
      const [forgotRes] = await Promise.all([
        pageA.waitForResponse((r) => r.url().includes("/api/customer-auth/password/forgot")),
        pageA.getByRole("button", { name: "Gửi mã" }).click(),
      ]);
      const forgotJson = await forgotRes.json().catch(() => null);
      await pageA.waitForTimeout(400);
      const onStep2AfterResubmit = await pageA.locator("#forgot-otp").isVisible().catch(() => false);
      const err10a = await pageA.locator(".auth-status.is-error").innerText().catch(() => "");
      const docCookie10a = await pageA.evaluate(() => document.cookie);
      t.diagnostic(`S10a h1AfterF5="${stepAfterF5A}" forgotStatus=${forgotRes.status()} forgotJson=${JSON.stringify(forgotJson)} onStep2AfterResubmit=${onStep2AfterResubmit} err="${err10a}"`);

      let oldOtpStillWorksAfterResubmit = false;
      if (onStep2AfterResubmit) {
        await pageA.locator("#forgot-otp").fill(otp1);
        await pageA.locator("#forgot-new").waitFor({ state: "visible", timeout: 8000 }).then(() => { oldOtpStillWorksAfterResubmit = true; }).catch(() => {});
      }

      await step(t, "10a: no leaked ticket; record Step 2 F5 state & cooldown recovery behavior", async () => {
        assert.doesNotMatch(docCookie10a, /fa-reset-ticket/);
        assert.equal(new URL(pageA.url()).search, "");
        assert.ok(onStep2AfterResubmit && oldOtpStillWorksAfterResubmit,
          `Step 2 state lost on F5 (landed on "${stepAfterF5A}"); immediate re-submit got HTTP ${forgotRes.status()} (${err10a || JSON.stringify(forgotJson)}), onStep2=${onStep2AfterResubmit}, oldOtpWorks=${oldOtpStillWorksAfterResubmit}`);
      });
    } finally {
      await ctxA.close();
    }

    // 10b: F5 on Step 3
    const uB = await createCustomerAccount(adminToken, "s10b", { points: 0, withAddress: false });
    const ctxB = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctxB.addCookies([{ name: "fa-lang", value: "vi", url: cfg.baseUrl }]);
    const pageB = await ctxB.newPage();
    try {
      const logOff2 = fs.existsSync(BE_LOG_PATH) ? fs.statSync(BE_LOG_PATH).size : 0;
      await pageB.goto(`${cfg.baseUrl}/quen-mat-khau`);
      await pageB.locator("#forgot-email").fill(uB.email);
      await pageB.getByRole("button", { name: "Gửi mã" }).click();
      await pageB.locator("#forgot-otp").waitFor({ state: "visible" });
      const otp2 = await waitForOtpInLog(logOff2, uB.maskedEmail);
      await pageB.locator("#forgot-otp").fill(otp2);
      await pageB.locator("#forgot-new").waitFor({ state: "visible" });

      const cookiesBefore = await ctxB.cookies();
      const ticketCookie = cookiesBefore.find((c) => c.name === "fa-reset-ticket");
      assert.ok(ticketCookie && ticketCookie.httpOnly === true, "fa-reset-ticket cookie must be HttpOnly");

      await pageB.reload({ waitUntil: "domcontentloaded" });
      await pageB.waitForTimeout(500);
      await snap(pageB, "s10b-step3-after-f5.png");

      const h1AfterF5B = await pageB.locator("h1").innerText();
      const step3StillVisible = await pageB.locator("#forgot-new").isVisible().catch(() => false);
      const storageDump = await pageB.evaluate(() => ({
        docCookie: document.cookie,
        url: location.href,
        ls: Object.keys(localStorage).filter((k) => k.includes("reset") || k.includes("ticket")),
        ss: Object.keys(sessionStorage).filter((k) => k.includes("reset") || k.includes("ticket")),
      }));
      t.diagnostic(`S10b h1AfterF5="${h1AfterF5B}" step3Visible=${step3StillVisible} storage=${JSON.stringify(storageDump)}`);

      await step(t, "10b: no leaked reset ticket in JS/URL/storage; verify Step 3 F5 recovery", async () => {
        assert.doesNotMatch(storageDump.docCookie, /fa-reset-ticket/);
        assert.equal(new URL(storageDump.url).search, "");
        assert.equal(storageDump.ls.length, 0);
        assert.equal(storageDump.ss.length, 0);
        assert.ok(step3StillVisible, `Step 3 lost on F5: page reset to "${h1AfterF5B}" while HttpOnly fa-reset-ticket cookie remained unused in browser jar`);
      });
    } finally {
      await ctxB.close();
    }
  });
}, { write: true, needs: ["api"] });
