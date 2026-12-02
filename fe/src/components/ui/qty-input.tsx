"use client";

import { useState } from "react";

/** Ô số lượng gõ được: chỉ giữ chữ số, kẹp 1..max khi blur/Enter, rỗng thì khôi phục. */
export function QtyInput({ value, max, label, disabled, className, onCommit }: {
  value: number;
  max: number;
  label: string;
  disabled?: boolean;
  className?: string;
  onCommit: (next: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const digits = draft.replace(/\D/g, "");
    setDraft(null);
    if (!digits) return;
    const next = Math.max(1, Math.min(Math.max(1, max), Number(digits)));
    if (next !== value) onCommit(next);
  };
  return (
    <input
      className={className}
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      autoComplete="off"
      aria-label={label}
      disabled={disabled}
      value={draft ?? String(value)}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setDraft(e.target.value.replace(/\D/g, "").slice(0, 4))}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); commit(); e.currentTarget.blur(); } }}
    />
  );
}
