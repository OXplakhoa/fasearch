import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { accountAllowsGuest, isAccountNavActive, isAccountPath } from "../src/lib/account-routes.ts";
import { registerNextAlias } from "./helpers/next-alias.mjs";
import { jsonResponse, withFetch } from "./helpers/fetch-mock.mjs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const identity = { id: 7, username: "khach", email: "k@example.test", role: "CUSTOMER", status: "ACTIVE", createdAt: "2026-01-01T00:00:00Z" };

describe("account frame routing", () => {
  it("covers every sidebar destination and nothing else", () => {
    for (const p of ["/tai-khoan", "/tai-khoan/diem-thuong", "/don-hang", "/don-hang/12", "/yeu-thich", "/lich-su-ai", "/voucher"]) {
      assert.equal(isAccountPath(p), true, p);
    }
    for (const p of ["/", "/uu-dai", "/thanh-toan", "/tai-khoan-x", "/quan-tri/don-hang", null]) {
      assert.equal(isAccountPath(p), false, String(p));
    }
  });
  it("only favourites and vouchers are guest-readable", () => {
    assert.equal(accountAllowsGuest("/yeu-thich"), true);
    assert.equal(accountAllowsGuest("/voucher"), true);
    assert.equal(accountAllowsGuest("/don-hang"), false);
    assert.equal(accountAllowsGuest("/tai-khoan"), false);
  });
  it("keeps the orders item active on order detail", () => {
    assert.equal(isAccountNavActive("/don-hang/5", "/don-hang"), true);
    assert.equal(isAccountNavActive("/yeu-thich", "/don-hang"), false);
  });
  it("pages no longer mount their own account shell", () => {
    for (const f of ["don-hang/page.tsx", "don-hang/[id]/page.tsx", "yeu-thich/page.tsx", "lich-su-ai/page.tsx", "voucher/page.tsx"]) {
      const src = read(`src/app/${f}`);
      assert.doesNotMatch(src, /StorefrontShell|AccountCenterShell/, f);
    }
    assert.match(read("src/app/layout.tsx"), /<AccountFrameGate>/);
  });
});

describe("account identity reuse", () => {
  it("serves repeated navigation from memory with a single /me, refetches after invalidation", async (t) => {
    t.after(registerNextAlias({ components: true }));
    const { getAccountIdentity, invalidateAccountIdentity } = await import("../src/lib/account-identity-cache.ts");
    globalThis.document = { cookie: "" };
    globalThis.location = { protocol: "https:" };
    let calls = 0;
    await withFetch(async () => { calls += 1; return jsonResponse({ success: true, identity }); }, async () => {
      invalidateAccountIdentity();
      const first = await getAccountIdentity();
      const second = await getAccountIdentity();
      const third = await getAccountIdentity();
      assert.equal(first.id, 7);
      assert.equal(second, first);
      assert.equal(third, first);
      assert.equal(calls, 1);
      invalidateAccountIdentity();
      await getAccountIdentity();
      assert.equal(calls, 2);
    });
  });
});

