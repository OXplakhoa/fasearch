"use client";
import { CustomerAuthLink } from "./customer-auth-link";
import { sourceT } from "@/i18n/translate";
import { useT } from "@/i18n/provider";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { verifyEmail, AuthApiError, isAuthAbort } from "@/lib/customer-auth-client";
import { announceAccountChange } from "@/lib/account-identity-cache";
import { AccessFrameIcon } from "./auth-icons";
import { AuthEditorial } from "./auth-editorial";
import "./auth.css";

type State = { kind: "idle" } | { kind: "busy" } | { kind: "done"; message: string } | { kind: "error"; message: string };

export function VerifyEmailPanel({ token }: { token: string }) {
  const t = useT();
  const [state, setState] = useState<State>({ kind: "idle" });
  const startedRef = useRef(false);
  const statusRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (startedRef.current || !token) return;
    startedRef.current = true;
    const controller = new AbortController();
    setState({ kind: "busy" });
    verifyEmail(token, controller.signal)
      .then((message) => {
        announceAccountChange();
        if (!controller.signal.aborted) setState({ kind: "done", message });
      })
      .catch((failure) => {
        if (controller.signal.aborted || isAuthAbort(failure)) return;
        setState({
          kind: "error",
          message: failure instanceof AuthApiError ? (failure.code === "INVALID_TOKEN" ? sourceT("Liên kết không hợp lệ hoặc đã hết hạn") : sourceT.error(failure)) : sourceT("Chưa xác nhận được email. Thử lại nhé."),
        });
      });
    return () => controller.abort();
  }, [token]);

  useEffect(() => {
    if (state.kind === "done" || state.kind === "error") statusRef.current?.focus();
  }, [state]);

  return (
    <div className="authPage">
      <div className="auth-content">
        <div className="auth-layout">
          <AuthEditorial />
          <div className="auth-form-wrap">
            <div className="auth-form" aria-busy={state.kind === "busy"}>
              <span className="auth-rule" aria-hidden="true" />
              <p className="auth-access"><AccessFrameIcon /><span>{t("Tài khoản FaSearch")}</span></p>
              <h1>{t("Xác nhận email")}</h1>
              {!token ? (
                <p className="auth-status is-error" role="alert" tabIndex={-1}>
                  {t("Liên kết xác nhận không hợp lệ hoặc đã bị cắt ngắn.")}</p>
              ) : state.kind === "busy" || state.kind === "idle" ? (
                <p className="auth-status is-info" role="status">{t("Đang xác nhận email…")}</p>
              ) : state.kind === "done" ? (
                <p ref={statusRef} tabIndex={-1} className="auth-status is-info" role="status">
                  {t.text(state.message)} {" "}{t("Email của bạn đã được xác nhận.")}{" "}
                  <Link className="auth-link" href="/tai-khoan">{t("Mở tài khoản của tôi →")}</Link>
                </p>
              ) : (
                <p ref={statusRef} tabIndex={-1} className="auth-status is-error" role="alert">
                  {t.text(state.message)} {t("Liên kết có thể đã hết hạn hoặc đã dùng rồi.")}</p>
              )}
              {state.kind === "error" ? (
                <p className="auth-note">
                  {t("Đã đăng nhập? Mở")}{" "}<Link className="auth-link" href="/tai-khoan">{t("tài khoản của tôi")}</Link> {t("để gửi lại email xác nhận.")}{" "}<CustomerAuthLink className="auth-link">{t("Đăng nhập")}</CustomerAuthLink> {t("rồi gửi lại từ trang tài khoản.")}</p>
              ) : null}
              <div className="auth-links">
                <span className="auth-secondary">{t("Về trang chủ?")}</span>
                <Link className="auth-link" href="/">FaSearch</Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
