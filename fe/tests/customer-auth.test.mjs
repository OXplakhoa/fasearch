import { after, afterEach, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NextRequest } from "next/server.js";
import { validateNewPasswordInput } from "../src/lib/account-contract.ts";
import { customerAuthHref, safeCustomerAuthReturn } from "../src/lib/customer-auth-return.ts";
import { resolveHeaderAccountNav } from "../src/lib/customer-header-nav.ts";
import {
  DEMO_READ_ONLY_CODE,
  DEMO_READ_ONLY_MESSAGE,
  isDemoReadOnlyPayload,
} from "../src/lib/demo-guard.ts";
import { formatCommerceUpstreamError } from "../src/lib/customer-commerce.ts";
import { authBackendUrl } from "../src/lib/server/be-upstream.ts";
import { jsonResponse, withFetch } from "./helpers/fetch-mock.mjs";
import { registerNextAlias } from "./helpers/next-alias.mjs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

describe("password & header nav state", () => {
  it("validateNewPasswordInput accepts a compliant passphrase and rejects invalid ones", () => {
    assert.equal(validateNewPasswordInput("a-very-long-test-passphrase-01"), null);
    assert.ok(validateNewPasswordInput("short") !== null);
    assert.ok(validateNewPasswordInput("😀".repeat(20)) !== null);
  });

  it("distinguishes 401 guest from 403 forbidden and 500 server error", () => {
    const guestNav = resolveHeaderAccountNav({ status: "guest" });
    assert.equal(guestNav.label, "Đăng nhập");
    assert.equal(guestNav.href, "/dang-nhap?next=%2F");
    assert.equal(guestNav.isGuest, true);
    assert.equal(guestNav.showAdminEntry, false);

    const forbiddenNav = resolveHeaderAccountNav({
      status: "forbidden",
      message: "Tài khoản không có quyền truy cập khu vực này.",
    });
    assert.equal(forbiddenNav.label, "Tài khoản");
    assert.equal(forbiddenNav.href, "/tai-khoan");
    assert.equal(forbiddenNav.isGuest, false);
    assert.equal(forbiddenNav.showAdminEntry, false);
    assert.match(forbiddenNav.title, /quyền/i);
    assert.doesNotMatch(forbiddenNav.href, /dang-nhap/);

    const errorNav = resolveHeaderAccountNav({
      status: "error",
      message: "Không tải được tài khoản lúc này.",
    });
    assert.equal(errorNav.label, "Tài khoản");
    assert.equal(errorNav.href, "/tai-khoan");
    assert.equal(errorNav.isGuest, false);
    assert.equal(errorNav.showAdminEntry, false);
    assert.match(errorNav.title, /thử lại/i);
    assert.doesNotMatch(errorNav.href, /dang-nhap/);
  });

  it("handles initial and transient loading without guest flash or redirect", () => {
    const loadingNav = resolveHeaderAccountNav({ status: "loading" });
    assert.equal(loadingNav.label, "Tài khoản");
    assert.equal(loadingNav.href, "/tai-khoan");
    assert.equal(loadingNav.isGuest, false);
    assert.equal(loadingNav.showAdminEntry, false);
    assert.doesNotMatch(loadingNav.href, /dang-nhap/);
  });

  it("displays username and preserves role entry once authenticated", () => {
    const customerNav = resolveHeaderAccountNav({
      status: "authenticated",
      identity: { id: 10, username: "customer1", email: "customer1@example.com", role: "CUSTOMER", status: "ACTIVE", createdAt: "2026-01-01T00:00:00Z" },
    });
    assert.equal(customerNav.label, "customer1");
    assert.equal(customerNav.href, "/tai-khoan");
    assert.equal(customerNav.showAdminEntry, false);
    assert.equal(customerNav.isGuest, false);

    const adminNav = resolveHeaderAccountNav({
      status: "authenticated",
      identity: { id: 1, username: "admin", email: "admin@example.com", role: "OWNER", status: "ACTIVE", createdAt: "2026-01-01T00:00:00Z" },
    });
    assert.equal(adminNav.showAdminEntry, true);
    const sysNav = resolveHeaderAccountNav({
      status: "authenticated",
      identity: { id: 3, username: "sysadmin", email: "sys@example.com", role: "SYSTEM_ADMIN", status: "ACTIVE", createdAt: "2026-01-01T00:00:00Z" },
    });
    assert.equal(sysNav.showAdminEntry, true);

    const staffNav = resolveHeaderAccountNav({
      status: "authenticated",
      identity: { id: 2, username: "staff_warehouse", email: "staff@example.com", role: "STAFF", status: "ACTIVE", createdAt: "2026-01-01T00:00:00Z" },
    });
    assert.equal(staffNav.showAdminEntry, true);
  });
});

