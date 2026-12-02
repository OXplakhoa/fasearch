"use client";

import { useEffect, useState, type MouseEvent } from "react";
import { useT } from "@/i18n/provider";
import { readStoredTheme, resolveTheme, writeStoredTheme, type EffectiveTheme } from "@/lib/theme";

/**
 * Đổi theme trong một frame không có transition. Không có lớp này, mỗi phần tử
 * có `transition` (và khi giảm/tắt chuyển động: MỌI phần tử, vì rule toàn cục
 * ép `transition-duration: 0.01ms` lên `transition-property: all` mặc định) tạo
 * một transition màu riêng → hàng trăm ms long task cho một cú bấm.
 */
function swapTheme(root: HTMLElement, set: () => void) {
  // Chỉ cần khi transition bị ép toàn cục (giảm/tắt chuyển động); bình thường
  // thêm/bỏ lớp chỉ tốn thêm hai lần tính lại style cả trang.
  if (!motionReduced(root)) { set(); return; }
  root.classList.add("fa-theme-swap");
  set();
  void window.getComputedStyle(root).color;
  window.requestAnimationFrame(() => root.classList.remove("fa-theme-swap"));
}

/** Chỉ transition mới nhất được phép gỡ `fa-theme-vt` (bấm đôi nhanh). */
let vtToken = 0;

function motionReduced(root: HTMLElement): boolean {
  if (root.getAttribute("data-motion") === "off") return true;
  try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return true; }
}

export function CustomerThemeMenu() {
  const t = useT();
  const [theme, setTheme] = useState<EffectiveTheme>("light");
  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const sync = () => setTheme(root.getAttribute("data-theme") === "dark" ? "dark" : "light");
    const onSystem = () => {
      let choice: ReturnType<typeof readStoredTheme> = "system";
      try { choice = readStoredTheme(window.localStorage); } catch { /* storage unavailable */ }
      swapTheme(root, () => root.setAttribute("data-theme", resolveTheme(choice, media.matches)));
    };
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    sync();
    media.addEventListener("change", onSystem);
    return () => { observer.disconnect(); media.removeEventListener("change", onSystem); };
  }, []);
  function toggle(event: MouseEvent<HTMLButtonElement>) {
    const root = document.documentElement;
    const next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
    try { writeStoredTheme(next, window.localStorage); } catch { /* storage unavailable */ }
    const apply = () => swapTheme(root, () => {
      root.setAttribute("data-theme", next);
      root.setAttribute("data-theme-choice", next);
    });
    // Lộ theme mới theo vòng tròn nở ra từ chính nút bấm (View Transitions).
    // Không hỗ trợ / giảm chuyển động / tắt chuyển động → đổi tức thì.
    const doc = document as Document & { startViewTransition?: (update: () => void) => { ready: Promise<void>; finished: Promise<void> } };
    if (!doc.startViewTransition || motionReduced(root)) { apply(); return; }
    const rect = event.currentTarget.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    const mine = ++vtToken;
    root.classList.add("fa-theme-vt");
    let transition: { ready: Promise<void>; finished: Promise<void> };
    try {
      transition = doc.startViewTransition(apply);
    } catch {
      if (mine === vtToken) root.classList.remove("fa-theme-vt");
      apply();
      return;
    }
    transition.ready.then(() => {
      root.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration: 520, easing: "cubic-bezier(0.32, 0.72, 0, 1)", pseudoElement: "::view-transition-new(root)" },
      );
    }).catch(() => { /* skipped */ });
    transition.finished.finally(() => { if (mine === vtToken) root.classList.remove("fa-theme-vt"); }).catch(() => { /* skipped */ });
  }
  const label = theme === "dark" ? t("Chuyển sang giao diện sáng") : t("Chuyển sang giao diện tối");
  return <div className="chTheme"><button type="button" className="chThemeBtn" aria-label={label} title={label} aria-pressed={theme === "dark"} onClick={toggle}>
    <svg className="chThemeIcon" aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      {theme === "dark" ? <path d="M16.5 12.2A7 7 0 0 1 7.8 3.5a7 7 0 1 0 8.7 8.7Z" /> : <><circle cx="10" cy="10" r="3.4" /><path d="M10 2.2v1.6M10 16.2v1.6M2.2 10h1.6M16.2 10h1.6M4.5 4.5l1.1 1.1M14.4 14.4l1.1 1.1M15.5 4.5l-1.1 1.1M5.6 14.4l-1.1 1.1" /></>}
    </svg>
  </button></div>;
}
