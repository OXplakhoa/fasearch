"use client";

import { useEffect, useRef, useState } from "react";
import { useT } from "@/i18n/provider";
import { DEMO_READ_ONLY_MESSAGE, DEMO_TOAST_EVENT, installDemoFetchInterceptor } from "@/lib/demo-guard";

export function DemoToast() {
  const t = useT();
  const [message, setMessage] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    const cleanup = installDemoFetchInterceptor();
    const onDemo = (event: Event) => {
      const detail = (event as CustomEvent<{ message?: string }>).detail;
      setMessage(detail?.message || DEMO_READ_ONLY_MESSAGE);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        setMessage(null);
      }, 4500);
    };
    window.addEventListener(DEMO_TOAST_EVENT, onDemo);
    return () => {
      window.removeEventListener(DEMO_TOAST_EVENT, onDemo);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      cleanup();
    };
  }, []);

  if (!message) return null;

  return (
    <div className="chDemoToast" role="alert" aria-live="assertive">
      <span>{message === DEMO_READ_ONLY_MESSAGE ? t(DEMO_READ_ONLY_MESSAGE) : message}</span>
      <button
        type="button"
        className="chDemoToastClose"
        aria-label={t("Đóng thông báo")}
        onClick={() => setMessage(null)}
      >
        ×
      </button>
    </div>
  );
}
