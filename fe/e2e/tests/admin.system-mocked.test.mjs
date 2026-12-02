import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { launch, shotDir } from "../lib/browser.mjs";
import { cfg } from "../lib/config.mjs";

const base = cfg.baseUrl;
const enabled = process.env.E2E_SYSTEM_MOCKED === "1";
const shotPath = process.env.E2E_SYSTEM_SHOTS || (enabled ? shotDir("admin-system").dir : "");
const source = {
  id: 14, fileName: "fasearch-manual-20261130-081520-a4f19c2e.dump", kind: "MANUAL", status: "COMPLETED",
  sizeBytes: 49028432, createdBy: "admin-fixture", createdAt: "2026-11-30T08:15:20Z",
  completedAt: "2026-11-30T08:15:25Z", errorSummary: null, deletable: true, restorable: true,
};
const safety = {
  ...source, id: 15, fileName: "fasearch-pre-restore-20261130-081845-b3f8d615.dump", kind: "PRE_RESTORE", deletable: false,
};
const health = {
  checkedAt: "2026-11-30T08:16:00Z",
  host: {
    cpuLoadPercent: 23.8, availableProcessors: 8, systemLoadAverage: 1.12,
    ramUsedPercent: 44, ramUsedBytes: 9448928051, ramTotalBytes: 21474836480,
    disks: [
      { key: "backup", label: "Thư mục sao lưu", usedPercent: 31, usedBytes: 66871943000, totalBytes: 214748364800 },
      { key: "data", label: "Thư mục dữ liệu", usedPercent: 44, usedBytes: 94489280512, totalBytes: 214748364800 },
    ],
  },
  jvm: { heapUsedPercent: 38, heapUsedBytes: 385000000, heapMaxBytes: 1073741824, uptimeSeconds: 27419, javaVersion: "21.0.13" },
  app: { version: "0.0.1-SNAPSHOT", buildTime: "2026-11-30T08:01:00Z", flywayVersion: "54" },
  services: [
    { name: "postgresql", status: "UP", latencyMs: 4, detailCode: "PROBE_OK" },
    { name: "ai_search", status: "UP", latencyMs: 18, detailCode: "HTTP_STATUS", httpStatus: 200 },
    { name: "qdrant", status: "DOWN", latencyMs: 18, detailCode: "AI_UNREACHABLE" },
  ],
  integrations: [
    { name: "email", provider: "Brevo", mode: "brevo", configured: true },
    { name: "stripe", provider: "Stripe", mode: "test", configured: true },
    { name: "vnpay", provider: "VNPay", mode: "disabled", configured: false },
  ],
};

function op(operationId, state = "RUNNING", phase = "DRAINING", errorCode = null) {
  return {
    operationId, state, phase, errorCode, targetBackupId: source.id, targetFileName: source.fileName,
    startedAt: "2026-11-30T08:16:00Z", finishedAt: state === "RUNNING" ? null : "2026-11-30T08:16:08Z",
    preRestoreBackupId: state === "RUNNING" ? null : safety.id,
    preRestoreFileName: state === "RUNNING" ? null : safety.fileName, paymentOrderIds: [], paymentConflictCount: 0,
  };
}

async function setup(browser, options = {}) {
  const { lang = "en", theme = "light", width = 1440, routes = {}, demo = false } = options;
  const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: "reduce" });
  await context.addCookies([{ name: "fa-lang", value: lang, url: base }]);
  await context.addInitScript(({ theme }) => localStorage.setItem("fasearch-admin-theme", theme), { theme });
  await context.route(/\/api\//, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const key = `${request.method()} ${url.pathname}`;
    const ok = (result, status = 200) => route.fulfill({ status, json: { success: true, result } });
    const fail = (status, code) => route.fulfill({ status, json: { success: false, errorCode: code, message: "backend message fixture" } });
    const identity = () => route.fulfill({ json: { success: true, identity: { id: 4, username: "admin-fixture", role: "ADMIN", status: "ACTIVE", isDemo: demo } } });
    if (routes[key]) {
      await routes[key]({ request, url, ok, fail, identity });
    } else if (url.pathname === "/api/customer-auth/me") {
      await identity();
    } else if (url.pathname === "/api/admin/system/health") {
      await ok(health);
    } else if (url.pathname === "/api/admin/system/backups" && request.method() === "GET") {
      await ok(demo ? [{ ...source, createdBy: null, deletable: false, restorable: false }] : [safety, source]);
    } else if (url.pathname === "/api/admin/notifications" && request.method() === "GET") {
      await ok({ items: [], unreadCount: 0 });
    } else if (request.method() === "GET") {
      await ok({ content: [], totalElements: 0, unreadCount: 0 });
    } else {
      await route.abort("blockedbyclient");
    }
  });
  const page = await context.newPage();
  await page.goto(`${base}/quan-tri/he-thong`, { timeout: 60000 });
  await page.getByRole("tab", { name: lang === "en" ? "Health" : "Tình trạng", exact: true }).waitFor();
  return { context, page };
}

