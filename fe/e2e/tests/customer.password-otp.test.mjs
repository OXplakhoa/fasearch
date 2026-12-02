// [customer:write] Repeatable OTP password-reset E2E journey against an isolated clone DB + mail sink.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import { launch } from "../lib/browser.mjs";
import { cfg } from "../lib/config.mjs";
import { step } from "../lib/steps.mjs";
import { suite } from "../lib/suite.mjs";

const mailSinkUrl = process.env.E2E_MAIL_SINK_URL || "";
const beLogPath = process.env.E2E_BE_LOG || "";
const shotsDir = process.env.E2E_OTP_SHOTS || "";

async function registerThrowawayAccount(context, tag) {
  const rand = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const username = `otp_${tag}_${rand}`.slice(0, 30);
  const email = `otp-${tag}-${rand}@example.invalid`;
  const phone = `09${String(Math.floor(10000000 + Math.random() * 89999999))}`;
  const password = "MatKhauBanDau123!";

  const res = await context.request.post(`${cfg.apiUrl}/api/v1/auth/register`, {
    headers: { "content-type": "application/json" },
    data: { username, password, email, firstName: "Khach", lastName: "Otp", phoneNumber: phone, gender: "MALE" },
  });
  assert.equal(res.status(), 201, `register ${email} failed (${res.status()})`);

  const loginRes = await context.request.post(`${cfg.apiUrl}/api/v1/auth/login`, {
    headers: { "content-type": "application/json" },
    data: { username, password },
  });
  assert.equal(loginRes.status(), 200, "initial login failed");
  const loginJson = await loginRes.json();
  const accessToken = loginJson?.result?.accessToken;
  assert.ok(accessToken, "missing accessToken");
  return { username, email, password, accessToken };
}

