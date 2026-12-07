"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/i18n/provider";
import { sourceT } from "@/i18n/translate";
import { AccessFrameIcon } from "@/components/customer-auth/auth-icons";
import { AuthEditorial } from "@/components/customer-auth/auth-editorial";
import "@/components/customer-auth/auth.css";
import type { BackInStockAlertItem } from "@/lib/back-in-stock";
import {
  BackInStockError,
  confirmBackInStock,
  unsubscribeBackInStock,
} from "@/lib/back-in-stock-client";

type Mode = "confirm" | "unsubscribe";

type State =
  | { kind: "idle" }
  | { kind: "busy" }
  | { kind: "done"; alert: BackInStockAlertItem }
  | { kind: "error"; message: string };

export function BackInStockTokenPanel({ mode, token }: { mode: Mode; token: string }) {
  const t = useT();
  const [state, setState] = useState<State>({ kind: "idle" });
  const startedRef = useRef(false);
  const statusRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (startedRef.current || !token) return;
    startedRef.current = true;
    const controller = new AbortController();
    setState({ kind: "busy" });
    const run = mode === "confirm" ? confirmBackInStock : unsubscribeBackInStock;
    run(token, controller.signal)
      .then((alert) => {
        if (!controller.signal.aborted) setState({ kind: "done", alert });
      })
      .catch((failure) => {
        if (controller.signal.aborted) return;
        const msg = failure instanceof BackInStockError
          ? sourceT.error(failure)
          : sourceT("Liên kết không hợp lệ hoặc đã hết hạn.");
        setState({ kind: "error", message: msg });
      });
    return () => controller.abort();
  }, [mode, token]);

  useEffect(() => {
    if (state.kind === "done" || state.kind === "error") {
      statusRef.current?.focus();
    }
  }, [state]);

  const title = mode === "confirm"
    ? t("Xác nhận thông báo có hàng")
    : t("Hủy thông báo có hàng");

  const variantLabel = state.kind === "done"
    ? [state.alert.color, state.alert.size].filter(Boolean).join(" · ")
    : "";

  return (
    <div className="authPage">
      <div className="auth-content">
        <div className="auth-layout">
          <AuthEditorial />
          <div className="auth-form-wrap">
            <div className="auth-form" aria-busy={state.kind === "busy"}>
              <span className="auth-rule" aria-hidden="true" />
              <p className="auth-access"><AccessFrameIcon /><span>{t("Thông báo FaSearch")}</span></p>
              <h1>{title}</h1>
              {!token ? (
                <p className="auth-status is-error" role="alert" tabIndex={-1}>
                  {t("Liên kết xác nhận không hợp lệ hoặc đã bị cắt ngắn.")}
                </p>
              ) : state.kind === "busy" || state.kind === "idle" ? (
                <p className="auth-status is-info" role="status">
                  {mode === "confirm" ? t("Đang kích hoạt thông báo…") : t("Đang hủy thông báo…")}
                </p>
              ) : state.kind === "done" ? (
                <div className="auth-status is-info" role="status" ref={statusRef} tabIndex={-1}>
                  <p style={{ margin: 0 }}>
                    {mode === "confirm"
                      ? t("Đã kích hoạt thông báo khi có hàng.")
                      : t("Đã hủy thông báo khi có hàng.")}
                  </p>
                  {state.alert.productName ? (
                    <p style={{ margin: "6px 0 0" }}>
                      <strong>{state.alert.productName}</strong>
                      {variantLabel ? ` (${variantLabel})` : ""}
                    </p>
                  ) : null}
                  {state.alert.productId ? (
                    <p style={{ margin: "8px 0 0" }}>
                      <Link
                        className="auth-link"
                        href={`/san-pham/${state.alert.productId}?sku=${state.alert.skuId}`}
                      >
                        {t("Xem sản phẩm →")}
                      </Link>
                    </p>
                  ) : null}
                </div>
              ) : (
                <p ref={statusRef} tabIndex={-1} className="auth-status is-error" role="alert">
                  {t.text(state.message)}
                </p>
              )}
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
