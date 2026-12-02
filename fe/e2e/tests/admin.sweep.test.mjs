// [admin] ADMIN route sweep (1440 + 390), layout/links scan, filter-reset behaviour, injected-503
// recovery states and product-form states. Read-only against the server (the 503 cases are browser-side
// request interception). Ported from admin-quality-pass-20261105/live/{audit/audit-admin,layout-links,
// reset-checks,state-checks,product-state-checks}.mjs.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { cfg } from "../lib/config.mjs";
import { suite } from "../lib/suite.mjs";
import { launch, loginContext } from "../lib/browser.mjs";
import { step } from "../lib/steps.mjs";
import { loadState } from "../lib/state.mjs";

const SPECS = [["orders", "/api/admin/orders?page=0&size=10", "don-hang", "id"], ["customers", "/api/admin/customers?page=0&size=10", "khach-hang", "id"], ["employees", "/api/admin/employees?page=0&size=10", "nhan-vien", "id"], ["products", "/api/admin/catalog/products?page=0&size=10", "san-pham", "id"], ["stock", "/api/admin/stock?page=0&size=10", "ton-kho", "skuId"], ["imports", "/api/admin/imports?page=0&size=10", "phieu-nhap", "receiptId"], ["exports", "/api/admin/exports?page=0&size=10", "phieu-xuat", "receiptId"], ["stocktakes", "/api/admin/stocktakes?page=0&size=10", "kiem-ke", "stocktakeId"], ["drafts", "/api/admin/catalog/drafts?page=0&size=10", "san-pham/nhap", "id"]];
const STATIC = ["", "don-hang", "khach-hang", "khach-hang/moi", "nhan-vien", "nhan-vien/moi", "tai-khoan-noi-bo", "san-pham", "san-pham/new", "danh-muc", "ton-kho", "phieu-nhap", "phieu-nhap/moi", "phieu-xuat", "phieu-xuat/moi", "kiem-ke", "kiem-ke/moi", "khuyen-mai", "chinh-sach-diem", "bao-cao", "nhat-ky", "tai-khoan"];
const REDIRECTS = { "/quan-tri/tai-khoan": "/quan-tri/tai-khoan-noi-bo" };

