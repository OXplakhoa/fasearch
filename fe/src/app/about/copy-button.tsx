"use client";

import { useEffect, useRef, useState } from "react";
import { useT } from "@/i18n/provider";
import type { TranslationKey } from "@/i18n/translate";

/** Small copy control for demo credentials. Both labels share one grid cell so the width never changes. */
export function CopyButton({ value, label, account }: { value: string; label: TranslationKey; account?: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const mounted = useRef(false);
  const attempt = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; clearTimeout(timer.current); };
  }, []);

  const copy = async () => {
    const id = ++attempt.current;
    clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      if (mounted.current && id === attempt.current) { setCopied(false); setFailed(true); }
      return;
    }
    if (!mounted.current || id !== attempt.current) return;
    setFailed(false);
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1600);
  };

  return (
    <>
      <button type="button" className="abCopy" data-copied={copied ? "true" : "false"} aria-label={`${t(label)}${account ? ` (${account})` : ""}`} onClick={copy}>
        <span className="abCopyIdle" aria-hidden="true">{t("Chép")}</span>
        <span className="abCopyDone" aria-hidden="true">
          <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" focusable="false">
            <path d="m2.5 6.2 2.3 2.3 4.7-5" />
          </svg>
          {t("Đã chép")}
        </span>
      </button>
      <span role="status" className={failed ? undefined : "abSr"}>{failed ? t("Không thể chép. Hãy chọn và sao chép thủ công.") : copied ? t("Đã chép") : ""}</span>
    </>
  );
}
