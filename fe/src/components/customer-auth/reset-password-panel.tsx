"use client";
import { CustomerAuthLink } from "./customer-auth-link";
import { useT } from "@/i18n/provider";

import Link from "next/link";
import { FormEvent, useEffect, useRef, useState } from "react";
import { resetPassword, AuthApiError, isAuthAbort } from "@/lib/customer-auth-client";
import { AccessFrameIcon, EyeIcon } from "./auth-icons";
import { AuthEditorial } from "./auth-editorial";
import { FieldMessage, RequiredMark, useFieldErrors } from "@/components/ui/form-field";
import "./auth.css";

export function ResetPasswordPanel({ token }: { token: string }) {
  const t = useT();
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const busyRef = useRef(false);
  const liveRef = useRef(true);
  const submitRef = useRef<AbortController | null>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const doneRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    liveRef.current = true;
    return () => {
      liveRef.current = false;
      submitRef.current?.abort();
    };
  }, []);
  useEffect(() => { if (error) errorRef.current?.focus(); }, [error]);
  useEffect(() => { if (done) doneRef.current?.focus(); }, [done]);

  const v = useFieldErrors(["new", "confirm"] as const, {
    new: () => (next.length < 6 || next.length > 100) && t("Mật khẩu mới phải từ 6 đến 100 ký tự."),
    confirm: () => (!confirm ? t("Nhập lại mật khẩu mới.") : next !== confirm && t("Mật khẩu nhập lại chưa khớp.")),
  }, (key) => `reset-${key}`);
  // Lỗi máy chủ (token hết hạn…) không gắn với ô nào: trỏ cả hai ô tới khối lỗi.
  const control = (key: "new" | "confirm", hasHint = false) => {
    const own = v.props(key, { required: true, messageId: `reset-${key}-msg`, hasHint });
    return error && !v.errors[key] ? { ...own, "aria-invalid": true as const, "aria-describedby": "reset-error" } : own;
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busyRef.current) return;
    if (!v.validate()) { setError(""); return; }
    const controller = new AbortController();
    submitRef.current = controller;
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      await resetPassword(token, next, controller.signal);
      if (!liveRef.current || controller.signal.aborted || submitRef.current !== controller) return;
      setNext("");
      setConfirm("");
      setDone(true);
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

  return (
    <div className="authPage">
      <div className="auth-content">
        <div className="auth-layout">
          <AuthEditorial />
          <div className="auth-form-wrap">
            <form className="auth-form fa-form" onSubmit={submit} noValidate aria-busy={busy}>
              <span className="auth-rule" aria-hidden="true" />
              <p className="auth-access"><AccessFrameIcon /><span>{t("Tài khoản FaSearch")}</span></p>
              <h1>{t("Đặt lại mật khẩu")}</h1>
              {!token ? (
                <>
                  <p className="auth-status is-error" role="alert" tabIndex={-1}>
                    {t("Liên kết đặt lại mật khẩu không hợp lệ hoặc đã bị cắt ngắn.")}</p>
                  <div className="auth-actions">
                    <Link className="auth-button is-primary" href="/quen-mat-khau">{t("Yêu cầu liên kết mới")}</Link>
                  </div>
                </>
              ) : done ? (
                <p ref={doneRef} tabIndex={-1} className="auth-status is-info" role="status">
                  {t("Đặt lại mật khẩu thành công. Mọi phiên đăng nhập cũ đã hết hiệu lực.")}{" "}
                  <CustomerAuthLink className="auth-link">{t("Đăng nhập bằng mật khẩu mới →")}</CustomerAuthLink>
                </p>
              ) : (
                <>
                  <p className="auth-welcome">{t("Tạo mật khẩu mới cho tài khoản của bạn.")}</p>
                  <div className="auth-field">
                    <label htmlFor="reset-new">{t("Mật khẩu mới")}<RequiredMark /></label>
                    <div className="auth-password">
                      <input
                        id="reset-new"
                        className="auth-control"
                        type={show ? "text" : "password"}
                        value={next}
                        onChange={(e) => { setNext(e.target.value); if (error) setError(""); }}
                        autoComplete="new-password"
                        {...control("new", true)}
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
                    <FieldMessage id="reset-new-msg" error={v.errors.new} hint={t("Từ 6 đến 100 ký tự, giống quy tắc đổi mật khẩu trong tài khoản.")} hintClassName="auth-note" />
                  </div>
                  <div className="auth-field">
                    <label htmlFor="reset-confirm">{t("Nhập lại mật khẩu mới")}<RequiredMark /></label>
                    <input
                      id="reset-confirm"
                      className="auth-control"
                      type="password"
                      value={confirm}
                      onChange={(e) => { setConfirm(e.target.value); if (error) setError(""); }}
                      autoComplete="new-password"
                      {...control("confirm")}
                      required
                    />
                    <FieldMessage id="reset-confirm-msg" error={v.errors.confirm} />
                  </div>
                  {error ? (
                    <p ref={errorRef} id="reset-error" tabIndex={-1} className="auth-status is-error" role="alert">{t.text(error)}</p>
                  ) : v.summary ? (
                    <p className="auth-status is-error" role="alert">{v.summary}</p>
                  ) : busy ? (
                    <p className="auth-status is-info" role="status">{t("Đang đặt lại mật khẩu…")}</p>
                  ) : null}
                  <div className="auth-actions">
                    <button className="auth-button is-primary" type="submit" disabled={busy}>
                      {busy ? t("Đang đặt lại…") : t("Đặt lại mật khẩu")}
                    </button>
                  </div>
                </>
              )}
              <div className="auth-links">
                <span className="auth-secondary">{t("Nhớ mật khẩu rồi?")}</span>
                <CustomerAuthLink className="auth-link">{t("Đăng nhập")}</CustomerAuthLink>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