suite("admin", "ADMIN sweep, layout, states", () => {
  let browser, admin;
  before(async () => { browser = await launch(); admin = await loginContext(browser, "ADMIN"); });
  after(async () => { await admin?.c.close(); await browser?.close(); });

  async function api(path) { const r = await admin.req(path); let items = r.data?.content ?? r.data ?? []; if (!Array.isArray(items)) items = items.drafts ?? []; return { http: r.http, items }; }

  test("route sweep: status, final path, console/page errors, failed responses, overflow, labels, clipping, tokens", { timeout: 900000 }, async (t) => {
    const routes = [...STATIC]; const idRoutes = new Set();
    for (const [, path, route, key] of SPECS) {
      const { items } = await api(path); const it = items[0]; const id = it?.[key] ?? it?.draftId ?? it?.orderId;
      if (id) { routes.push(`${route}/${id}`); if (route === "san-pham") routes.push(`${route}/${id}/sua`, `${route}/${id}/xem-truoc`); }
    }
    const st = loadState(); for (const r of st.adminRoutes ?? []) if (!routes.includes(r)) routes.push(r); // ids created by the write suite (if it ran earlier)
    const linkSet = new Set();
    for (const width of [1440, 390]) {
      const p = await admin.c.newPage(); await p.setViewportSize({ width, height: width === 390 ? 844 : 900 }); p.setDefaultTimeout(12000);
      let errors = [], failed = [];
      p.on("pageerror", (e) => errors.push(e.message));
      p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
      p.on("response", (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${new URL(r.url()).pathname}`); });
      for (const route of routes) {
        errors = []; failed = [];
        const url = "/quan-tri" + (route ? "/" + route : "");
        await step(t, `${url} @${width}`, async () => {
          const res = await p.goto(cfg.baseUrl + url, { waitUntil: "domcontentloaded", timeout: 30000 });
          await p.locator("main h1").first().waitFor();
          await p.waitForLoadState("networkidle", { timeout: 6000 }).catch((error) => {
            if (error.name !== "TimeoutError") throw error;
          });
          await p.waitForTimeout(350);
          const dom = await p.evaluate(() => {
            const main = document.querySelector("main") || document.body;
            function housedInScroller(element) {
              for (let parent = element.parentElement; parent && parent !== main; parent = parent.parentElement) {
                if (!/^(auto|scroll)$/.test(getComputedStyle(parent).overflowX)) continue;
                const bounds = parent.getBoundingClientRect();
                return bounds.left >= -2 && bounds.right <= innerWidth + 2;
              }
              return false;
            }
            const overflow = [...main.querySelectorAll("*")].filter((e) => { const b = e.getBoundingClientRect(), s = getComputedStyle(e); return b.width > 0 && (b.right > innerWidth + 2 || b.left < -2) && s.position !== "fixed" && !e.closest(".sr-only,.s1-sr") && !housedInScroller(e); }).slice(0, 5).map((e) => `${e.tagName}.${String(e.className).slice(0, 30)}`);
            const unlabeled = [...main.querySelectorAll("button,input,select,textarea")].filter((e) => !(e.tagName === "INPUT" && e.type === "hidden") && !(e.tagName === "INPUT" && e.getAttribute("aria-hidden") === "true" && e.tabIndex === -1) && !e.getAttribute("aria-label") && !e.getAttribute("aria-labelledby") && !e.labels?.length && !e.textContent?.trim() && !e.getAttribute("title")).map((e) => e.outerHTML.slice(0, 80));
            const clip = [...main.querySelectorAll("*")].filter((e) => { const s = getComputedStyle(e), b = e.getBoundingClientRect(); return e.children.length === 0 && e.textContent.trim() && b.width > 0 && (e.scrollWidth > e.clientWidth + 2 || e.scrollHeight > e.clientHeight + 2) && ["hidden", "clip"].includes(s.overflow) && s.textOverflow !== "ellipsis" && !e.closest(".table-scroll") && b.width > 1 && e.clientWidth > 1; }).slice(0, 5).map((e) => e.textContent.slice(0, 60));
            const occluded = [...document.querySelectorAll("main button,main a,main input,main select")].map((e, index) => {
              const closed = e.closest("details:not([open])");
              if (e.matches(":disabled") || (closed && !closed.querySelector(":scope > summary")?.contains(e))) return null;
              const rect = e.getBoundingClientRect();
              if (rect.width < 2 || rect.height < 2 || rect.top < 70 || rect.bottom > innerHeight || rect.left < 0 || rect.right > innerWidth) return null;
              const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
              if (!hit || e.contains(hit) || hit.contains(e)) return null;
              return { index, label: (e.textContent || e.getAttribute("aria-label") || e.id).trim().slice(0, 60), stickyFooter: !!hit.closest(".action-bar") };
            }).filter(Boolean).slice(0, 5);
            return { overflow, unlabeled, clip, occluded, documentOverflow: document.documentElement.scrollWidth - innerWidth, tokens: /\b(?:undefined|NaN|Invalid Date)\b/.test(main.innerText), links: [...main.querySelectorAll("a[href]")].map((e) => e.getAttribute("href")) };
          });
          for (const h of dom.links) if (h.startsWith("/quan-tri")) linkSet.add(h);
          const want = REDIRECTS[url] ?? url;
          const final = new URL(p.url()).pathname;
          const problems = [];
          if (res.status() !== 200) problems.push(`http ${res.status()}`);
          if (final !== want) problems.push(`final path ${final} (want ${want})`);
          if (errors.length) problems.push("console/page errors: " + [...new Set(errors)].slice(0, 3).join(" | ").slice(0, 300));
          if (failed.length) problems.push("failed responses: " + [...new Set(failed)].slice(0, 4).join(", "));
          if (dom.overflow.length) problems.push("horizontal overflow: " + dom.overflow.join(", "));
          if (dom.documentOverflow > 0) problems.push(`document overflows by ${dom.documentOverflow}px`);
          if (dom.unlabeled.length) problems.push("unlabeled controls: " + dom.unlabeled.join(" ; "));
          if (dom.clip.length) problems.push("clipped text: " + dom.clip.join(" | "));
          for (const control of dom.occluded) {
            if (control.stickyFooter) {
              // A sticky action bar can cover an element at one scroll position.
              // The pointer trial still fails if the element cannot be reached.
              const element = p.locator("main button,main a,main input,main select").nth(control.index);
              try { await element.click({ trial: true, timeout: 2000 }); continue; } catch { /* unreachable */ }
            }
            problems.push(`occluded control: ${control.label}`);
          }
          if (dom.tokens) problems.push("unresolved undefined/NaN/Invalid Date text");
          assert.equal(problems.length, 0, problems.join("; "));
        });
      }
      await p.close();
    }
    for (const h of linkSet) {
      const r = await admin.c.request.head(cfg.baseUrl + h);
      await step(t, `link ${h} resolves`, () => assert.ok(r.status() < 400, `http ${r.status()}`));
    }
  });

  test("filter reset buttons clear the query", { timeout: 300000 }, async (t) => {
    const p = await admin.c.newPage(); p.setDefaultTimeout(6000);
    for (const [route, input, endpoint] of [
      ["don-hang", "#admin-order-search", "orders"],
      ["khach-hang", "#cust-search", "customers"],
      ["nhan-vien", "#emp-search", "employees"],
      ["tai-khoan-noi-bo", "#ia-search", "accounts"],
      ["san-pham", "#p-keyword", "catalog/products"],
      ["ton-kho", "#st-keyword", "stock"],
      ["phieu-nhap", "#im-code", "imports"],
      ["phieu-xuat", "#ex-code", "exports"],
      ["kiem-ke", "#st-code", "stocktakes"],
    ]) {
      await step(t, `reset clears filter on ${route}`, async () => {
        await p.goto(cfg.baseUrl + "/quan-tri/" + route, { waitUntil: "networkidle" });
        const sel = p.locator(input);
        const isFiltered = (r) => new URL(r.url()).search.includes("NO_MATCH_E2E_SUITE");
        const isEndpoint = (r) => new URL(r.url()).pathname === "/api/admin/" + endpoint;
        const [filtered] = await Promise.all([
          p.waitForResponse((r) => isEndpoint(r) && isFiltered(r)),
          sel.fill("NO_MATCH_E2E_SUITE"),
        ]);
        assert.ok(filtered.ok(), "filter request failed");
        const reset = p.getByRole("button", { name: route === "nhan-vien" ? "Xóa từ khóa" : "Đặt lại", exact: true });
        const [cleared] = await Promise.all([
          p.waitForResponse((r) => isEndpoint(r) && !isFiltered(r)),
          reset.click(),
        ]);
        assert.ok(cleared.ok(), "reset request failed");
        assert.equal(await sel.inputValue(), "");
      });
    }
    await p.close();
  });

  test("injected 503 on each admin API shows an error with working retry; auth outage is not 'no permission'", { timeout: 600000 }, async (t) => {
    const p = await admin.c.newPage(); p.setDefaultTimeout(5000);
    for (const [route, endpoint] of [["", "/api/admin/overview"], ["don-hang", "/api/admin/orders"], ["khach-hang", "/api/admin/customers"], ["nhan-vien", "/api/admin/employees"], ["tai-khoan-noi-bo", "/api/admin/accounts"], ["san-pham", "/api/admin/catalog/products"], ["danh-muc", "/api/admin/catalog/categories"], ["ton-kho", "/api/admin/stock"], ["phieu-nhap", "/api/admin/imports"], ["phieu-xuat", "/api/admin/exports"], ["kiem-ke", "/api/admin/stocktakes"], ["khuyen-mai", "/api/admin/promotions"], ["chinh-sach-diem", "/api/admin/loyalty/policies/current"], ["bao-cao", "/api/admin/reports/overview"]]) {
      await step(t, `503 on ${endpoint}: error + retry + recovery`, async () => {
        const pattern = (u) => u.pathname === endpoint;
        await p.route(pattern, (r) => r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ success: false, message: "Dịch vụ tạm thời không sẵn sàng (E2E injected 503)" }) }));
        try {
          await Promise.all([
            p.waitForResponse((r) => pattern(new URL(r.url())) && r.status() === 503),
            p.goto(cfg.baseUrl + "/quan-tri" + (route ? "/" + route : ""), { waitUntil: "domcontentloaded" }),
          ]);
          const error = p.getByText("Dịch vụ tạm thời không sẵn sàng (E2E injected 503)", { exact: true }).first();
          const retry = p.locator("main").getByRole("button", { name: /Thử lại|Tải lại/ }).first();
          await retry.waitFor();
          assert.ok(await error.isVisible() || await p.locator("main [role=alert]").first().isVisible(), "no visible error");
          await p.unroute(pattern);
          const [recovered] = await Promise.all([
            p.waitForResponse((r) => pattern(new URL(r.url())) && r.ok()),
            retry.click(),
          ]);
          assert.equal(recovered.status(), 200);
          await error.waitFor({ state: "hidden" });
        } finally { await p.unroute(pattern).catch(() => {}); }
      });
    }
    await step(t, "auth outage (503 on /me) offers retry and is not shown as 'Không có quyền truy cập'", async () => {
      await p.route((u) => u.pathname === "/api/customer-auth/me", (r) => r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ success: false, message: "E2E auth outage" }) }));
      try {
        await p.goto(cfg.baseUrl + "/quan-tri", { waitUntil: "networkidle" });
        const text = await p.locator("body").innerText(); const retry = p.getByRole("button", { name: /Thử lại/ });
        assert.ok(!text.includes("Không có quyền truy cập"), "outage misclassified as denied");
        assert.ok((await retry.count()) > 0, "no retry control");
        await p.unrouteAll({ behavior: "wait" });
        await retry.first().click(); await p.waitForTimeout(1500);
        assert.equal(await p.locator(".admB .shell").count(), 1, "shell did not recover");
      } finally { await p.unrouteAll({ behavior: "ignoreErrors" }).catch(() => {}); }
    });
    await p.close();
  });

  test("product form: category outage/empty states finish loading", { timeout: 300000 }, async (t) => {
    const p = await admin.c.newPage(); await p.setViewportSize({ width: 390, height: 844 }); p.setDefaultTimeout(6000);
    for (const [route, status] of [["new", 503], ["new", 200], ["__FIRST__/sua", 200]]) {
      await step(t, `product-state ${route} categories=${status}`, async () => {
        let r = route;
        if (r.startsWith("__FIRST__")) { const { items } = await api("/api/admin/catalog/products?page=0&size=1"); r = String(items[0].id) + r.slice("__FIRST__".length); }
        const pattern = (u) => u.pathname === "/api/admin/catalog/categories";
        await p.route(pattern, (x) => x.fulfill({ status, contentType: "application/json", body: JSON.stringify(status === 200 ? { success: true, result: [] } : { success: false, message: "E2E injected category outage" }) }));
        try {
          await p.goto(cfg.baseUrl + "/quan-tri/san-pham/" + r, { waitUntil: "networkidle" });
          const text = await p.locator("main").innerText(); const recovery = await p.getByRole("button", { name: /Thử lại/ }).count(); const link = await p.locator('main a[href="/quan-tri/danh-muc"]').count();
          assert.ok(!text.includes("Đang tải"), "stuck loading"); assert.ok(status === 503 ? recovery > 0 : link > 0, status === 503 ? "no retry" : "no link to category management");
        } finally { await p.unroute(pattern).catch(() => {}); }
      });
    }
    await p.close();
  });
});
