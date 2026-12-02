"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

const NOT_EXPIRED = () => false;
const NO_BOUNDARY = () => 0;

export function useSaleBoundaries<T>(boundaries: readonly number[], getSnapshot: () => T, getServerSnapshot: () => T): T {
  const subscribe = useCallback((notify: () => void) => {
    if (boundaries.length === 0) return () => {};
    let timer = 0;
    const schedule = () => {
      window.clearTimeout(timer);
      const now = Date.now();
      const next = Math.min(...boundaries.filter((time) => time > now));
      if (Number.isFinite(next)) timer = window.setTimeout(resync, Math.min(Math.ceil(next - now), 2_147_483_647));
    };
    const resync = () => {
      // Re-arm first in case a timer fires just before the boundary.
      schedule();
      notify();
    };
    schedule();
    document.addEventListener("visibilitychange", resync);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", resync);
    };
  }, [boundaries]);
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export function useSaleExpiry(endsAt: string | null | undefined): boolean {
  const end = endsAt ? Date.parse(endsAt) : Number.NaN;
  const boundaries = useMemo(() => Number.isFinite(end) ? [end] : [], [end]);
  return useSaleBoundaries(boundaries, () => Date.now() >= end, NOT_EXPIRED);
}

export function useExpiredSales(boundaries: readonly number[]): number {
  return useSaleBoundaries(boundaries, () => {
    const now = Date.now();
    return Math.max(0, ...boundaries.filter((time) => time <= now));
  }, NO_BOUNDARY);
}