async function screenshot(page, file) {
  await mkdir(shotPath, { recursive: true });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  await page.screenshot({
    path: path.join(shotPath, file), fullPage: true, animations: "disabled",
    style: "nextjs-portal { display: none; }",
  });
}

async function backups(page, lang = "en") {
  const key = lang === "en" ? "Backup & restore" : "Sao lưu & khôi phục";
  await page.getByRole("tab", { name: key, exact: true }).click();
  await page.getByText(source.fileName, { exact: true }).waitFor();
}

function sourceRow(page) {
  return page.getByRole("row").filter({ hasText: source.fileName });
}

async function submit(page, dialog) {
  await dialog.locator("input[type=password]").fill("fixture-password");
  await dialog.locator("input[type=text]").fill("RESTORE");
  await dialog.locator("button[type=submit]").click();
}

test("system tabs and mobile table headers are accessible in both locales and themes", { skip: !enabled, timeout: 120000 }, async (t) => {
  const browser = await launch();
  t.after(() => browser.close());
  for (const [lang, theme, width] of [["vi", "light", 1440], ["en", "dark", 1440], ["en", "light", 390], ["en", "dark", 390]]) {
    const warmup = lang === "vi";
    let refreshed = false;
    const routes = warmup ? {
      "GET /api/admin/system/health": ({ ok }) => ok({
        ...health, host: { ...health.host, cpuLoadPercent: refreshed ? 0 : -1 }, app: { ...health.app, buildTime: "" },
      }),
    } : {};
    const { context, page } = await setup(browser, { lang, theme, width, routes });
    assert.equal(await page.locator("html").getAttribute("lang"), lang);
    await page.getByText("PostgreSQL", { exact: true }).waitFor();
    await page.getByText(lang === "vi" ? "Không truy cập được qua dịch vụ AI" : "Unreachable through AI search", { exact: true }).waitFor();
    if (warmup) {
      const cpu = page.locator(".sys-metric-val").first();
      assert.equal(await cpu.innerText(), "—");
      refreshed = true;
      await page.getByRole("button", { name: "Làm mới", exact: true }).click();
      await page.locator(".sys-metric-val").filter({ hasText: /^0\.0%$/ }).waitFor();
      assert.equal(await page.getByText("Thời điểm build", { exact: true }).count(), 0);
    } else {
      assert.equal(await page.getByText("Build time", { exact: true }).count(), 1);
    }
    await screenshot(page, `health-${lang}-${theme}-${width}.png`);
    const first = page.getByRole("tab").first();
    const second = page.getByRole("tab").last();
    assert.equal(await second.getAttribute("tabindex"), "-1");
    await first.focus();
    await page.keyboard.press("ArrowRight");
    await page.getByText(source.fileName, { exact: true }).waitFor();
    assert.equal(await second.getAttribute("aria-selected"), "true");
    assert.equal(await page.evaluate(() => document.activeElement.id), await second.getAttribute("id"));
    await page.keyboard.press("Home");
    assert.equal(await first.getAttribute("aria-selected"), "true");
    await page.keyboard.press("End");
    assert.equal(await second.getAttribute("aria-selected"), "true");
    if (lang === "en") {
      const table = page.getByRole("tabpanel", { name: "Backup & restore" }).getByRole("table");
      assert.match(await table.ariaSnapshot(), /columnheader "Size"/);
      assert.match(await table.ariaSnapshot(), /columnheader "Created by"/);
    }
    await screenshot(page, `backups-${lang}-${theme}-${width}.png`);
    await sourceRow(page).getByRole("button", { name: lang === "en" ? "Restore" : "Khôi phục dữ liệu", exact: true }).click();
    await page.getByRole("dialog").waitFor();
    await screenshot(page, `restore-form-${lang}-${theme}-${width}.png`);
    await context.close();
  }
});

