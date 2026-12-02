import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NextRequest } from "next/server.js";
import {
  consumeLoginPrefillEmail,
  formatCountdown,
  LOGIN_PREFILL_STORAGE_KEY,
  maskEmail,
  parseCooldownSeconds,
  sanitizeOtpInput,
  saveLoginPrefillEmail,
} from "../src/lib/password-otp.ts";
import { jsonResponse, withFetch } from "./helpers/fetch-mock.mjs";
import { registerNextAlias } from "./helpers/next-alias.mjs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

describe("password-otp helpers", () => {
  it("sanitizeOtpInput strips non-digits, normalizes fullwidth digits, handles pasted spaces/prefixes, and caps at 6", () => {
    assert.equal(sanitizeOtpInput("123456"), "123456");
    assert.equal(sanitizeOtpInput(" 12-3a4 5678 "), "123456");
    assert.equal(sanitizeOtpInput(" 123 456 "), "123456");
    assert.equal(sanitizeOtpInput("Mã đặt lại mật khẩu FaSearch: 654321"), "654321");
    assert.equal(sanitizeOtpInput("１２３４５６"), "123456");
    assert.equal(sanitizeOtpInput("abc"), "");
    assert.equal(sanitizeOtpInput(""), "");
  });

  it("saveLoginPrefillEmail and consumeLoginPrefillEmail store once in sessionStorage without URL leakage", () => {
    const store = new Map();
    const prev = globalThis.sessionStorage;
    globalThis.sessionStorage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    };
    try {
      saveLoginPrefillEmail("  user@example.com  ");
      assert.equal(store.get(LOGIN_PREFILL_STORAGE_KEY), "user@example.com");
      assert.equal(consumeLoginPrefillEmail(), "user@example.com");
      assert.equal(consumeLoginPrefillEmail(), "");
    } finally {
      if (prev === undefined) delete globalThis.sessionStorage;
      else globalThis.sessionStorage = prev;
    }
  });

  it("maskEmail hides local part after first character while preserving domain", () => {
    assert.equal(maskEmail("bao.nguyen@gmail.com"), "b•••@gmail.com");
    assert.equal(maskEmail("  a@example.org  "), "a•••@example.org");
    assert.equal(maskEmail("not-an-email"), "not-an-email");
    assert.equal(maskEmail("@missing.local"), "@missing.local");
  });

  it("formatCountdown renders m:ss safely", () => {
    assert.equal(formatCountdown(59), "0:59");
    assert.equal(formatCountdown(60), "1:00");
    assert.equal(formatCountdown(5), "0:05");
    assert.equal(formatCountdown(0), "0:00");
    assert.equal(formatCountdown(-4), "0:00");
    assert.equal(formatCountdown(Number.NaN), "0:00");
  });

  it("parseCooldownSeconds clamps bounds and falls back cleanly", () => {
    assert.equal(parseCooldownSeconds(45), 45);
    assert.equal(parseCooldownSeconds(999), 300);
    assert.equal(parseCooldownSeconds(-5), 0);
    assert.equal(parseCooldownSeconds("60"), 60);
  });
});

