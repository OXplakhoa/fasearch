"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { countdownParts, type Countdown } from "@/lib/sale-campaign";

/**
 * Subscribes to the remaining time until `target` and re-renders ONLY when `select(remainingMs)` changes (primitive
 * result). The timer is drift-free: every tick is scheduled for the next second boundary of the target on the
 * server-corrected clock (setTimeout re-armed from Date.now(), never a free-running setInterval), and it re-syncs
 * immediately when a hidden tab becomes visible. `idle` is returned on the server, before mount and without a target.
 */
export function useSaleRemaining<T extends string | number | boolean | null>(
  target: string | null,
  clockOffsetMs: number,
  select: (remainingMs: number) => T,
  idle: T,
): T {
  const end = target ? Date.parse(target) : Number.NaN;
  const subscribe = useCallback(
    (notify: () => void) => {
      if (Number.isNaN(end)) return () => {};
      let timer = 0;
      const arm = () => {
        const remaining = end - (Date.now() + clockOffsetMs);
        if (remaining <= 0) return;
        // Wake just after the next whole-second boundary of the remaining time.
        timer = window.setTimeout(() => { notify(); arm(); }, (remaining % 1000) + 8);
      };
      const resync = () => {
        if (document.hidden) return;
        window.clearTimeout(timer);
        notify();
        arm();
      };
      arm();
      document.addEventListener("visibilitychange", resync);
      return () => { window.clearTimeout(timer); document.removeEventListener("visibilitychange", resync); };
    },
    [end, clockOffsetMs],
  );
  const getSnapshot = () => (Number.isNaN(end) ? idle : select(end - (Date.now() + clockOffsetMs)));
  return useSyncExternalStore(subscribe, getSnapshot, () => idle);
}

/**
 * Seconds-accurate countdown to an ISO instant. `clockOffsetMs` is the server clock minus the device clock, so a
 * skewed device still agrees with the server. Returns null until mounted to keep server and client markup equal.
 */
export function useSaleCountdown(target: string | null, clockOffsetMs = 0): Countdown | null {
  const total = useSaleRemaining<number | null>(target, clockOffsetMs, (ms) => Math.max(0, Math.floor(ms / 1000)), null);
  return useMemo(() => (total === null ? null : countdownParts(total * 1000)), [total]);
}