describe("customer-auth return allowlist", () => {
  it("allows the exact OWNER promotions deep link after login", () => {
    assert.equal(safeCustomerAuthReturn("/quan-tri/khuyen-mai"), "/quan-tri/khuyen-mai");
    assert.equal(safeCustomerAuthReturn("/quan-tri/he-thong"), "/quan-tri/he-thong");
    assert.equal(safeCustomerAuthReturn("/quan-tri/he-thong/other"), "/");
  });

  it("returns home when the return path is missing or ambiguous", () => {
    for (const target of [undefined, null, "", ["/gio-hang", "/thanh-toan"]]) {
      assert.equal(safeCustomerAuthReturn(target), "/");
    }
  });

  it("keeps supported checkout state and the product review anchor", () => {
    for (const target of [
      "/thanh-toan?voucher=FASHION%2020",
      "/thanh-toan/ket-qua?orderId=123",
      "/san-pham/123#danh-gia",
      "/san-pham?keyword=linen&categoryId=12&page=2",
      "/nam",
      "/nu?categoryId=92",
      "/bo-suu-tap/do-cong-so",
    ]) {
      assert.equal(safeCustomerAuthReturn(target), target);
    }
  });

  it("rejects external, encoded, and query-based open redirects", () => {
    for (const target of [
      "https://evil.example", "//evil.example/path", "/%2f%2fevil.example", "/\\evil.example",
      "/thanh-toan/../api/customer-auth/logout", "/quan-tri/khuyen-mai/", "/thanh-toan?voucher=one\ntwo",
    ]) {
      assert.equal(safeCustomerAuthReturn(target), "/", target);
    }
  });

  it("account cluster sub-routes survive return sanitisation (F-02) while refusing unknown targets", () => {
    for (const target of ["/tai-khoan/thong-tin", "/tai-khoan/dia-chi", "/tai-khoan/bao-mat", "/tai-khoan/diem-thuong", "/yeu-thich", "/lich-su-ai"]) {
      assert.equal(safeCustomerAuthReturn(target), target, target);
    }
    for (const target of ["%2Fyeu-thich", "/unknown-route"]) {
      assert.equal(safeCustomerAuthReturn(target), "/", target);
    }
  });

  it("returns to the storefront with current filters, AI query, and fragment", () => {
    const utf8Query = new URLSearchParams({ q: "áo đẹp ".repeat(28).trim() }).toString();
    const targets = [
      "/#thuong-hieu", "/san-pham/123#danh-gia", "/bo-suu-tap/ao-dai#look-3",
      "/bo-suu-tap/thuong-hieu?brand=coolmate&sort=price%2Casc&page=2#products",
      "/tap-chi?category=phong-cach", "/tap-chi/mac-dep-moi-ngay#ao", "/uu-dai#voucher",
      "/black-friday#san-pham", "/gio-hang#selected", "/tim-kiem-ai?anh=42", `/tim-kiem-ai?${utf8Query}#ket-qua`,
    ];
    for (const target of targets) {
      assert.equal(safeCustomerAuthReturn(target), target);
      for (const page of ["/dang-nhap", "/dang-ky"]) {
        const url = new URL(customerAuthHref(target, page), "https://fasearch.invalid");
        assert.equal(url.pathname, page);
        assert.equal(url.searchParams.get("next"), target);
      }
    }
  });

  it("keeps new-arrival filters and public storefront study state", () => {
    for (const target of ["/hang-moi?keyword=linen&sort=price%2Casc#products", "/catalog-study?direction=b#products", "/cta-study#cta-baseline"]) {
      assert.equal(safeCustomerAuthReturn(target), target);
    }
    assert.equal(safeCustomerAuthReturn("/catalog-study?next=//evil.example"), "/catalog-study");
  });

  it("excludes authentication routes and keeps untrusted URLs on the storefront origin", () => {
    for (const target of [
      "/dang-nhap", "/dang-ky", "/quen-mat-khau", "/dat-lai-mat-khau?token=sample",
      "/xac-thuc-email?token=sample", "/api/auth/callback", "/api/customer-auth/logout",
      "/%5Cevil", "javascript:alert(1)", "/\tevil", "/%09/evil", "/ /evil",
      "/san-pham/1@evil", "/./san-pham", "/san-pham/../∕∕evil", "　/san-pham",
      `/tim-kiem-ai?q=${"a".repeat(4096)}`,
    ]) assert.equal(safeCustomerAuthReturn(target), "/", target);
    for (const target of ["/#//evil", "/thanh-toan?voucher=//evil.example", "/#javascript:x"]) {
      const result = safeCustomerAuthReturn(target);
      assert.equal(result, target);
      assert.equal(new URL(result, "https://fasearch.invalid").origin, "https://fasearch.invalid");
    }
  });

  it("drops unknown query keys (incl. encoded) while open-redirect rejections win", () => {
    assert.equal(safeCustomerAuthReturn("/nu?utm_source=x&categoryId=92"), "/nu?categoryId=92");
    assert.equal(safeCustomerAuthReturn("/gio-hang?utm_source=mail"), "/gio-hang");
    assert.equal(safeCustomerAuthReturn("/yeu-thich?x=1#a"), "/yeu-thich#a");
    assert.equal(safeCustomerAuthReturn("/thanh-toan?next=https://evil.example&voucher=FASHION%2020"), "/thanh-toan?voucher=FASHION%2020");
    assert.equal(safeCustomerAuthReturn("/san-pham?keyword=linen&next=https://evil.example"), "/san-pham?keyword=linen");
    assert.equal(safeCustomerAuthReturn("/tim-kiem-ai?q=ao&%6eext=//evil.example"), "/tim-kiem-ai?q=ao");

    for (const target of ["//evil.example?utm_source=x", "/\\evil.example?utm_source=x", "https://evil.example/nu?utm_source=x", "/unknown?utm_source=x", "/thanh-toan/../x?utm_source=x"]) {
      assert.equal(safeCustomerAuthReturn(target), "/", target);
    }
  });
});

