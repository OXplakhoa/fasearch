"use client";
import { useT } from "@/i18n/provider";

import Link from "next/link";
import { FormEvent, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { authLogin, authMe, AuthApiError, isAuthAbort } from "@/lib/customer-auth-client";
import { AccessFrameIcon, EyeIcon } from "./auth-icons";
import { AuthEditorial } from "./auth-editorial";
import { AuthThreadline } from "./auth-threadline";
import { FieldMessage, RequiredMark, enterMovesToNextField, useFieldErrors } from "@/components/ui/form-field";
import { consumeLoginPrefillEmail } from "@/lib/password-otp";
import "./auth.css";

export function LoginPanel({ returnTo, initialIdentifier = "" }: { returnTo: string; initialIdentifier?: string }) {
  const t = useT();
  const router = useRouter();
  const [username, setUsername] = useState(initialIdentifier);
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const busyRef = useRef(false);
  const liveRef = useRef(true);
  const meRef = useRef<AbortController | null>(null);
  const submitRef = useRef<AbortController | null>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    liveRef.current = true;
    let active = true;
    if (!initialIdentifier) {
      queueMicrotask(() => {
        if (!active) return;
        const prefill = consumeLoginPrefillEmail();
        if (prefill) setUsername((prev) => prev || prefill);
      });
    }
    const controller = new AbortController();
    meRef.current = controller;
    authMe(controller.signal)
      .then(() => { if (liveRef.current && !submitRef.current) router.replace(returnTo); })
      .catch(() => {});
    return () => {
      active = false;
      liveRef.current = false;
      controller.abort();
      submitRef.current?.abort();
      if (meRef.current === controller) meRef.current = null;
    };
  }, [returnTo, router, initialIdentifier]);

  // CF-02: lỗi nhập liệu phải chỉ đúng ô. Trước đây focus luôn nhảy vào khối
  // thông báo nên người dùng phải tự tìm ô sai. Ô cụ thể được focus trực tiếp;
  // khối thông báo chỉ nhận focus khi lỗi không gắn với ô nào (ví dụ lỗi máy chủ).
  useEffect(() => { if (error) errorRef.current?.focus(); }, [error]);

  const v = useFieldErrors(["username", "password"] as const, {
    username: () => !username.trim() && t("Nhập tên đăng nhập, email hoặc số điện thoại."),
    password: () => !password && t("Nhập mật khẩu."),
  }, (key) => `login-${key}`);
  // Sai thông tin đăng nhập (lỗi máy chủ) vẫn tô cả hai ô và trỏ tới khối lỗi.
  const control = (key: "username" | "password") => {
    const own = v.props(key, { required: true, messageId: `login-${key}-msg` });
    return error && !v.errors[key]
      ? { ...own, "aria-invalid": true as const, "aria-describedby": "login-error" }
      : own;
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busyRef.current) return;
    if (!v.validate()) { setError(""); return; }
    meRef.current?.abort();
    meRef.current = null;
    const controller = new AbortController();
    submitRef.current = controller;
    busyRef.current = true;
    setBusy(true);
    setError("");
    let succeeded = false;
    try {
      await authLogin(username.trim(), password, controller.signal);
      if (!liveRef.current || controller.signal.aborted || submitRef.current !== controller) return;
      // Đăng nhập xong: giữ form khóa ở trạng thái "Đang đăng nhập…" cho tới khi
      // rời trang. Không xóa mật khẩu, không mở khóa — nếu không, trong lúc chờ
      // chuyển trang một lần gửi form nữa (Enter, trình quản lý mật khẩu) sẽ chạy
      // kiểm tra với mật khẩu rỗng và nháy lỗi dù đã đăng nhập thành công.
      succeeded = true;
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("fasearch-auth-change"));
      }
      router.replace(returnTo);
    } catch (failure) {
      if (!liveRef.current || controller.signal.aborted || isAuthAbort(failure)) return;
      setError(failure instanceof AuthApiError ? t.error(failure) : t("Không thể đăng nhập lúc này. Thử lại."));
      setPassword("");
    } finally {
      if (!succeeded && submitRef.current === controller) {
        submitRef.current = null;
        busyRef.current = false;
        if (liveRef.current) setBusy(false);
      }
    }
  }

  return (
    <div className="authPage is-login">
      <AuthThreadline />
      <div className="auth-content">
        <div className="auth-layout">
          <AuthEditorial />
          <div className="auth-form-wrap">
            <form className="auth-form fa-form" onSubmit={submit} onKeyDown={enterMovesToNextField} noValidate aria-busy={busy}>
              <span className="auth-rule" aria-hidden="true" />
              <p className="auth-access"><AccessFrameIcon /><span>{t("Tài khoản FaSearch")}</span></p>
              <h1>{t("Đăng nhập")}</h1>
              <p className="auth-welcome">{t("Chào mừng bạn trở lại.")}</p>
              <div className="auth-field">
                <label htmlFor="login-username">{t("Tên đăng nhập, email hoặc số điện thoại")}<RequiredMark /></label>
                <input
                  id="login-username"
                  className="auth-control"
                  type="text"
                  inputMode="text"
                  value={username}
                  onChange={(e) => { setUsername(e.target.value); v.change("username"); if (error) setError(""); }}
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  {...control("username")}
                  required
                />
                <FieldMessage id="login-username-msg" error={v.errors.username} />
              </div>
              <div className="auth-field">
                <label htmlFor="login-password">{t("Mật khẩu")}<RequiredMark /></label>
                <div className="auth-password">
                  <input
                    id="login-password"
                    className="auth-control"
                    type={show ? "text" : "password"}
                    value={password}
                    onChange={(e) => { setPassword(e.target.value); v.change("password"); if (error) setError(""); }}
                    autoComplete="current-password"
                    {...control("password")}
                    required
                  />
                  <button
                    className="auth-eye"
                    type="button"
                    aria-pressed={show}
                    aria-label={show ? t("Ẩn mật khẩu") : t("Hiện mật khẩu")}
                    onClick={() => setShow((v) => !v)}
                  >
                    <EyeIcon hidden={show} />
                  </button>
                </div>
                <FieldMessage id="login-password-msg" error={v.errors.password} />
              </div>
              {error ? (
                <p ref={errorRef} id="login-error" tabIndex={-1} className="auth-status is-error" role="alert">{t.text(error)}</p>
              ) : v.summary ? (
                <p className="auth-status is-error" role="alert">{v.summary}</p>
              ) : busy ? (
                <p className="auth-status is-info" role="status">{t("Đang đăng nhập…")}</p>
              ) : null}
              <div className="auth-actions">
                <button className="auth-button is-primary" type="submit" disabled={busy}>
                  {busy ? t("Đang đăng nhập…") : t("Đăng nhập")}
                </button>
              </div>
              <div className="auth-links">
                <span className="auth-secondary">{t("Chưa có tài khoản?")}</span>
                <Link className="auth-link" href={returnTo === "/" ? "/dang-ky" : { pathname: "/dang-ky", query: { next: returnTo } }}>{t("Tạo tài khoản")}</Link>
              </div>
              <div className="auth-links">
                <span className="auth-secondary">{t("Quên mật khẩu?")}</span>
                <Link className="auth-link" href="/quen-mat-khau">{t("Đặt lại qua email")}</Link>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