describe("account identity failure handling", () => {
  const setup = async (t) => {
    t.after(registerNextAlias({ components: true }));
    globalThis.document = { cookie: "" };
    globalThis.location = { protocol: "https:" };
    return import("../src/lib/account-identity-cache.ts");
  };
  it("503 is an error (identity kept, no redirect); 401 is signed-out", async (t) => {
    const c = await setup(t);
    c.invalidateAccountIdentity();
    await withFetch(async () => jsonResponse({ message: "down" }, 503), async () => {
      assert.deepEqual(await c.loadAccountIdentity({ force: true }), { state: "error" });
    });
    await withFetch(async () => { throw new TypeError("network"); }, async () => {
      assert.deepEqual(await c.loadAccountIdentity({ force: true }), { state: "error" });
    });
    await withFetch(async () => jsonResponse({ message: "no" }, 401), async () => {
      assert.deepEqual(await c.loadAccountIdentity({ force: true }), { state: "signedout" });
    });
    const src = read("src/components/storefront/account-center-frame.tsx");
    assert.match(src, /state === "signedout" && !allowGuest/);
    assert.doesNotMatch(src, /state === "error"[^\n]*router\.replace/);
  });
  it("a failed revalidation does not turn a known identity into signed-out", async (t) => {
    const c = await setup(t);
    c.invalidateAccountIdentity();
    await withFetch(async () => jsonResponse({ success: true, identity }), async () => {
      assert.equal((await c.loadAccountIdentity()).state, "ready");
    });
    await withFetch(async () => jsonResponse({}, 502), async () => {
      assert.equal((await c.loadAccountIdentity({ force: true })).state, "error");
    });
  });
  it("revalidates on demand (focus) and after the TTL, reuses within it", async (t) => {
    const c = await setup(t);
    c.invalidateAccountIdentity();
    let calls = 0;
    const realNow = Date.now;
    let clock = 1_000_000;
    Date.now = () => clock;
    try {
      await withFetch(async () => { calls += 1; return jsonResponse({ success: true, identity }); }, async () => {
        await c.loadAccountIdentity();
        await c.loadAccountIdentity();
        assert.equal(calls, 1);
        assert.equal(c.accountIdentityIsStale(), false);
        await c.loadAccountIdentity({ force: true });
        assert.equal(calls, 2);
        clock += c.ACCOUNT_IDENTITY_TTL_MS + 1;
        assert.equal(c.accountIdentityIsStale(), true);
        await c.loadAccountIdentity();
        assert.equal(calls, 3);
      });
    } finally {
      Date.now = realNow;
    }
    const src = read("src/components/storefront/account-center-frame.tsx");
    assert.match(src, /addEventListener\("focus"/);
    assert.match(src, /visibilitychange/);
    assert.match(src, /addEventListener\("storage"/);
  });
});

describe("history re-run link accessible name", () => {
  it("keeps chip, query, count and time in the link content (no aria-label override)", () => {
    const src = read("src/app/lich-su-ai/page.tsx");
    const end = src.indexOf("</Link>\n                    ) : (");
    const link = src.slice(src.lastIndexOf("<Link\n", end), end);
    assert.doesNotMatch(link, /aria-label/);
    assert.match(link, /\{body\}/);
    assert.match(link, /srOnly/);
    assert.match(link, /prefetch=\{false\}/);
    assert.match(src, /const body = \([\s\S]*ac\.chip[\s\S]*e\.resultCount[\s\S]*formatOccurredAt/);
  });
});

describe("account identity on transient /me failure", () => {
  it("keeps the known identity after the TTL when /me returns 503, but a 401 signs out", async (t) => {
    t.after(registerNextAlias({ components: true }));
    const cache = await import("../src/lib/account-identity-cache.ts");
    globalThis.document = { cookie: "" };
    globalThis.location = { protocol: "https:" };
    const realNow = Date.now;
    t.after(() => { Date.now = realNow; });
    let status = 200;
    await withFetch(async () => status === 200
      ? jsonResponse({ success: true, identity })
      : jsonResponse({ success: false, code: status === 401 ? "SESSION_EXPIRED" : "IDENTITY_UNAVAILABLE", message: "x" }, status), async () => {
      cache.invalidateAccountIdentity();
      const first = await cache.getAccountIdentity();
      assert.equal(first.id, 7);
      const base = realNow();
      Date.now = () => base + cache.ACCOUNT_IDENTITY_TTL_MS + 1000;
      status = 503;
      const stillKnown = await cache.getAccountIdentity();
      assert.equal(stillKnown.id, 7);
      status = 401;
      await assert.rejects(() => cache.getAccountIdentity(), (e) => e.status === 401);
    });
  });
});

describe("account frame hardening (fixacct)", () => {
  it("logout and password change mark an exit so the frame cannot redirect to ?next=", async (t) => {
    t.after(registerNextAlias({ components: true }));
    globalThis.document = { cookie: "" };
    globalThis.location = { protocol: "https:" };
    const c = await import("../src/lib/account-identity-cache.ts");
    assert.equal(c.isAccountExiting(), false);
    c.beginAccountExit();
    assert.equal(c.isAccountExiting(), true);
    c.cancelAccountExit();
    assert.equal(c.isAccountExiting(), false);
    const frame = read("src/components/storefront/account-center-frame.tsx");
    assert.match(frame, /beginAccountExit\(\);\s*try \{\s*await authLogout/);
    assert.match(frame, /!allowGuest && !isAccountExiting\(\)/);
    assert.match(frame, /if \(!live \|\| isAccountExiting\(\)\) return;/);
  });
  it("announceAccountChange invalidates memory, ticks other tabs and fires the auth event", async (t) => {
    t.after(registerNextAlias({ components: true }));
    globalThis.document = { cookie: "" };
    globalThis.location = { protocol: "https:" };
    const store = new Map();
    const events = [];
    const prevLs = globalThis.localStorage, prevWin = globalThis.window, prevCE = globalThis.CustomEvent;
    globalThis.localStorage = { setItem: (k, v) => store.set(k, v), getItem: (k) => store.get(k) ?? null };
    globalThis.CustomEvent = class { constructor(type) { this.type = type; } };
    globalThis.window = { dispatchEvent: (e) => { events.push(e.type); return true; } };
    t.after(() => { globalThis.localStorage = prevLs; globalThis.window = prevWin; globalThis.CustomEvent = prevCE; });
    const c = await import("../src/lib/account-identity-cache.ts");
    await withFetch(async () => jsonResponse({ success: true, identity }), async () => { await c.loadAccountIdentity({ force: true }); });
    assert.ok(c.peekAccountIdentity());
    c.announceAccountChange();
    assert.equal(c.peekAccountIdentity(), null);
    assert.ok(store.has(c.AUTH_TICK_KEY));
    assert.deepEqual(events, ["fasearch-auth-change"]);
    for (const f of ["src/app/tai-khoan/bao-mat/password-form.tsx", "src/components/customer-auth/verify-email-panel.tsx"]) {
      assert.match(read(f), /announceAccountChange\(\)/, f);
    }
  });
  it("a transient /me failure with no known identity is an error, not signed-out", async (t) => {
    t.after(registerNextAlias({ components: true }));
    globalThis.document = { cookie: "" };
    globalThis.location = { protocol: "https:" };
    const c = await import("../src/lib/account-identity-cache.ts");
    c.invalidateAccountIdentity();
    await withFetch(async () => jsonResponse({}, 503), async () => {
      assert.deepEqual(await c.loadAccountIdentity(), { state: "error" });
    });
    for (const f of ["src/app/tai-khoan/bao-mat/password-form.tsx", "src/app/tai-khoan/bao-mat/verification-status.tsx", "src/app/voucher/page.tsx"]) {
      const src = read(f);
      assert.doesNotMatch(src, /getAccountIdentity\(\)/, f);
      assert.match(src, /state === "signedout"/, f);
    }
  });
  it("retry state announces a reason and the login prompt shows only when signed out", () => {
    const src = read("src/components/storefront/account-center-frame.tsx");
    assert.match(src, /role="status"[\s\S]*Chưa tải được thông tin tài khoản/);
    assert.match(src, /state === "signedout" \? \(\s*<CustomerAuthLink/);
    assert.doesNotMatch(src, /profile\.username !== displayName/);
    assert.match(read("src/app/lich-su-ai/page.tsx"), /e\.query\?\.trim\(\) \|\| e\.mode/);
  });
});