describe("demo-guard", () => {
  it("detects DEMO_READ_ONLY from numeric code or errorCode on 403", () => {
    assert.equal(isDemoReadOnlyPayload(403, { code: 4601, errorCode: "DEMO_READ_ONLY" }), true);
    assert.equal(isDemoReadOnlyPayload(403, { code: 4601 }), true);
    assert.equal(isDemoReadOnlyPayload(403, { code: "DEMO_READ_ONLY" }), true);
    assert.equal(isDemoReadOnlyPayload(403, { code: 403 }), false);
    assert.equal(isDemoReadOnlyPayload(400, { code: 4601, errorCode: "DEMO_READ_ONLY" }), false);
  });

  it("preserves 403 DEMO_READ_ONLY in formatCommerceUpstreamError", () => {
    const formatted = formatCommerceUpstreamError(403, { code: 4601, errorCode: "DEMO_READ_ONLY", message: DEMO_READ_ONLY_MESSAGE });
    assert.equal(formatted.status, 403);
    assert.equal(formatted.body.code, DEMO_READ_ONLY_CODE);
    assert.equal(formatted.body.message, DEMO_READ_ONLY_MESSAGE);
  });

  it("exposes isDemo in resolveHeaderAccountNav for demo sessions only", () => {
    const demoNav = resolveHeaderAccountNav({
      status: "authenticated",
      identity: { id: 76, username: "demo_customer", email: "demo@example.com", role: "CUSTOMER", status: "ACTIVE", createdAt: "2026-11-01T00:00:00", isDemo: true },
    });
    assert.equal(demoNav.isDemo, true);

    const normalNav = resolveHeaderAccountNav({
      status: "authenticated",
      identity: { id: 10, username: "real_user", email: "real@example.com", role: "CUSTOMER", status: "ACTIVE", createdAt: "2026-11-01T00:00:00", isDemo: false },
    });
    assert.equal(normalNav.isDemo, false);
    assert.equal(resolveHeaderAccountNav({ status: "guest" }).isDemo, false);
  });
});

