"use client";
import { CustomerAuthLink } from "./customer-auth-link";
import { useT } from "@/i18n/provider";

import Link from "next/link";
import { FormEvent, useEffect, useRef, useState } from "react";
import {
  AuthApiError,
  isAuthAbort,
  requestPasswordReset,
  resetPassword,
  verifyPasswordResetOtp,
} from "@/lib/customer-auth-client";
import { AccessFrameIcon, EyeIcon } from "./auth-icons";
import { AuthEditorial } from "./auth-editorial";
import { EmailDomains } from "@/components/ui/email-domains";
import { FieldMessage, RequiredMark, enterMovesToNextField, useFieldErrors } from "@/components/ui/form-field";
import {
  OTP_LENGTH,
  OTP_MAX_ATTEMPTS,
  OTP_TTL_MS,
  formatCountdown,
  maskEmail,
  sanitizeOtpInput,
  saveLoginPrefillEmail,
} from "@/lib/password-otp";
import "./auth.css";

type Step = "email" | "code" | "password" | "done";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function ForgotPasswordPanel() {
  const t = useT();
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [submittedEmail, setSubmittedEmail] = useState("");
  const [code, setCode] = useState("");
  const [codeFocused, setCodeFocused] = useState(false);
  const [wrongAttempts, setWrongAttempts] = useState(0);
  const [codeBurned, setCodeBurned] = useState(false);
  const [otpConsumed, setOtpConsumed] = useState(false);
  const [shakeKey, setShakeKey] = useState(0);
  const [resetTicket, setResetTicket] = useState("");
  const [nextPassword, setNextPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState("");
  const [cooldownUntil, setCooldownUntil] = useState<number>(0);
  const [codeExpiresAt, setCodeExpiresAt] = useState<number>(0);
  const [cooldownSeconds, setCooldownSeconds] = useState<number>(0);

  const busyRef = useRef(false);
  const liveRef = useRef(true);
  const submitRef = useRef<AbortController | null>(null);
  const emailInputRef = useRef<HTMLInputElement>(null);
  const otpInputRef = useRef<HTMLInputElement>(null);
  const passwordInputRef = useRef<HTMLInputElement>(null);
  const passwordErrorRef = useRef<HTMLDivElement>(null);
  const doneHeadingRef = useRef<HTMLHeadingElement>(null);
  const lastAutoSubmittedRef = useRef("");

  useEffect(() => {
    liveRef.current = true;
    return () => {
      liveRef.current = false;
      submitRef.current?.abort();
    };
  }, []);

  // Honest countdown timer driven by server cooldownUntil timestamp.
  useEffect(() => {
    if (!cooldownUntil) return;
    const timer = window.setInterval(() => {
      const rem = Math.max(0, Math.ceil((cooldownUntil - Date.now()) / 1000));
      setCooldownSeconds(rem);
      if (rem === 0) window.clearInterval(timer);
    }, 250);
    return () => window.clearInterval(timer);
  }, [cooldownUntil]);

  // Mark code expired locally once 10 minutes pass.
  useEffect(() => {
    if (step !== "code" || !codeExpiresAt || codeBurned) return;
    const msLeft = Math.max(0, codeExpiresAt - Date.now());
    const timer = window.setTimeout(() => {
      if (liveRef.current) {
        setCodeBurned(true);
        setError(t("Mã đã hết hiệu lực hoặc nhập sai quá 5 lần."));
      }
    }, msLeft);
    return () => window.clearTimeout(timer);
  }, [step, codeExpiresAt, codeBurned, t]);

  // Focus first control on step transitions.
  useEffect(() => {
    const target =
      step === "email" ? emailInputRef.current :
      step === "code" ? otpInputRef.current :
      step === "password" ? passwordInputRef.current :
      doneHeadingRef.current;
    if (!target) return;
    const raf = requestAnimationFrame(() => target.focus());
    return () => cancelAnimationFrame(raf);
  }, [step]);

  // Focus Step 3 server error banner so keyboard/SR users land on the message + "Yêu cầu mã mới".
  useEffect(() => {
    if (step === "password" && error) passwordErrorRef.current?.focus();
  }, [step, error]);

  const emailV = useFieldErrors(["email"] as const, {
    email: () => !EMAIL_PATTERN.test(email.trim()) && t("Nhập địa chỉ email đúng định dạng."),
  }, () => "forgot-email");
  const emailProps = emailV.props("email", { required: true, messageId: "forgot-email-msg" });

  const passwordV = useFieldErrors(["new", "confirm"] as const, {
    new: () => (nextPassword.length < 6 || nextPassword.length > 100) && t("Mật khẩu mới phải từ 6 đến 100 ký tự."),
    confirm: () => (!confirmPassword ? t("Nhập lại mật khẩu mới.") : nextPassword !== confirmPassword && t("Mật khẩu nhập lại chưa khớp.")),
  }, (key) => `forgot-${key}`);

  const passwordControl = (key: "new" | "confirm", hasHint = false) => {
    const own = passwordV.props(key, { required: true, messageId: `forgot-${key}-msg`, hasHint });
    return error && !passwordV.errors[key]
      ? { ...own, "aria-invalid": true as const, "aria-describedby": "forgot-password-error" }
      : own;
  };

  async function sendCode(targetEmail: string, isResend: boolean) {
    if (busyRef.current) return;
    const controller = new AbortController();
    submitRef.current = controller;
    busyRef.current = true;
    setBusy(true);
    if (isResend) setResending(true);
    setError("");
    try {
      const res = await requestPasswordReset(targetEmail, controller.signal);
      if (!liveRef.current || controller.signal.aborted || submitRef.current !== controller) return;
      const cd = Math.max(0, res.cooldownSeconds);
      setSubmittedEmail(targetEmail);
      setCooldownSeconds(cd);
      setCooldownUntil(cd > 0 ? Date.now() + cd * 1000 : 0);
      setCodeExpiresAt(Date.now() + OTP_TTL_MS);
      setCode("");
      setWrongAttempts(0);
      setCodeBurned(false);
      setOtpConsumed(false);
      lastAutoSubmittedRef.current = "";
      setStep("code");
      requestAnimationFrame(() => otpInputRef.current?.focus());
    } catch (failure) {
      if (!liveRef.current || controller.signal.aborted || isAuthAbort(failure)) return;
      setError(failure instanceof AuthApiError ? t.error(failure) : t("Không gửi được yêu cầu lúc này. Thử lại."));
    } finally {
      if (submitRef.current === controller) {
        submitRef.current = null;
        busyRef.current = false;
        if (liveRef.current) {
          setBusy(false);
          setResending(false);
        }
      }
    }
  }

  async function handleEmailSubmit(event: FormEvent) {
    event.preventDefault();
    if (busyRef.current) return;
    if (!emailV.validate()) { setError(""); return; }
    const trimmed = email.trim();
    // If user went back to "Đổi email" and kept the same email during cooldown:
    // return directly if OTP is still unconsumed & live; otherwise show burned/countdown instead of a stale prefilled code.
    if (trimmed.toLowerCase() === submittedEmail.toLowerCase() && cooldownSeconds > 0) {
      if (!codeBurned && !otpConsumed) {
        setError("");
        setStep("code");
        return;
      }
      setCode("");
      setCodeBurned(true);
      setError(t("Mã đã hết hiệu lực hoặc nhập sai quá 5 lần."));
      setStep("code");
      return;
    }
    await sendCode(trimmed, false);
  }

  async function submitOtpCode(rawCode: string) {
    if (busyRef.current) return;
    if (codeBurned) {
      setError(t("Mã đã hết hiệu lực hoặc nhập sai quá 5 lần."));
      return;
    }
    const clean = sanitizeOtpInput(rawCode);
    if (clean.length < OTP_LENGTH) {
      setError(t("Nhập đủ 6 chữ số."));
      otpInputRef.current?.focus();
      return;
    }
    const controller = new AbortController();
    submitRef.current = controller;
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      const verified = await verifyPasswordResetOtp(submittedEmail, clean, controller.signal);
      if (!liveRef.current || controller.signal.aborted || submitRef.current !== controller) return;
      setCode("");
      setOtpConsumed(true);
      lastAutoSubmittedRef.current = "";
      setResetTicket(verified.resetTicket);
      setNextPassword("");
      setConfirmPassword("");
      passwordV.reset();
      setStep("password");
    } catch (failure) {
      if (!liveRef.current || controller.signal.aborted || isAuthAbort(failure)) return;
      if (failure instanceof AuthApiError && failure.code === "PASSWORD_OTP_INVALID") {
        const nextWrong = wrongAttempts + 1;
        setWrongAttempts(nextWrong);
        setShakeKey((k) => k + 1);
        setCode("");
        lastAutoSubmittedRef.current = "";
        if (nextWrong >= OTP_MAX_ATTEMPTS || (codeExpiresAt > 0 && Date.now() >= codeExpiresAt)) {
          setCodeBurned(true);
          setError(t("Mã đã hết hiệu lực hoặc nhập sai quá 5 lần."));
        } else {
          setError(t.error(failure));
          requestAnimationFrame(() => otpInputRef.current?.focus());
        }
      } else {
        setError(failure instanceof AuthApiError ? t.error(failure) : t("Không thể xác nhận mã lúc này. Thử lại."));
        requestAnimationFrame(() => otpInputRef.current?.focus());
      }
    } finally {
      if (submitRef.current === controller) {
        submitRef.current = null;
        busyRef.current = false;
        if (liveRef.current) setBusy(false);
      }
    }
  }

  function handleOtpChange(rawValue: string) {
    if (busyRef.current || codeBurned) return;
    const clean = sanitizeOtpInput(rawValue);
    setCode(clean);
    if (error) setError("");
    if (clean.length === OTP_LENGTH && lastAutoSubmittedRef.current !== clean) {
      lastAutoSubmittedRef.current = clean;
      void submitOtpCode(clean);
    } else if (clean.length < OTP_LENGTH) {
      lastAutoSubmittedRef.current = "";
    }
  }

  function handleCodeFormSubmit(event: FormEvent) {
    event.preventDefault();
    void submitOtpCode(code);
  }

  async function handlePasswordSubmit(event: FormEvent) {
    event.preventDefault();
    if (busyRef.current) return;
    if (!passwordV.validate()) { setError(""); return; }
    const controller = new AbortController();
    submitRef.current = controller;
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      await resetPassword(resetTicket, nextPassword, controller.signal);
      if (!liveRef.current || controller.signal.aborted || submitRef.current !== controller) return;
      saveLoginPrefillEmail(submittedEmail);
      setNextPassword("");
      setConfirmPassword("");
      setResetTicket("");
      setStep("done");
    } catch (failure) {
      if (!liveRef.current || controller.signal.aborted || isAuthAbort(failure)) return;
      setError(failure instanceof AuthApiError ? t.error(failure) : t("Đặt lại mật khẩu chưa thành công. Thử lại."));
    } finally {
      if (submitRef.current === controller) {
        submitRef.current = null;
        busyRef.current = false;
        if (liveRef.current) setBusy(false);
      }
    }
  }

  function goBackToEmail() {
    submitRef.current?.abort();
    submitRef.current = null;
    busyRef.current = false;
    setBusy(false);
    setResending(false);
    setError("");
    if (step === "password") {
      setResetTicket("");
      setCode("");
      setNextPassword("");
      setConfirmPassword("");
      passwordV.reset();
    }
    emailV.reset();
    setStep("email");
  }

  const activeIndex = Math.min(code.length, OTP_LENGTH - 1);
  const heading =
    step === "email" ? t("Quên mật khẩu") :
    step === "code" ? t("Nhập mã xác nhận") :
    step === "password" ? t("Mật khẩu mới") :
    t("Đã đặt mật khẩu mới");

  const subtitle =
    step === "email" ? t("Nhập email đã đăng ký để nhận mã đặt lại mật khẩu.") :
    step === "password" ? t("Tạo mật khẩu mới cho tài khoản của bạn.") :
    "";

  const announcement =
    step === "email" ? t("Bước 1: Nhập email đặt lại mật khẩu.") :
    step === "code" ? t("Bước 2: Nhập mã xác nhận 6 chữ số.") :
    step === "password" ? t("Bước 3: Tạo mật khẩu mới.") :
    t("Đặt mật khẩu mới thành công.");

  return (
    <div className="authPage">
      <div className="auth-content">
        <div className="auth-layout">
          <AuthEditorial />
          <div className="auth-form-wrap">
            <div className="fa-sr" aria-live="polite" aria-atomic="true">{announcement}</div>
            <div key={step} className="otp-step-panel">
              {step === "email" ? (
                <form className="auth-form fa-form" onSubmit={handleEmailSubmit} noValidate aria-busy={busy}>
                  <span className="auth-rule" aria-hidden="true" />
                  <p className="auth-access"><AccessFrameIcon /><span>{t("Tài khoản FaSearch")}</span></p>
                  <h1>{heading}</h1>
                  <p className="auth-welcome">{subtitle}</p>
                  <div className="auth-field">
                    <label htmlFor="forgot-email">Email<RequiredMark /></label>
                    <input
                      ref={emailInputRef}
                      id="forgot-email"
                      className="auth-control"
                      type="email"
                      value={email}
                      onChange={(e) => { setEmail(e.target.value); emailV.change("email"); if (error) setError(""); }}
                      autoComplete="email"
                      autoCapitalize="none"
                      spellCheck={false}
                      {...emailProps}
                      aria-invalid={emailProps["aria-invalid"] ?? (error ? true : undefined)}
                      aria-describedby={emailProps["aria-describedby"] ?? (error ? "forgot-error" : undefined)}
                      required
                    />
                    <EmailDomains value={email} onPick={(picked) => { setEmail(picked); emailV.change("email"); if (error) setError(""); }} />
                    <FieldMessage id="forgot-email-msg" error={emailV.errors.email} />
                  </div>
                  {error ? (
                    <p id="forgot-error" className="auth-status is-error" role="alert">{t.text(error)}</p>
                  ) : emailV.summary ? (
                    <p className="auth-status is-error" role="alert">{emailV.summary}</p>
                  ) : null}
                  <div className="auth-actions">
                    <button className="auth-button is-primary" type="submit" disabled={busy}>
                      {busy ? t("Đang gửi…") : t("Gửi mã")}
                    </button>
                  </div>
                  <div className="auth-links">
                    <span className="auth-secondary">{t("Nhớ mật khẩu rồi?")}</span>
                    <CustomerAuthLink className="auth-link">{t("Đăng nhập")}</CustomerAuthLink>
                  </div>
                </form>
              ) : step === "code" ? (
                <form className="auth-form fa-form" onSubmit={handleCodeFormSubmit} noValidate aria-busy={busy}>
                  <span className="auth-rule" aria-hidden="true" />
                  <p className="auth-access"><AccessFrameIcon /><span>{t("Tài khoản FaSearch")}</span></p>
                  <h1>{heading}</h1>
                  <div className="otp-recipient-row">
                    <p className="auth-welcome otp-recipient-text">
                      {t("Đã gửi mã tới {0}", [maskEmail(submittedEmail)])}
                    </p>
                    <button type="button" className="otp-text-btn" onClick={goBackToEmail} disabled={busy}>
                      {t("Đổi email")}
                    </button>
                  </div>

                  <div className="auth-field">
                    <label htmlFor="forgot-otp">{t("Mã 6 chữ số")}<RequiredMark /></label>
                    <div
                      className="otp-group"
                      onClick={() => otpInputRef.current?.focus()}
                    >
                      <input
                        ref={otpInputRef}
                        id="forgot-otp"
                        className="otp-real-input"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        pattern="[0-9]*"
                        value={code}
                        onChange={(e) => handleOtpChange(e.target.value)}
                        onPaste={(e) => {
                          e.preventDefault();
                          handleOtpChange(e.clipboardData.getData("text"));
                        }}
                        onFocus={() => setCodeFocused(true)}
                        onBlur={() => setCodeFocused(false)}
                        aria-invalid={error ? true : undefined}
                        aria-describedby={error ? "forgot-otp-error" : "forgot-otp-hint"}
                        disabled={(busy && !resending) || codeBurned}
                        required
                      />
                      <div
                        key={shakeKey}
                        className={`otp-cells${shakeKey > 0 && error ? " is-shaking" : ""}`}
                        aria-hidden="true"
                      >
                        {Array.from({ length: OTP_LENGTH }, (_, idx) => {
                          const digit = code[idx] ?? "";
                          const isActive = codeFocused && !codeBurned && idx === activeIndex;
                          const isFilled = digit !== "";
                          const isErr = Boolean(error);
                          return (
                            <span
                              key={idx}
                              className={`otp-cell${isActive ? " is-active" : ""}${isFilled ? " is-filled" : ""}${isErr ? " is-error" : ""}`}
                            >
                              {digit ? (
                                <span className="otp-digit">{digit}</span>
                              ) : isActive ? (
                                <span className="otp-caret" />
                              ) : null}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                    {error ? (
                      <p id="forgot-otp-error" className="fa-field-error" role="alert">
                        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
                          <circle cx="8" cy="8" r="6.6" fill="none" stroke="currentColor" strokeWidth="1.5" />
                          <path d="M8 4.6v4.1" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                          <circle cx="8" cy="11.2" r="0.95" fill="currentColor" />
                        </svg>
                        <span>{t.text(error)}</span>
                      </p>
                    ) : (
                      <p id="forgot-otp-hint" className="auth-note">{t("Mã có hiệu lực trong 10 phút.")}</p>
                    )}
                  </div>

                  <div className="auth-actions">
                    {codeBurned ? (
                      <button
                        className="auth-button is-primary"
                        type="button"
                        disabled={busy || cooldownSeconds > 0}
                        onClick={() => void sendCode(submittedEmail, true)}
                      >
                        {resending
                          ? t("Đang gửi…")
                          : cooldownSeconds > 0
                            ? t("Gửi lại mã sau {0}", [formatCountdown(cooldownSeconds)])
                            : t("Gửi mã mới")}
                      </button>
                    ) : (
                      <button className="auth-button is-primary" type="submit" disabled={busy || code.length < OTP_LENGTH}>
                        {busy && !resending ? t("Đang xác nhận…") : t("Xác nhận")}
                      </button>
                    )}
                  </div>

                  <div className="otp-footer-row">
                    {!codeBurned ? (
                      <button
                        type="button"
                        className="otp-text-btn otp-resend"
                        disabled={busy || cooldownSeconds > 0}
                        onClick={() => void sendCode(submittedEmail, true)}
                      >
                        {resending
                          ? t("Đang gửi…")
                          : cooldownSeconds > 0
                            ? t("Gửi lại mã sau {0}", [formatCountdown(cooldownSeconds)])
                            : t("Gửi lại mã")}
                      </button>
                    ) : <span />}
                    <CustomerAuthLink className="auth-link">{t("Đăng nhập")}</CustomerAuthLink>
                  </div>
                </form>
              ) : step === "password" ? (
                <form
                  className="auth-form fa-form"
                  onSubmit={handlePasswordSubmit}
                  onKeyDown={enterMovesToNextField}
                  noValidate
                  aria-busy={busy}
                >
                  <span className="auth-rule" aria-hidden="true" />
                  <p className="auth-access"><AccessFrameIcon /><span>{t("Tài khoản FaSearch")}</span></p>
                  <h1>{heading}</h1>
                  <p className="auth-welcome">{subtitle}</p>
                  <div className="auth-field">
                    <label htmlFor="forgot-new">{t("Mật khẩu mới")}<RequiredMark /></label>
                    <div className="auth-password">
                      <input
                        ref={passwordInputRef}
                        id="forgot-new"
                        className="auth-control"
                        type={showNew ? "text" : "password"}
                        value={nextPassword}
                        onChange={(e) => { setNextPassword(e.target.value); passwordV.change("new"); if (error) setError(""); }}
                        autoComplete="new-password"
                        enterKeyHint="next"
                        {...passwordControl("new", true)}
                        required
                      />
                      <button
                        className="auth-eye"
                        type="button"
                        aria-pressed={showNew}
                        aria-label={showNew ? t("Ẩn mật khẩu") : t("Hiện mật khẩu")}
                        onClick={() => setShowNew((s) => !s)}
                      >
                        <EyeIcon hidden={showNew} />
                      </button>
                    </div>
                    <FieldMessage id="forgot-new-msg" error={passwordV.errors.new} hint={t("Từ 6 đến 100 ký tự.")} hintClassName="auth-note" />
                  </div>
                  <div className="auth-field">
                    <label htmlFor="forgot-confirm">{t("Nhập lại mật khẩu mới")}<RequiredMark /></label>
                    <div className="auth-password">
                      <input
                        id="forgot-confirm"
                        className="auth-control"
                        type={showConfirm ? "text" : "password"}
                        value={confirmPassword}
                        onChange={(e) => { setConfirmPassword(e.target.value); passwordV.change("confirm"); if (error) setError(""); }}
                        autoComplete="new-password"
                        enterKeyHint="done"
                        {...passwordControl("confirm")}
                        required
                      />
                      <button
                        className="auth-eye"
                        type="button"
                        aria-pressed={showConfirm}
                        aria-label={showConfirm ? t("Ẩn mật khẩu") : t("Hiện mật khẩu")}
                        onClick={() => setShowConfirm((s) => !s)}
                      >
                        <EyeIcon hidden={showConfirm} />
                      </button>
                    </div>
                    <FieldMessage id="forgot-confirm-msg" error={passwordV.errors.confirm} />
                  </div>
                  {error ? (
                    <div ref={passwordErrorRef} id="forgot-password-error" tabIndex={-1} className="auth-status is-error" role="alert">
                      <p style={{ margin: 0 }}>{t.text(error)}</p>
                      <button type="button" className="otp-text-btn" style={{ marginTop: 8 }} onClick={goBackToEmail}>
                        {t("Yêu cầu mã mới")}
                      </button>
                    </div>
                  ) : passwordV.summary ? (
                    <p className="auth-status is-error" role="alert">{passwordV.summary}</p>
                  ) : null}
                  <div className="auth-actions">
                    <button className="auth-button is-primary" type="submit" disabled={busy}>
                      {busy ? t("Đang đặt mật khẩu…") : t("Đặt mật khẩu")}
                    </button>
                  </div>
                  <div className="auth-links">
                    <button type="button" className="otp-text-btn" onClick={goBackToEmail} disabled={busy}>
                      {t("Đổi email")}
                    </button>
                    <CustomerAuthLink className="auth-link">{t("Đăng nhập")}</CustomerAuthLink>
                  </div>
                </form>
              ) : (
                <div className="auth-form">
                  <span className="auth-rule" aria-hidden="true" />
                  <p className="auth-access"><AccessFrameIcon /><span>{t("Tài khoản FaSearch")}</span></p>
                  <h1 ref={doneHeadingRef} tabIndex={-1}>{heading}</h1>
                  <p className="auth-welcome">{t("Mọi phiên đăng nhập cũ đã hết hiệu lực.")}</p>
                  <div className="auth-actions">
                    <Link className="auth-button is-primary" href="/dang-nhap" onClick={() => saveLoginPrefillEmail(submittedEmail)}>
                      {t("Đăng nhập")}
                    </Link>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