async function waitForCapturedEmail(recipient, subjectNeedle, sinceMs, logOffset = 0) {
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    if (mailSinkUrl) {
      const res = await fetch(mailSinkUrl);
      if (res.ok) {
        const items = await res.json();
        const match = [...items].reverse().find((m) =>
          String(m.toEmail || "").toLowerCase() === recipient.toLowerCase()
          && String(m.subject || "").includes(subjectNeedle)
          && Number(m.receivedAt || 0) >= sinceMs,
        );
        if (match) return match;
      }
    } else if (beLogPath && fs.existsSync(beLogPath)) {
      const buf = fs.readFileSync(beLogPath);
      const slice = buf.subarray(Math.min(logOffset, buf.length)).toString("utf8");
      const blocks = slice.split("[mail:log] ");
      for (let i = blocks.length - 1; i >= 0; i--) {
        if (blocks[i].includes(subjectNeedle)) {
          return { subject: blocks[i], textContent: blocks[i], htmlContent: blocks[i] };
        }
      }
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for email (${subjectNeedle}) to ${recipient}`);
}

function extractOtpCode(mail) {
  const m = String(mail.subject || "").match(/(\d{6})/);
  assert.ok(m, `Expected 6-digit OTP in subject: ${mail.subject}`);
  return m[1];
}

async function pasteIntoOtpInput(page, rawText) {
  await page.locator("#forgot-otp").focus();
  await page.evaluate((text) => {
    const input = document.getElementById("forgot-otp");
    if (!input) throw new Error("Missing #forgot-otp");
    const dt = new DataTransfer();
    dt.setData("text/plain", text);
    const event = new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: dt });
    input.dispatchEvent(event);
  }, rawText);
}

async function snap(page, filename) {
  if (!shotsDir) return;
  fs.mkdirSync(shotsDir, { recursive: true });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.equal(overflow, 0, `horizontal overflow on ${filename}: ${overflow}`);
  await page.screenshot({
    path: path.join(shotsDir, filename),
    fullPage: true,
    animations: "disabled",
    style: "nextjs-portal { display: none; }",
  });
}

suite("customer", "Password reset OTP journey", () => {
  let browser;
  before(async () => { browser = await launch(); });
  after(async () => { await browser?.close(); });

  test("full OTP journey: wrong code, spaced paste, httpOnly cookie, sessionStorage prefill, old session invalidated", { timeout: 120000 }, async (t) => {
    if (!mailSinkUrl && !beLogPath) {
      return t.skip("requires E2E_MAIL_SINK_URL or E2E_BE_LOG to capture OTP emails");
    }
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.addCookies([{ name: "fa-lang", value: "vi", url: cfg.baseUrl }]);
    const page = await ctx.newPage();
    const pageErrors = [];
    page.on("pageerror", (e) => pageErrors.push(String(e?.message ?? e)));

    try {
      const user = await registerThrowawayAccount(ctx, "happy");
      assert.equal((await ctx.request.get(`${cfg.apiUrl}/api/v1/auth/my-info`, {
        headers: { authorization: `Bearer ${user.accessToken}` },
      })).status(), 200);

      const logOffset = beLogPath && fs.existsSync(beLogPath) ? fs.statSync(beLogPath).size : 0;
      const tBeforeForgot = Date.now() - 500;

      await step(t, "Step 1: submit email and verify resend countdown on Step 2", async () => {
        await page.goto(`${cfg.baseUrl}/quen-mat-khau`);
        await page.locator("#forgot-email").fill(user.email);
        await page.getByRole("button", { name: "Gửi mã" }).click();
        await page.locator("#forgot-otp").waitFor({ state: "visible" });
        const resendBtn = page.locator("button.otp-resend");
        await resendBtn.waitFor({ state: "visible" });
        assert.equal(await resendBtn.isDisabled(), true, "resend button should be disabled during 60s cooldown");
        assert.match(await resendBtn.innerText(), /Gửi lại mã sau (0:\d\d|1:00)/);
      });

      const resetMail = await waitForCapturedEmail(user.email, "Mã đặt lại mật khẩu FaSearch:", tBeforeForgot, logOffset);
      const code = extractOtpCode(resetMail);
      const wrongCode = code === "000000" ? "111111" : "000000";

      await step(t, "Step 2: wrong code clears input, shows error, and keeps focus", async () => {
        await page.locator("#forgot-otp").fill(wrongCode);
        await page.locator("#forgot-otp-error").waitFor({ state: "visible" });
        assert.match(await page.locator("#forgot-otp-error").innerText(), /Mã xác nhận không đúng hoặc đã hết hạn/);
        assert.equal(await page.locator("#forgot-otp").inputValue(), "");
        assert.equal(await page.evaluate(() => document.activeElement?.id), "forgot-otp");
      });

      await step(t, "Step 2: paste code with prefix & spaces auto-submits into Step 3 without leaking ticket", async () => {
        await pasteIntoOtpInput(page, `Mã đặt lại mật khẩu FaSearch: ${code.slice(0, 3)} ${code.slice(3)}`);
        await page.locator("#forgot-new").waitFor({ state: "visible" });
        assert.doesNotMatch(await page.evaluate(() => document.cookie), /fa-reset-ticket/);
        assert.equal(new URL(page.url()).search, "");
      });

      const newPassword = "MatKhauMoiOtp987!";
      const logOffsetReset = beLogPath && fs.existsSync(beLogPath) ? fs.statSync(beLogPath).size : 0;
      const tBeforeReset = Date.now() - 500;

      await step(t, "Step 3 -> 4: reset password, navigate without email in URL, prefill login via sessionStorage", async () => {
        await page.locator("#forgot-new").fill(newPassword);
        await page.locator("#forgot-confirm").fill(newPassword);
        await page.getByRole("button", { name: "Đặt mật khẩu" }).click();
        await page.getByRole("heading", { name: "Đã đặt mật khẩu mới" }).waitFor({ state: "visible" });

        const loginLink = page.locator("a.auth-button", { hasText: "Đăng nhập" });
        assert.equal(await loginLink.getAttribute("href"), "/dang-nhap");
        await loginLink.click();
        await page.locator("#login-username").waitFor({ state: "visible" });
        assert.equal(new URL(page.url()).search, "");
        await page.waitForFunction(
          (expected) => document.getElementById("login-username")?.value === expected,
          user.email,
        );

        await page.locator("#login-password").fill(newPassword);
        await page.getByRole("button", { name: "Đăng nhập" }).click();
        await page.waitForFunction(() => !location.pathname.startsWith("/dang-nhap"));
      });

      await step(t, "old Bearer session is revoked and password-changed mail was dispatched", async () => {
        const oldMe = await ctx.request.get(`${cfg.apiUrl}/api/v1/auth/my-info`, {
          headers: { authorization: `Bearer ${user.accessToken}` },
        });
        assert.equal(oldMe.status(), 401);
        const noticeMail = await waitForCapturedEmail(user.email, "Mật khẩu FaSearch vừa được thay đổi", tBeforeReset, logOffsetReset);
        assert.ok(noticeMail);
      });

      assert.deepEqual(pageErrors, []);
    } finally {
      await ctx.close();
    }
  });

  test("5 wrong attempts burn code + Enter preserves burned message + Step 3 change-email avoids stale Step 2", { timeout: 120000 }, async (t) => {
    if (!mailSinkUrl && !beLogPath) {
      return t.skip("requires E2E_MAIL_SINK_URL or E2E_BE_LOG to capture OTP emails");
    }
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.addCookies([{ name: "fa-lang", value: "vi", url: cfg.baseUrl }]);
    const page = await ctx.newPage();

    try {
      // Part A: 5 wrong attempts burn code; Enter does NOT overwrite with "Nhập đủ 6 chữ số."
      const userBurn = await registerThrowawayAccount(ctx, "burn");
      const logOffset = beLogPath && fs.existsSync(beLogPath) ? fs.statSync(beLogPath).size : 0;
      const tBurn = Date.now() - 500;

      await page.goto(`${cfg.baseUrl}/quen-mat-khau`);
      await page.locator("#forgot-email").fill(userBurn.email);
      await page.getByRole("button", { name: "Gửi mã" }).click();
      await page.locator("#forgot-otp").waitFor({ state: "visible" });
      const mailA = await waitForCapturedEmail(userBurn.email, "Mã đặt lại mật khẩu FaSearch:", tBurn, logOffset);
      const codeA = extractOtpCode(mailA);
      const wrongA = codeA === "000000" ? "111111" : "000000";

      for (let i = 0; i < 5; i++) {
        await Promise.all([
          page.waitForResponse((r) => r.url().includes("/api/customer-auth/password/otp/verify")),
          page.locator("#forgot-otp").fill(wrongA),
        ]);
        await page.waitForFunction(() => document.getElementById("forgot-otp")?.value === "");
      }
      await page.waitForFunction(() => document.getElementById("forgot-otp")?.disabled === true);
      assert.match(await page.locator("#forgot-otp-error").innerText(), /Mã đã hết hiệu lực hoặc nhập sai quá 5 lần/);

      await page.evaluate(() => {
        document.querySelector("form.auth-form")?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      });
      assert.match(await page.locator("#forgot-otp-error").innerText(), /Mã đã hết hiệu lực hoặc nhập sai quá 5 lần/);
      assert.doesNotMatch(await page.locator("#forgot-otp-error").innerText(), /Nhập đủ 6 chữ số/);

      // Part B: Verify OTP -> Step 3 -> "Đổi email" -> submit same email during cooldown -> Step 2 is NOT stuck with old code
      const userBack = await registerThrowawayAccount(ctx, "back");
      const logOffsetB = beLogPath && fs.existsSync(beLogPath) ? fs.statSync(beLogPath).size : 0;
      const tBack = Date.now() - 500;
      await page.goto(`${cfg.baseUrl}/quen-mat-khau`);
      await page.locator("#forgot-email").fill(userBack.email);
      await page.getByRole("button", { name: "Gửi mã" }).click();
      await page.locator("#forgot-otp").waitFor({ state: "visible" });
      const mailB = await waitForCapturedEmail(userBack.email, "Mã đặt lại mật khẩu FaSearch:", tBack, logOffsetB);
      const codeB = extractOtpCode(mailB);

      await page.locator("#forgot-otp").fill(codeB);
      await page.locator("#forgot-new").waitFor({ state: "visible" });

      await page.getByRole("button", { name: "Đổi email" }).click();
      await page.locator("#forgot-email").waitFor({ state: "visible" });
      await page.getByRole("button", { name: "Gửi mã" }).click();
      await page.locator("#forgot-otp").waitFor({ state: "visible" });
      assert.equal(await page.locator("#forgot-otp").inputValue(), "");
      assert.equal(await page.locator("#forgot-otp").isDisabled(), true);
      assert.match(await page.locator("#forgot-otp-error").innerText(), /Mã đã hết hiệu lực hoặc nhập sai quá 5 lần/);
    } finally {
      await ctx.close();
    }
  });

  test("mobile 390px light and dark screenshots of every OTP step", { timeout: 120000 }, async (t) => {
    if (!shotsDir) return t.skip("E2E_OTP_SHOTS not set");
    if (!mailSinkUrl && !beLogPath) return t.skip("requires E2E_MAIL_SINK_URL or E2E_BE_LOG");

    for (const theme of ["light", "dark"]) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
      await ctx.addCookies([{ name: "fa-lang", value: "vi", url: cfg.baseUrl }]);
      await ctx.addInitScript(({ th }) => localStorage.setItem("fa-theme", th), { th: theme });
      const page = await ctx.newPage();
      try {
        const user = await registerThrowawayAccount(ctx, `shot_${theme}`);
        const logOffset = beLogPath && fs.existsSync(beLogPath) ? fs.statSync(beLogPath).size : 0;
        const t0 = Date.now() - 500;

        await page.goto(`${cfg.baseUrl}/quen-mat-khau`);
        await page.locator("#forgot-email").waitFor({ state: "visible" });
        await snap(page, `step1-email-390-${theme}.png`);

        await page.locator("#forgot-email").fill(user.email);
        await page.getByRole("button", { name: "Gửi mã" }).click();
        await page.locator("#forgot-otp").waitFor({ state: "visible" });
        await snap(page, `step2-code-390-${theme}.png`);

        const mail = await waitForCapturedEmail(user.email, "Mã đặt lại mật khẩu FaSearch:", t0, logOffset);
        const code = extractOtpCode(mail);
        const wrong = code === "000000" ? "111111" : "000000";

        await page.locator("#forgot-otp").fill(wrong);
        await page.locator("#forgot-otp-error").waitFor({ state: "visible" });
        await snap(page, `step2-error-390-${theme}.png`);

        await page.locator("#forgot-otp").fill(code);
        await page.locator("#forgot-new").waitFor({ state: "visible" });
        await snap(page, `step3-password-390-${theme}.png`);

        await page.locator("#forgot-new").fill("MatKhauAnh390!");
        await page.locator("#forgot-confirm").fill("MatKhauAnh390!");
        await page.getByRole("button", { name: "Đặt mật khẩu" }).click();
        await page.getByRole("heading", { name: "Đã đặt mật khẩu mới" }).waitFor({ state: "visible" });
        await snap(page, `step4-done-390-${theme}.png`);
      } finally {
        await ctx.close();
      }
    }
  });
});