describe("authBackendUrl & identity verification", () => {
  let prevAuthBe;

  beforeEach(() => {
    prevAuthBe = process.env.FASEARCH_CUSTOMER_AUTH_BACKEND_URL;
  });

  afterEach(() => {
    if (prevAuthBe === undefined) delete process.env.FASEARCH_CUSTOMER_AUTH_BACKEND_URL;
    else process.env.FASEARCH_CUSTOMER_AUTH_BACKEND_URL = prevAuthBe;
  });

  it("returns configured paired upstream without trailing slashes and refuses implicit fallback", () => {
    process.env.FASEARCH_CUSTOMER_AUTH_BACKEND_URL = "http://127.0.0.1:18126///";
    assert.equal(authBackendUrl(), "http://127.0.0.1:18126");
    delete process.env.FASEARCH_CUSTOMER_AUTH_BACKEND_URL;
    assert.throws(() => authBackendUrl(), /auth backend not configured/);
  });

  it("validateIdentity always coerces emailVerified to a strict boolean", async (t) => {
    const deregister = registerNextAlias();
    t.after(deregister);
    const { validateIdentity } = await import("../src/lib/server/customer-auth.ts");
    const base = { id: 5, username: "u", email: "u@example.test", role: "CUSTOMER", status: "ACTIVE", createdAt: "2026-01-01T00:00:00" };
    assert.equal(validateIdentity({ success: true, result: { ...base, emailVerified: true } }).emailVerified, true);
    assert.equal(validateIdentity({ success: true, result: { ...base, emailVerified: "true" } }).emailVerified, false);
    assert.equal(validateIdentity({ success: true, result: base }).emailVerified, false);
  });

  it("guards email-auth BFF routes, profile upstream, and panels against hardcoded URLs and account-existence leaks", () => {
    // Security guard: prevents hardcoded upstream URLs, secret keys in panels, or account-existence leaks in forgot-password.
    const routes = [
      "src/app/api/customer-auth/password/forgot/route.ts",
      "src/app/api/customer-auth/password/reset/route.ts",
      "src/app/api/customer-auth/email/verification-request/route.ts",
      "src/app/api/customer-auth/email/verify/route.ts",
    ];
    for (const route of routes) {
      const source = read(route);
      assert.match(source, /authBackendUrl\(\)/, route);
      assert.equal(/https?:\/\//.test(source), false, route);
    }

    const forgot = read("src/app/api/customer-auth/password/forgot/route.ts");
    assert.match(forgot, /GENERIC_SUCCESS/);
    assert.equal(/tai khoan.*ton tai|account.*exist/i.test(forgot), false);

    const verifyReq = read("src/app/api/customer-auth/email/verification-request/route.ts");
    assert.match(verifyReq, /authCookie\(request\)/);
    assert.match(verifyReq, /AUTH_REQUIRED/);

    const profile = read("src/lib/server/customer-profile.ts");
    assert.equal(/https?:\/\//.test(profile), false);
    assert.equal((profile.match(/\$\{authBackendUrl\(\)\}\/api\/v1\/users\/customers\/\$\{who\.customerId\}/g) ?? []).length, 2);

    for (const panel of [
      "src/components/customer-auth/forgot-password-panel.tsx",
      "src/components/customer-auth/reset-password-panel.tsx",
      "src/components/customer-auth/verify-email-panel.tsx",
      "src/components/customer-auth/email-verification-banner.tsx",
    ]) {
      const source = read(panel);
      assert.equal(/https?:\/\//.test(source), false, panel);
      assert.equal(/BREVO_API_KEY|api-key/i.test(source), false, panel);
    }


  });
});

describe("customer-auth BFF login & password reset behavior", () => {
  const origin = "https://auth.example.test";
  const backend = "https://backend.example.test";
  let prevOrigin;
  let prevAuthBe;
  let deregister;
  let postReset;
  let postLogin;
  let AUTH_ATTEMPT_COOKIE;

  before(async () => {
    prevOrigin = process.env.FASEARCH_AUTH_PILOT_ORIGIN;
    prevAuthBe = process.env.FASEARCH_CUSTOMER_AUTH_BACKEND_URL;
    process.env.FASEARCH_AUTH_PILOT_ORIGIN = origin;
    process.env.FASEARCH_CUSTOMER_AUTH_BACKEND_URL = backend;

    deregister = registerNextAlias();
    ({ POST: postReset } = await import("../src/app/api/customer-auth/password/reset/route.ts"));
    ({ POST: postLogin } = await import("../src/app/api/customer-auth/login/route.ts"));
    ({ AUTH_ATTEMPT_COOKIE } = await import("../src/lib/server/customer-auth.ts"));
  });

  after(() => {
    deregister?.();
    if (prevOrigin === undefined) delete process.env.FASEARCH_AUTH_PILOT_ORIGIN;
    else process.env.FASEARCH_AUTH_PILOT_ORIGIN = prevOrigin;
    if (prevAuthBe === undefined) delete process.env.FASEARCH_CUSTOMER_AUTH_BACKEND_URL;
    else process.env.FASEARCH_CUSTOMER_AUTH_BACKEND_URL = prevAuthBe;
  });

  it("password/reset enforces BE 6-100 char bounds rather than the 15-char passphrase rule", async () => {
    const upstreamCalls = [];
    await withFetch(
      async (url, init) => {
        upstreamCalls.push({ url: String(url), method: init?.method, body: JSON.parse(String(init?.body ?? "{}")) });
        return jsonResponse({ success: true, message: "ok" });
      },
      async () => {
        const makeReq = (body) =>
          new NextRequest(`${origin}/api/customer-auth/password/reset`, {
            method: "POST",
            headers: { origin, "content-type": "application/json" },
            body: JSON.stringify(body),
          });

        for (const bad of [
          { token: "   ", newPassword: "valid6" },
          { token: "tok1", newPassword: "12345" },
          { token: "tok1", newPassword: "a".repeat(101) },
        ]) {
          const res = await postReset(makeReq(bad));
          assert.equal(res.status, 400);
          assert.equal((await res.json()).code, "INVALID_REQUEST");
        }
        assert.equal(upstreamCalls.length, 0);

        for (const validPassword of ["abc123", "a".repeat(100)]) {
          const res = await postReset(makeReq({ token: " tok-ok ", newPassword: validPassword }));
          assert.equal(res.status, 200);
          assert.equal((await res.json()).success, true);
        }
        assert.deepEqual(upstreamCalls, [
          { url: `${backend}/api/v1/auth/password/reset`, method: "POST", body: { token: "tok-ok", newPassword: "abc123" } },
          { url: `${backend}/api/v1/auth/password/reset`, method: "POST", body: { token: "tok-ok", newPassword: "a".repeat(100) } },
        ]);
      },
    );
  });

  it("login rejects blank identifiers and masks upstream 401 account-existence messages", async () => {
    const upstreamCalls = [];
    await withFetch(
      async (url, init) => {
        upstreamCalls.push({ url: String(url), method: init?.method, body: JSON.parse(String(init?.body ?? "{}")) });
        return jsonResponse({ success: false, message: "User account does not exist" }, 401);
      },
      async () => {
        const makeReq = (body, withAttempt = true) =>
          new NextRequest(`${origin}/api/customer-auth/login`, {
            method: "POST",
            headers: {
              origin,
              "content-type": "application/json",
              ...(withAttempt ? { cookie: `${AUTH_ATTEMPT_COOKIE}=login-test-attempt-01` } : {}),
            },
            body: JSON.stringify(body),
          });

        for (const username of ["", "   "]) {
          const blankRes = await postLogin(makeReq({ username, password: "secret" }));
          assert.equal(blankRes.status, 400);
          assert.equal((await blankRes.json()).code, "INVALID_REQUEST");
        }

        const noAttemptRes = await postLogin(makeReq({ username: "user1", password: "secret" }, false));
        assert.equal(noAttemptRes.status, 400);
        assert.equal((await noAttemptRes.json()).code, "AUTH_ATTEMPT_REQUIRED");
        assert.equal(upstreamCalls.length, 0);

        const failedRes = await postLogin(makeReq({ username: "  user1  ", password: "wrong" }));
        assert.equal(failedRes.status, 401);
        const failedBody = await failedRes.json();
        assert.equal(failedBody.code, "INVALID_CREDENTIALS");
        assert.equal(failedBody.message, "Tên đăng nhập hoặc mật khẩu không đúng.");
        assert.doesNotMatch(JSON.stringify(failedBody), /exist|account/i);
        assert.deepEqual(upstreamCalls, [
          { url: `${backend}/api/v1/auth/login`, method: "POST", body: { username: "user1", password: "wrong" } },
        ]);
      },
    );
  });

  it("renders #login-username with text type, text inputMode, and username autocomplete", async (t) => {
    const { JSDOM } = await import("jsdom");
    const { act, createElement } = await import("react");
    const { window } = new JSDOM('<div id="root"></div>', { url: "https://auth.example.test/dang-nhap" });
    t.after(() => window.close());
    for (const [key, value] of Object.entries({
      window,
      self: window,
      document: window.document,
      HTMLElement: window.HTMLElement,
      requestAnimationFrame: (cb) => window.setTimeout(cb, 0),
      cancelAnimationFrame: (id) => window.clearTimeout(id),
      ResizeObserver: class { observe() {} unobserve() {} disconnect() {} },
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

    const [
      { createRoot },
      { AppRouterContext },
      { LoginPanel },
    ] = await Promise.all([
      import("react-dom/client"),
      import("next/dist/shared/lib/app-router-context.shared-runtime.js"),
      import("../src/components/customer-auth/login-panel.tsx"),
    ]);
    const container = window.document.getElementById("root");
    const root = createRoot(container);
    const router = {
      back() {},
      forward() {},
      prefetch: async () => {},
      push() {},
      refresh() {},
      replace() {},
    };
    try {
      await withFetch(
        async () => jsonResponse({ success: false, code: "AUTH_REQUIRED" }, 401),
        async () => {
          await act(async () => {
            root.render(
              createElement(
                AppRouterContext.Provider,
                { value: router },
                createElement(LoginPanel, { returnTo: "/quan-tri/he-thong" }),
              ),
            );
          });
          const input = container.querySelector("#login-username");
          assert.ok(input, "expected #login-username input");
          assert.equal(input.getAttribute("type"), "text");
          assert.equal(input.type, "text");
          assert.equal(input.getAttribute("inputmode"), "text");
          assert.equal(input.getAttribute("autocomplete"), "username");
        },
      );
    } finally {
      await act(() => root.unmount());
    }
  });
});