describe("password OTP BFF routes", () => {
  const origin = "https://auth.example.test";
  const backend = "https://backend.example.test";
  let prevOrigin;
  let prevAuthBe;
  let deregister;
  let postForgot;
  let postVerifyOtp;
  let postReset;

  before(async () => {
    prevOrigin = process.env.FASEARCH_AUTH_PILOT_ORIGIN;
    prevAuthBe = process.env.FASEARCH_CUSTOMER_AUTH_BACKEND_URL;
    process.env.FASEARCH_AUTH_PILOT_ORIGIN = origin;
    process.env.FASEARCH_CUSTOMER_AUTH_BACKEND_URL = backend;

    deregister = registerNextAlias();
    ({ POST: postForgot } = await import("../src/app/api/customer-auth/password/forgot/route.ts"));
    ({ POST: postVerifyOtp } = await import("../src/app/api/customer-auth/password/otp/verify/route.ts"));
    ({ POST: postReset } = await import("../src/app/api/customer-auth/password/reset/route.ts"));
  });

  after(() => {
    deregister?.();
    if (prevOrigin === undefined) delete process.env.FASEARCH_AUTH_PILOT_ORIGIN;
    else process.env.FASEARCH_AUTH_PILOT_ORIGIN = prevOrigin;
    if (prevAuthBe === undefined) delete process.env.FASEARCH_CUSTOMER_AUTH_BACKEND_URL;
    else process.env.FASEARCH_CUSTOMER_AUTH_BACKEND_URL = prevAuthBe;
  });

  it("otp/verify route has no hardcoded URLs and uses authBackendUrl()", () => {
    const source = read("src/app/api/customer-auth/password/otp/verify/route.ts");
    assert.match(source, /authBackendUrl\(\)/);
    assert.equal(/https?:\/\//.test(source), false);
  });

  it("password/forgot returns uniform GENERIC_SUCCESS + cooldownSeconds and maps 429", async () => {
    await withFetch(
      async (url, init) => {
        const body = JSON.parse(String(init?.body ?? "{}"));
        if (body.email === "limit@example.com") {
          return jsonResponse({ success: false, message: "Too many" }, 429);
        }
        assert.equal(String(url), `${backend}/api/v1/auth/password/forgot`);
        return jsonResponse({ success: true, result: { cooldownSeconds: 42 } });
      },
      async () => {
        const makeReq = (body) =>
          new NextRequest(`${origin}/api/customer-auth/password/forgot`, {
            method: "POST",
            headers: { origin, "content-type": "application/json" },
            body: JSON.stringify(body),
          });

        const ok = await postForgot(makeReq({ email: "user@example.com" }));
        assert.equal(ok.status, 200);
        const okJson = await ok.json();
        assert.equal(okJson.success, true);
        assert.equal(okJson.cooldownSeconds, 42);

        const limited = await postForgot(makeReq({ email: "limit@example.com" }));
        assert.equal(limited.status, 429);
        assert.equal((await limited.json()).code, "RATE_LIMITED");
      },
    );
  });

  it("password/otp/verify validates inputs locally, sets HttpOnly/Secure/Strict cookie, and masks 400 uniformly", async () => {
    const upstreamCalls = [];
    await withFetch(
      async (url, init) => {
        const parsed = JSON.parse(String(init?.body ?? "{}"));
        upstreamCalls.push({ url: String(url), body: parsed });
        if (parsed.code === "999999") {
          return jsonResponse({ success: false, message: "Internal detail should not leak" }, 400);
        }
        if (parsed.code === "888888") {
          return jsonResponse({ success: false }, 429);
        }
        return jsonResponse({ success: true, result: { resetTicket: "ticket-xyz", expiresInSeconds: 600 } });
      },
      async () => {
        const makeReq = (body) =>
          new NextRequest(`${origin}/api/customer-auth/password/otp/verify`, {
            method: "POST",
            headers: { origin, "content-type": "application/json" },
            body: JSON.stringify(body),
          });

        for (const bad of [
          { email: "invalid", code: "123456" },
          { email: "user@example.com", code: "12345" },
          { email: "user@example.com", code: "12345a" },
        ]) {
          const res = await postVerifyOtp(makeReq(bad));
          assert.equal(res.status, 400);
          assert.equal((await res.json()).code, "INVALID_REQUEST");
        }
        assert.equal(upstreamCalls.length, 0);

        const wrong = await postVerifyOtp(makeReq({ email: "user@example.com", code: "999999" }));
        assert.equal(wrong.status, 400);
        const wrongJson = await wrong.json();
        assert.equal(wrongJson.code, "PASSWORD_OTP_INVALID");
        assert.doesNotMatch(wrongJson.message, /Internal detail/);

        const limited = await postVerifyOtp(makeReq({ email: "user@example.com", code: "888888" }));
        assert.equal(limited.status, 429);
        assert.equal((await limited.json()).code, "RATE_LIMITED");

        const ok = await postVerifyOtp(makeReq({ email: " user@example.com ", code: "123456" }));
        assert.equal(ok.status, 200);
        const okJson = await ok.json();
        assert.equal(okJson.success, true);
        // The real ticket never reaches JavaScript: only an httpOnly, Secure, Strict, path-scoped cookie carries it.
        assert.equal(okJson.resetTicket, "cookie");
        assert.doesNotMatch(JSON.stringify(okJson), /ticket-xyz/);
        assert.equal(okJson.expiresInSeconds, 600);
        const cookie = ok.headers.get("set-cookie") ?? "";
        assert.match(cookie, /^fa-reset-ticket=ticket-xyz;/);
        assert.match(cookie, /HttpOnly/i);
        assert.match(cookie, /Secure/i);
        assert.match(cookie, /SameSite=Strict/i);
        assert.match(cookie, /Path=\/api\/customer-auth\/password\/reset/);
        assert.match(cookie, /Max-Age=600/);
      },
    );
  });

  it("password/reset forwards cookie ticket, uses RESET_SESSION_EXPIRED, and clears cookie with Secure on 200 and 400", async () => {
    const upstreamCalls = [];
    await withFetch(
      async (url, init) => {
        const parsed = JSON.parse(String(init?.body ?? "{}"));
        upstreamCalls.push({ url: String(url), body: parsed });
        if (parsed.token === "expired-cookie-ticket" || parsed.token === "expired-link-token") {
          return jsonResponse({ success: false, message: "Liên kết không hợp lệ hoặc đã hết hạn" }, 400);
        }
        return jsonResponse({ success: true, message: "Đặt lại mật khẩu thành công. Hãy đăng nhập bằng mật khẩu mới." });
      },
      async () => {
        const makeResetReq = (body, cookieHeader) =>
          new NextRequest(`${origin}/api/customer-auth/password/reset`, {
            method: "POST",
            headers: {
              origin,
              "content-type": "application/json",
              ...(cookieHeader ? { cookie: cookieHeader } : {}),
            },
            body: JSON.stringify(body),
          });

        // 1. Cookie missing -> 400 RESET_SESSION_EXPIRED, 0 upstream calls, clears cookie with Secure
        const missing = await postReset(makeResetReq({ token: "cookie", newPassword: "Password123" }));
        assert.equal(missing.status, 400);
        assert.equal((await missing.json()).code, "RESET_SESSION_EXPIRED");
        assert.equal(upstreamCalls.length, 0);
        const missingClear = missing.headers.get("set-cookie") ?? "";
        assert.match(missingClear, /^fa-reset-ticket=;/);
        assert.match(missingClear, /Max-Age=0/);
        assert.match(missingClear, /HttpOnly/i);
        assert.match(missingClear, /Secure/i);
        assert.match(missingClear, /SameSite=Strict/i);
        assert.match(missingClear, /Path=\/api\/customer-auth\/password\/reset/);

        // 2. Cookie present + valid -> forwards real ticket, returns 200, clears cookie with Secure
        const ok = await postReset(
          makeResetReq({ token: "cookie", newPassword: "Password123" }, "fa-reset-ticket=real-ticket-123"),
        );
        assert.equal(ok.status, 200);
        assert.deepEqual(upstreamCalls[0], {
          url: `${backend}/api/v1/auth/password/reset`,
          body: { token: "real-ticket-123", newPassword: "Password123" },
        });
        const okClear = ok.headers.get("set-cookie") ?? "";
        assert.match(okClear, /^fa-reset-ticket=;/);
        assert.match(okClear, /Max-Age=0/);
        assert.match(okClear, /Secure/i);
        assert.match(okClear, /SameSite=Strict/i);
        assert.match(okClear, /Path=\/api\/customer-auth\/password\/reset/);

        // 3. Cookie rejected by BE (400) -> 400 RESET_SESSION_EXPIRED, clears stale cookie with Secure
        const rejectedCookie = await postReset(
          makeResetReq({ token: "cookie", newPassword: "Password123" }, "fa-reset-ticket=expired-cookie-ticket"),
        );
        assert.equal(rejectedCookie.status, 400);
        assert.equal((await rejectedCookie.json()).code, "RESET_SESSION_EXPIRED");
        const rejectedClear = rejectedCookie.headers.get("set-cookie") ?? "";
        assert.match(rejectedClear, /^fa-reset-ticket=;/);
        assert.match(rejectedClear, /Max-Age=0/);
        assert.match(rejectedClear, /Secure/i);

        // 4. Direct link token rejected by BE (400) -> 400 INVALID_TOKEN, does not touch cookie
        const rejectedLink = await postReset(
          makeResetReq({ token: "expired-link-token", newPassword: "Password123" }),
        );
        assert.equal(rejectedLink.status, 400);
        assert.equal((await rejectedLink.json()).code, "INVALID_TOKEN");
        assert.equal(rejectedLink.headers.get("set-cookie"), null);
      },
    );
  });
});

describe("customer /me soft guest answer", () => {
  const origin = "https://auth.example.test";
  let deregister;
  let getMe;
  before(async () => {
    process.env.FASEARCH_AUTH_PILOT_ORIGIN = origin;
    deregister = registerNextAlias();
    ({ GET: getMe } = await import("../src/app/api/customer-auth/me/route.ts"));
  });
  after(() => deregister?.());

  it("returns 200 guest:true with ?soft=1 and keeps the 401 contract without it", async () => {
    const soft = await getMe(new NextRequest(`${origin}/api/customer-auth/me?soft=1`));
    assert.equal(soft.status, 200);
    const body = await soft.json();
    assert.equal(body.guest, true);
    assert.equal(body.success, false);
    assert.equal(body.code, "NO_SESSION");
    const strict = await getMe(new NextRequest(`${origin}/api/customer-auth/me`));
    assert.equal(strict.status, 401);
  });
});
