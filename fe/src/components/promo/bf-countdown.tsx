"use client";

import { useState } from "react";
import { useT } from "@/i18n/provider";
import { useSaleCountdown } from "./use-sale-countdown";
import "./bf-night.css";

const two = (n: number) => String(n).padStart(2, "0");

/**
 * One monospace digit in a clipped cell. When the value changes the old glyph rolls up and out while the new one rolls
 * in from below (odometer, a few pixel steps in CSS). Nothing animates on mount, for the "--" placeholder, or when the
 * tab was hidden at the time of the change; the settled state is always the new digit, so with motion off the swap is instant.
 */
function Digit({ value }: { value: string }) {
  const [state, setState] = useState<{ cur: string; old: string | null }>({ cur: value, old: null });
  if (state.cur !== value) {
    const roll = /\d/.test(state.cur) && /\d/.test(value) && !(typeof document !== "undefined" && document.hidden);
    setState({ cur: value, old: roll ? state.cur : null });
  }
  if (state.old === null) return <span className="bfDig"><span className="bfDigRest">{state.cur}</span></span>;
  return (
    <span className="bfDig">
      <span key={state.cur} className="bfDigRoll"><i>{state.old}</i><i>{state.cur}</i></span>
    </span>
  );
}

/**
 * Live d/h/m/s countdown. Only this component re-renders each second, and only digits whose value changed roll
 * (so a minute rolling over rolls the minute digit(s) together with the seconds).
 */
export function BfCountdown({ target, clockOffsetMs, compact = false }: { target: string; clockOffsetMs: number; compact?: boolean }) {
  const t = useT();
  const left = useSaleCountdown(target, clockOffsetMs);
  const cells: Array<{ key: string; value: string }> = left
    ? [
        { key: "d", value: two(left.days) },
        { key: "h", value: two(left.hours) },
        { key: "m", value: two(left.minutes) },
        { key: "s", value: two(left.seconds) },
      ]
    : ["d", "h", "m", "s"].map((key) => ({ key, value: "--" }));
  const readable = left
    ? t("Còn {0} ngày {1} giờ {2} phút", [left.days, left.hours, left.minutes])
    : "";
  return (
    <div className={`bfCount${compact ? " bfCount--compact" : ""}`} role="timer" aria-label={readable || undefined}>
      {cells.map((cell, index) => (
        <div className="bfCountCell" key={cell.key} aria-hidden="true">
          <span className="bfCountNum">
            {Array.from(cell.value, (ch, i) => <Digit key={i} value={ch} />)}
          </span>
          <span className="bfCountLabel">{left ? t.text(["Ngày", "Giờ", "Phút", "Giây"][index]) : " "}</span>
        </div>
      ))}
    </div>
  );
}
