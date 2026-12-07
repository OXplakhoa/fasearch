import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  canSubmitRestore,
  formatBytes,
  formatLatency,
  formatUptime,
  RESTORE_CONFIRM_TEXT,
} from "../src/lib/admin-system-client.ts";

test("system formatters render readable units and guard invalid values", () => {
  assert.equal(formatBytes(null), "—");
  assert.equal(formatBytes(-1), "—");
  assert.equal(formatBytes(512), "512 B");
  assert.equal(formatBytes(1536), "1.5 KB");
  assert.equal(formatBytes(1024 * 1024 * 25), "25.0 MB");

  assert.equal(formatUptime(null), "—");
  assert.equal(formatUptime(42), "42s");
  assert.equal(formatUptime(125), "2m 5s");
  assert.equal(formatUptime(7320), "2h 2m");
  assert.equal(formatUptime(90060), "1d 1h 1m");

  assert.equal(formatLatency(null), "—");
  assert.equal(formatLatency(14.6), "15 ms");
});

test("restore confirmation requires password, exact RESTORE phrase, and idle state", () => {
  assert.equal(RESTORE_CONFIRM_TEXT, "RESTORE");
  assert.equal(canSubmitRestore("", "RESTORE", false), false);
  assert.equal(canSubmitRestore("secret", "restore", false), false);
  assert.equal(canSubmitRestore("secret", "RESTORE", true), false);
  assert.equal(canSubmitRestore("secret", " RESTORE ", false), true);
});

test("system admin page is gated to SYSTEM_ADMIN only in admin-frame and BFF", () => {
  const frameSource = fs.readFileSync(new URL("../src/components/admin-b/admin-frame.tsx", import.meta.url), "utf8");
  assert.match(frameSource, /href:\s*"\/quan-tri\/he-thong".*system:\s*true/);
  assert.match(frameSource, /pathname === "\/quan-tri\/he-thong"/);

  const bffSource = fs.readFileSync(new URL("../src/lib/server/admin-system.ts", import.meta.url), "utf8");
  assert.match(bffSource, /payload\?\.result\?\.role !== "SYSTEM_ADMIN"/);
});

test("the BFF polls the durable restore status without calling account identity", async (t) => {
  const { randomUUID } = await import("node:crypto");
  const { registerNextAlias } = await import("./helpers/next-alias.mjs");
  const { withFetch, jsonResponse, envelope } = await import("./helpers/fetch-mock.mjs");
  t.after(registerNextAlias());
  const { GET } = await import("../src/app/api/admin/system/backups/restore-status/route.ts");
  const { NextRequest } = await import("next/server.js");
  const key = randomUUID();
  const url = "https://admin.example.test/api/admin/system/backups/restore-status";
  const requests = [];
  await withFetch(async (input, init) => {
    requests.push({ path: new URL(input).pathname, method: init?.method ?? "GET", headers: new Headers(init?.headers) });
    return jsonResponse(envelope({ state: "FAILED", errorCode: "RESTORE_OUTCOME_UNKNOWN", preRestoreBackupId: 15 }));
  }, async () => {
    const response = await GET(new NextRequest(url, { headers: { "x-restore-status-key": key } }));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal((await response.json()).result.preRestoreBackupId, 15);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].path, "/api/v1/admin/system/backups/restore-progress");
    assert.equal(requests[0].method, "GET");
    assert.equal(requests[0].headers.get("x-restore-status-key"), key);
    assert.equal(requests[0].headers.get("authorization"), null);
  });
});

test("404 while polling a manual backup clears tracking without leaving a stale alert", async (t) => {
  const { JSDOM } = await import("jsdom");
  const { act, createElement } = await import("react");
  const { registerNextAlias } = await import("./helpers/next-alias.mjs");
  const { withFetch, jsonResponse, envelope } = await import("./helpers/fetch-mock.mjs");

  const { window } = new JSDOM('<div id="root"></div>', { url: "https://admin.example.test/quan-tri/he-thong" });
  t.after(() => window.close());
  window.HTMLDialogElement.prototype.showModal ??= function showModal() { this.open = true; };
  window.HTMLDialogElement.prototype.close ??= function close() { this.open = false; };
  for (const [key, value] of Object.entries({
    window,
    self: window,
    document: window.document,
    sessionStorage: window.sessionStorage,
    getComputedStyle: window.getComputedStyle.bind(window),
    IS_REACT_ACT_ENVIRONMENT: true,
  })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous);
      else Reflect.deleteProperty(globalThis, key);
    });
  }
  t.after(registerNextAlias({ components: true }));

  window.sessionStorage.setItem("fa-system-backup-job", "57");
  window.sessionStorage.setItem("fa-system-backup-request", "req-backup-57");

  const [{ createRoot }, { AdminIdentityContext }, { default: AdminSystemPage }] = await Promise.all([
    import("react-dom/client"),
    import("../src/components/admin-b/admin-frame.tsx"),
    import("../src/app/quan-tri/he-thong/page.tsx"),
  ]);
  const container = window.document.getElementById("root");
  const root = createRoot(container);
  let statusCalls = 0;
  let listCalls = 0;

  try {
    await withFetch(async (url) => {
      const path = new URL(String(url), "https://admin.example.test").pathname;
      if (path === "/api/admin/system/backups/57") {
        statusCalls += 1;
        return jsonResponse({ success: false, code: 404, message: "Not found" }, 404);
      }
      if (path === "/api/admin/system/backups") {
        listCalls += 1;
        return jsonResponse(envelope([]));
      }
      if (path === "/api/admin/system/health") {
        return jsonResponse(envelope({
          checkedAt: "2026-12-01T10:00:00Z",
          host: { cpuLoadPercent: 5, loadAverage1m: 0.2, cpuCores: 4, ramUsedMb: 1000, ramTotalMb: 8000, ramUsedPercent: 12.5, disks: [] },
          jvm: { heapUsedMb: 100, heapCommittedMb: 200, heapMaxMb: 512, heapUsedPercent: 19.5, uptimeSeconds: 60, javaVersion: "21" },
          app: { version: "0.0.1", buildTime: "2026-12-01", flywayVersion: "56" },
          services: [],
          integrations: [],
        }));
      }
      throw new Error(`Unexpected request: ${url}`);
    }, async () => {
      await act(async () => {
        root.render(createElement(AdminIdentityContext.Provider, { value: { id: 1, role: "SYSTEM_ADMIN", status: "ACTIVE", isDemo: false } }, createElement(AdminSystemPage)));
      });
      // Allow the 0ms sessionStorage bootstrap timeout and async poll/refresh effects to settle.
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 30));
      });
      assert.equal(statusCalls, 1);
      assert.ok(listCalls >= 1);
      assert.equal(window.sessionStorage.getItem("fa-system-backup-job"), null);
      assert.equal(window.sessionStorage.getItem("fa-system-backup-request"), null);
      assert.equal(container.querySelectorAll('[role="alert"]').length, 0);
    });
  } finally {
    await act(() => root.unmount());
  }
});
