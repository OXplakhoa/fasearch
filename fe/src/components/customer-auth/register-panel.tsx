"use client";
import { useT } from "@/i18n/provider";

import Link from "next/link";
import { FormEvent, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { authRegister, AuthApiError, isAuthAbort } from "@/lib/customer-auth-client";
import { AccessFrameIcon, EyeIcon } from "./auth-icons";
import { AuthEditorial } from "./auth-editorial";
import { FieldMessage, RequiredMark, enterMovesToNextField, phoneFieldError, useFieldErrors } from "@/components/ui/form-field";
import { EmailDomains } from "@/components/ui/email-domains";
import { PhoneInput } from "@/components/ui/phone-input";
import "./auth.css";

type FieldKey = "username" | "password" | "email" | "lastName" | "phoneNumber";
const ORDER: readonly FieldKey[] = ["username", "password", "email", "lastName", "phoneNumber"];

export function RegisterPanel({ returnTo }: { returnTo: string }) {
  const t = useT();
  const router = useRouter();
  const [values, setValues] = useState({
    username: "", password: "", email: "", firstName: "", lastName: "", phoneNumber: "", gender: "",
  });
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const busyRef = useRef(false);
  const liveRef = useRef(true);
  const submitRef = useRef<AbortController | null>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    liveRef.current = true;
    return () => {
      liveRef.current = false;
      submitRef.current?.abort();
    };
  }, []);
  // Lỗi gắn với ô: focus ô đó (useFieldErrors lo). Khối lỗi chỉ nhận focus khi
  // lỗi máy chủ không chỉ ra ô nào.
  const fieldFocus = useRef(false);
  useEffect(() => {
    if (!error) return;
    if (fieldFocus.current) { fieldFocus.current = false; return; }
    errorRef.current?.focus();
  }, [error]);

  const v = useFieldErrors(ORDER, {
    username: () => {
      const n = values.username.trim().length;
      return (n < 4 || n > 50) && t("Tên đăng nhập phải từ 4 đến 50 ký tự.");
    },
    password: () => (values.password.length < 6 || values.password.length > 100) && t("Mật khẩu phải từ 6 đến 100 ký tự."),
    email: () => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim()) && t("Email chưa đúng định dạng."),
    lastName: () => !values.lastName.trim() && t("Nhập tên của bạn."),
    phoneNumber: () => phoneFieldError(values.phoneNumber, t),
  }, (key) => `register-${key}`);
  const fieldErrors = v.errors;

  function set(key: keyof typeof values, value: string) {
    setValues((prev) => ({ ...prev, [key]: value }));
    if ((ORDER as readonly string[]).includes(key)) v.change(key as FieldKey);
    if (error) setError("");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busyRef.current) return;
    // CF-02: ô sai được tô và focus ô sai đầu tiên theo thứ tự biểu mẫu.
    if (!v.validate()) { setError(""); return; }
    const controller = new AbortController();
    submitRef.current = controller;
    busyRef.current = true;
    setBusy(true);
    setError("");
    let succeeded = false;
    try {
      await authRegister({ ...values, username: values.username.trim(), email: values.email.trim(), lastName: values.lastName.trim(), firstName: values.firstName.trim(), phoneNumber: values.phoneNumber.trim() }, controller.signal);
      if (!liveRef.current || controller.signal.aborted || submitRef.current !== controller) return;
      succeeded = true;
      window.dispatchEvent(new CustomEvent("fasearch-auth-change"));
      router.replace(returnTo);
    } catch (failure) {
      if (!liveRef.current || controller.signal.aborted || isAuthAbort(failure)) return;
      if (failure instanceof AuthApiError) {
        const next: Partial<Record<FieldKey, string>> = {};
        for (const item of failure.errors ?? []) {
          if (item.field && (ORDER as readonly string[]).includes(item.field)) {
            next[item.field as FieldKey] = item.reason ?? t("Chưa hợp lệ.");
          }
        }
        const taken = { USERNAME_TAKEN: "username", EMAIL_TAKEN: "email", PHONE_TAKEN: "phoneNumber" } as const;
        const takenField = taken[failure.code as keyof typeof taken];
        if (takenField && !next[takenField]) next[takenField] = t.error(failure);
        fieldFocus.current = Object.keys(next).length > 0;
        v.setServerErrors(next);
        // Lỗi đã gắn đúng ô thì chỉ hiện ở ô đó, không lặp lại thành khung báo lỗi chung.
        setError(takenField ? "" : t.error(failure));
      } else {
        setError(t("Không thể tạo tài khoản lúc này. Thử lại."));
      }
    } finally {
      if (!succeeded && submitRef.current === controller) {
        submitRef.current = null;
        busyRef.current = false;
        if (liveRef.current) setBusy(false);
      }
    }
  }

  const field = (key: FieldKey, hasHint = false) => ({
    id: `register-${key}`,
    className: "auth-control",
    ...v.props(key, { required: true, messageId: `register-${key}-msg`, hasHint }),
  });
  const message = (key: FieldKey, hint?: string) => (
    <FieldMessage id={`register-${key}-msg`} error={fieldErrors[key]} hint={hint} hintClassName="auth-note" />
  );

  return (
    <div className="authPage">
      <div className="auth-content">
        <div className="auth-layout">
          <AuthEditorial />
          <div className="auth-form-wrap">
            <form className="auth-form fa-form" onSubmit={submit} onKeyDown={enterMovesToNextField} noValidate aria-busy={busy}>
              <span className="auth-rule" aria-hidden="true" />
              <p className="auth-access"><AccessFrameIcon /><span>{t("Tài khoản FaSearch")}</span></p>
              <h1>{t("Tạo tài khoản")}</h1>
              <p className="auth-welcome">{t("Một tài khoản để lưu gu và tiếp tục tìm kiếm.")}</p>

              <div className="auth-field">
                <label htmlFor="register-username">{t("Tên đăng nhập")}<RequiredMark /></label>
                <input {...field("username")} enterKeyHint="next" type="text" value={values.username} onChange={(e) => set("username", e.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} required />
                {message("username")}
              </div>
              <div className="auth-field">
                <label htmlFor="register-password">{t("Mật khẩu")}<RequiredMark /></label>
                <div className="auth-password">
                  <input {...field("password", true)} enterKeyHint="next" type={show ? "text" : "password"} value={values.password} onChange={(e) => set("password", e.target.value)} autoComplete="new-password" required />
                  <button className="auth-eye" type="button" aria-pressed={show} aria-label={show ? t("Ẩn mật khẩu") : t("Hiện mật khẩu")} onClick={() => setShow((v) => !v)}>
                    <EyeIcon hidden={show} />
                  </button>
                </div>
                {message("password", t("Từ 6 đến 100 ký tự."))}
              </div>
              <div className="auth-field">
                <label htmlFor="register-email">Email<RequiredMark /></label>
                <input {...field("email", true)} enterKeyHint="next" type="email" value={values.email} onChange={(e) => set("email", e.target.value)} autoComplete="email" autoCapitalize="none" spellCheck={false} required />
                <EmailDomains value={values.email} onPick={(email) => set("email", email)} />
                {message("email", t("Chúng tôi sẽ gửi email xác nhận tới địa chỉ này sau khi tạo tài khoản."))}
              </div>
              <div className="auth-name-grid">
                <div className="auth-field">
                  <label htmlFor="register-firstName">{t("Họ")}</label>
                  <input className="auth-control" id="register-firstName" enterKeyHint="next" type="text" value={values.firstName} onChange={(e) => set("firstName", e.target.value)} autoComplete="family-name" />
                </div>
                <div className="auth-field">
                  <label htmlFor="register-lastName">{t("Tên")}<RequiredMark /></label>
                  <input {...field("lastName")} enterKeyHint="next" id="register-lastName" type="text" value={values.lastName} onChange={(e) => set("lastName", e.target.value)} autoComplete="given-name" required />
                  {message("lastName")}
                </div>
              </div>
              <div className="auth-field">
                <label htmlFor="register-phoneNumber">{t("Số điện thoại")}<RequiredMark /></label>
                <PhoneInput countryCode {...field("phoneNumber")} enterKeyHint="done" value={values.phoneNumber} onValueChange={(value) => set("phoneNumber", value)} autoComplete="tel" required />
                {message("phoneNumber")}
              </div>
              <div className="auth-field">
                <label htmlFor="register-gender">{t("Giới tính (không bắt buộc)")}</label>
                <select className="auth-control" id="register-gender" value={values.gender} onChange={(e) => set("gender", e.target.value)}>
                  <option value="">{t("Không tiết lộ")}</option>
                  <option value="MALE">{t("Nam (giới tính)")}</option>
                  <option value="FEMALE">{t("Nữ")}</option>
                  <option value="OTHER">{t("Khác")}</option>
                </select>
              </div>

              {error ? <p ref={errorRef} tabIndex={-1} className="auth-status is-error" role="alert">{t.text(error)}</p> : v.summary ? <p className="auth-status is-error" role="alert">{v.summary}</p> : busy ? <p className="auth-status is-info" role="status">{t("Đang tạo tài khoản…")}</p> : null}
              <div className="auth-actions">
                <button className="auth-button is-primary" type="submit" disabled={busy}>{busy ? t("Đang tạo tài khoản…") : t("Tạo tài khoản")}</button>
              </div>
              <div className="auth-links">
                <span className="auth-secondary">{t("Đã có tài khoản?")}</span>
                <Link className="auth-link" href={returnTo === "/" ? "/dang-nhap" : { pathname: "/dang-nhap", query: { next: returnTo } }}>{t("Đăng nhập")}</Link>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
