"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { CatalogPhoto } from "./catalog-photo";
import "./action-toast.css";

export type ActionToast = {
  eyebrow?: string;
  title: string;
  detail?: string;
  thumb?: string | null;
  actionLabel: string;
  /** Either navigates (href) or runs a callback; the toast closes afterwards. */
  href?: string;
  onAction?: () => void;
  ms?: number;
};
type Entry = ActionToast & { id: number };

let entry: Entry | null = null;
let seq = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

export function showActionToast(spec: ActionToast): void {
  entry = { ...spec, id: ++seq };
  emit();
}
export function dismissActionToast(): void {
  if (!entry) return;
  entry = null;
  emit();
}

/** Mount once per page; `lift` raises it above a fixed bottom bar (mobile PDP). */
export function ActionToastHost({ lift = false }: { lift?: boolean }) {
  const current = useSyncExternalStore(subscribe, () => entry, () => null);
  // Keep the last entry mounted while it animates out.
  const [shown, setShown] = useState<Entry | null>(null);
  const [open, setOpen] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const left = useRef(0);
  const startedAt = useRef(0);

  const arm = () => {
    window.clearTimeout(timer.current);
    startedAt.current = Date.now();
    timer.current = window.setTimeout(dismissActionToast, left.current);
  };
  const hold = () => {
    window.clearTimeout(timer.current);
    left.current = Math.max(1500, left.current - (Date.now() - startedAt.current));
  };

  useEffect(() => {
    if (current) {
      void Promise.resolve().then(() => { setShown(current); setOpen(true); });
      left.current = current.ms ?? 5000;
      arm();
      return () => window.clearTimeout(timer.current);
    }
    void Promise.resolve().then(() => setOpen(false));
    const gone = window.setTimeout(() => setShown(null), 220);
    return () => window.clearTimeout(gone);
  }, [current]);

  if (!shown) return null;
  const run = () => { shown.onAction?.(); dismissActionToast(); };
  return (
    <div onPointerEnter={hold} onPointerLeave={arm} onFocus={hold} onBlur={arm} className={`actionToast${open ? " is-open" : ""}${lift ? " is-lifted" : ""}`} role="status" aria-live="polite">
      {shown.thumb ? (
        <CatalogPhoto className="actionToast-thumb" src={shown.thumb} alt="" sizes="44px" maxWidth={160} />
      ) : null}
      <div className="actionToast-text">
        {shown.eyebrow ? <p className="actionToast-eyebrow"><svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M3 8.5 6.5 12 13 4.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>{shown.eyebrow}</p> : null}
        <p className="actionToast-title">{shown.title}</p>
        {shown.detail ? <p className="actionToast-detail">{shown.detail}</p> : null}
      </div>
      {shown.href ? (
        <Link className="actionToast-action" href={shown.href} onClick={() => dismissActionToast()}>{shown.actionLabel}</Link>
      ) : (
        <button className="actionToast-action" type="button" onClick={run}>{shown.actionLabel}</button>
      )}
    </div>
  );
}
