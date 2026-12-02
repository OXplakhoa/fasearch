"use client";
import { useLayoutEffect, useRef } from "react";

import { animationProgress, frameValue, shouldAnimateNumber } from "./animated-number-math";

function motionAllowed(): boolean {
  if (typeof window === "undefined") return false;
  if (document.documentElement.getAttribute("data-motion") === "off") return false;
  return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Số tiền "chạy" từ giá trị cũ sang giá trị mới khi đổi (áp voucher, điểm,
 * hạng thành viên). Lần vẽ đầu và HTML server luôn là giá trị cuối; chỉ khi
 * giá trị đổi trên client mới chạy. Ghi thẳng vào text node do React tạo,
 * không setState mỗi khung hình. Tắt chuyển động → đổi ngay.
 */
export function AnimatedNumber({
  value,
  format,
  className,
}: {
  value: number;
  format: (value: number) => string;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const shownRef = useRef(value);
  const frameRef = useRef<number | null>(null);
  const formatRef = useRef(format);

  useLayoutEffect(() => {
    formatRef.current = format;
  });

  useLayoutEffect(() => {
    const node = ref.current?.firstChild;
    const from = shownRef.current;
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    if (!node || !shouldAnimateNumber(from, value) || !motionAllowed()) {
      shownRef.current = value;
      return;
    }
    let start: number | null = null;
    const paint = (current: number) => {
      shownRef.current = current;
      node.nodeValue = formatRef.current(current);
    };
    paint(from);
    const tick = (now: number) => {
      if (start === null) start = now;
      const progress = animationProgress(now, start);
      if (progress >= 1) {
        frameRef.current = null;
        paint(value);
        return;
      }
      paint(frameValue(from, value, progress));
      frameRef.current = requestAnimationFrame(tick);
    };
    frameRef.current = requestAnimationFrame(tick);
    return () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      // Đổi giá trị giữa chừng: lần chạy mới bắt đầu từ số đang hiển thị
      // (shownRef), nên không giật về số cũ.
      frameRef.current = null;
    };
  }, [value]);

  return (
    <span ref={ref} className={className} style={{ fontVariantNumeric: "tabular-nums" }}>
      {format(value)}
    </span>
  );
}