test("a lost restore response still shows progress and the fenced result after reload", { skip: !enabled, timeout: 65000 }, async (t) => {
  const browser = await launch();
  t.after(() => browser.close());
  const id = randomUUID();
  let submissions = 0;
  let polls = 0;
  let key;
  let maintenance = false;
  const { page } = await setup(browser, {
    width: 390, theme: "dark",
    routes: {
      "GET /api/customer-auth/me": ({ fail, identity }) => maintenance
        ? fail(503, "RESTORE_MAINTENANCE") : identity(),
      [`POST /api/admin/system/backups/${source.id}/restore`]: ({ request, fail }) => {
        submissions += 1;
        key = request.headers()["idempotency-key"];
        assert.ok(key);
        return fail(503, "SYSTEM_UNAVAILABLE");
      },
      "GET /api/admin/system/backups/restore-status": ({ request, ok, fail }) => {
        assert.equal(request.headers()["x-restore-status-key"], key);
        polls += 1;
        if (polls === 1) return fail(404, "RESOURCE_NOT_FOUND");
        if (polls === 2) return ok(op(id, "RUNNING", "PREFLIGHT"));
        return ok(op(id, "FAILED", "RESTORING_DATABASE", "RESTORE_OUTCOME_UNKNOWN"));
      },
    },
  });
  await backups(page);
  await sourceRow(page).getByRole("button", { name: "Restore", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await submit(page, dialog);
  await dialog.getByRole("status").getByText("Check the backup").waitFor();
  assert.equal(await dialog.getByRole("status").getAttribute("aria-atomic"), "true");
  await dialog.getByRole("status").getByText("Restore outcome unconfirmed. The system is in maintenance.").waitFor();
  assert.equal(await dialog.getByRole("button", { name: "Try again" }).count(), 0);
  await screenshot(page, "restore-recovery-en-dark-390.png");

  maintenance = true;
  await page.reload();
  await page.getByRole("status").getByText("Restore outcome unconfirmed. The system is in maintenance.").waitFor();
  await page.getByText(safety.fileName, { exact: false }).waitFor();
  assert.equal(submissions, 1);
  await screenshot(page, "restore-recovery-reloaded-en-dark-390.png");
});

test("manual backup keeps tracking a running job and reuses its key after a lost response", { skip: !enabled, timeout: 65000 }, async (t) => {
  const browser = await launch();
  t.after(() => browser.close());
  const keys = [];
  let statusReads = 0;
  const job = { ...source, id: 56, fileName: "fasearch-manual-fixture.dump", status: "RUNNING", restorable: false };
  const { page } = await setup(browser, {
    routes: {
      "POST /api/admin/system/backups": ({ request, ok, fail }) => {
        keys.push(request.headers()["idempotency-key"]);
        return keys.length === 1 ? fail(503, "SYSTEM_UNAVAILABLE") : ok(job, 202);
      },
      "GET /api/admin/system/backups/56": ({ ok }) => {
        statusReads += 1;
        return ok(statusReads < 2 ? job : { ...job, status: "COMPLETED", restorable: true });
      },
    },
  });
  await backups(page);
  const create = page.getByRole("button", { name: "Create backup" });
  await create.click();
  await page.getByRole("alert").getByText("Couldn’t create backup.").waitFor();
  await create.click();
  await page.getByText(job.fileName, { exact: true }).waitFor();
  const running = page.getByRole("button", { name: "Backing up…" });
  assert.ok(await running.isDisabled());
  await page.getByText(/Backup .*fixture.* created/).waitFor();
  assert.equal(keys.length, 2);
  assert.equal(keys[0], keys[1]);
  assert.equal(statusReads, 2);
});

test("backup polling can sign in, resume the tracked job, and clear a missing job", { skip: !enabled, timeout: 65000 }, async (t) => {
  const browser = await launch();
  t.after(() => browser.close());
  const job = { ...source, id: 57, fileName: "fasearch-recoverable-fixture.dump", status: "RUNNING", restorable: false };
  let authenticated = true;
  let statusReads = 0;
  const { page } = await setup(browser, {
    routes: {
      "GET /api/customer-auth/me": ({ identity, fail }) => authenticated ? identity() : fail(401, "AUTH_REQUIRED"),
      "POST /api/customer-auth/login": ({ identity }) => { authenticated = true; return identity(); },
      "POST /api/admin/system/backups": ({ ok }) => ok(job, 202),
      "GET /api/admin/system/backups/57": ({ fail }) => fail(++statusReads === 1 ? 401 : 404, "BACKUP_STATUS"),
    },
  });
  await backups(page);
  await page.getByRole("button", { name: "Create backup" }).click();
  const signin = page.getByRole("alert").getByRole("link", { name: "Sign in" });
  await signin.waitFor();
  authenticated = false;
  const loginReady = page.waitForResponse((response) =>
    new URL(response.url()).pathname === "/api/customer-auth/me" &&
    new URL(response.request().headers().referer ?? base).pathname === "/dang-nhap");
  await signin.click();
  await loginReady;
  const identifier = page.locator("#login-username");
  assert.equal(await identifier.getAttribute("type"), "text");
  assert.equal(await identifier.getAttribute("inputmode"), "text");
  assert.equal(await identifier.getAttribute("autocomplete"), "username");
  await identifier.fill("admin-fixture");
  await page.locator("#login-password").fill("fixture-password");
  await page.locator("form.auth-form button[type=submit]").click();
  await page.waitForURL("**/quan-tri/he-thong");
  await page.getByRole("button", { name: "Create backup" }).waitFor();
  assert.equal(await page.getByRole("button", { name: "Create backup" }).isEnabled(), true);
  assert.equal(statusReads, 2);
  assert.equal(await page.locator('[role="alert"]:not(#__next-route-announcer__)').count(), 0);
});

test("disabled restore status and incorrect password are localized", { skip: !enabled, timeout: 65000 }, async (t) => {
  const browser = await launch();
  t.after(() => browser.close());
  for (const [lang, disabled, invalid] of [
    ["vi", "Không thể khôi phục", "Mật khẩu quản trị viên không đúng."],
    ["en", "Restore unavailable", "The administrator password is incorrect."],
  ]) {
    const { context, page } = await setup(browser, {
      lang,
      routes: {
        "GET /api/admin/system/backups": ({ ok }) => ok([{ ...safety, restorable: false }, source]),
        [`POST /api/admin/system/backups/${source.id}/restore`]: ({ fail }) => fail(400, "RESTORE_PASSWORD_INVALID"),
      },
    });
    await backups(page, lang);
    assert.equal(await page.getByRole("button", { name: disabled, exact: true }).isDisabled(), true);
    await screenshot(page, `restore-disabled-${lang}-light-1440.png`);
    await sourceRow(page).getByRole("button", { name: lang === "en" ? "Restore" : "Khôi phục dữ liệu", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await submit(page, dialog);
    await dialog.getByRole("alert").getByText(invalid, { exact: true }).waitFor();
    await context.close();
  }
});

test("demo sees the backup list without requesting restore status", { skip: !enabled, timeout: 40000 }, async (t) => {
  const browser = await launch();
  t.after(() => browser.close());
  let polls = 0;
  const { page } = await setup(browser, {
    demo: true,
    routes: { "GET /api/admin/system/backups/restore-status": ({ fail }) => { polls += 1; return fail(403, "DEMO_READ_ONLY"); } },
  });
  await backups(page);
  assert.ok(await sourceRow(page).getByRole("button", { name: "Restore", exact: true }).isDisabled());
  assert.equal(await page.getByText("admin-fixture", { exact: true }).count(), 0);
  assert.equal(polls, 0);
});
