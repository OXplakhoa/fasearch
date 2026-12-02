// Danh sách → chi tiết → Back: nhớ vị trí cuộn + thẻ vừa xem (sessionStorage theo URL) để trả lại đúng chỗ.
const PREFIX = "fa-listing-scroll:";
const MAX_AGE_MS = 30 * 60 * 1000;

type Saved = { y: number; id: number; at: number };

const keyFor = () => PREFIX + window.location.pathname + window.location.search;

let historyReturn: { key: string; at: number } | undefined;
if (typeof window !== "undefined") {
  window.addEventListener("popstate", () => { historyReturn = { key: keyFor(), at: Date.now() }; });
}

export function rememberListing(id: number): void {
  try {
    historyReturn = undefined;
    const saved: Saved = { y: Math.round(window.scrollY), id, at: Date.now() };
    window.sessionStorage.setItem(keyFor(), JSON.stringify(saved));
  } catch { /* storage blocked */ }
}

/** Trả về vị trí đã nhớ chỉ khi người dùng vừa quay lại bằng Back/Forward. */
export function takeListingRestore(): Saved | null {
  try {
    const raw = window.sessionStorage.getItem(keyFor());
    if (!raw) return null;
    window.sessionStorage.removeItem(keyFor());
    const saved = JSON.parse(raw) as Saved;
    if (!Number.isFinite(saved.y) || !Number.isFinite(saved.id) || !Number.isFinite(saved.at) || Date.now() - saved.at > MAX_AGE_MS) return null;
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    const back = (historyReturn?.key === keyFor() && Date.now() - historyReturn.at < 5000) || (nav?.type === "back_forward" && performance.now() < 15000);
    return back ? saved : null;
  } catch {
    return null;
  }
}

const RESTORE_TIMEOUT_MS = 8000;
const SCROLL_KEYS = new Set(["ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End", " "]);

/** Observe the matching grid until its reserved layout has settled. */
export function applyListingRestore(saved: Saved, scope: HTMLElement): () => void {
  const url = keyFor();
  let frame = 0;
  let deadline = 0;
  let highlightTimer = 0;
  let highlighted: HTMLElement | null = null;
  let listening = true;
  let previousLayout = "";

  const target = () => scope.querySelector<HTMLElement>(`[data-product-id="${saved.id}"]`);
  const ready = () => scope.dataset.restoreReady === "true";

  function finish() {
    cancelAnimationFrame(frame);
    window.clearTimeout(deadline);
    observer.disconnect();
    sizes.disconnect();
    window.removeEventListener("wheel", wheel);
    window.removeEventListener("touchmove", stop);
    window.removeEventListener("pointerdown", scrollbar);
    window.removeEventListener("keydown", keydown);
    window.removeEventListener("popstate", stop);
    window.removeEventListener("pagehide", stop);
    document.removeEventListener("click", navigate, true);
    listening = false;
  }

  function stop() {
    finish();
    window.clearTimeout(highlightTimer);
    highlighted?.removeAttribute("data-just-viewed");
  }

  function wheel(event: WheelEvent) {
    if (event.deltaY && !event.ctrlKey) stop();
  }

  function scrollbar(event: PointerEvent) {
    if (event.clientX >= document.documentElement.clientWidth) stop();
  }

  function keydown(event: KeyboardEvent) {
    if (event.defaultPrevented || !SCROLL_KEYS.has(event.key)) return;
    if (event.target instanceof Element) {
      if (event.target.closest("input, textarea, select, [contenteditable]")) return;
      if (event.key === " " && event.target.closest("button, summary")) return;
    }
    stop();
  }

  function navigate(event: MouseEvent) {
    const link = event.target instanceof Element && event.target.closest("a[href]");
    if (link instanceof HTMLAnchorElement && !link.target && event.button === 0 &&
        !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) stop();
  }

  function restore() {
    finish();
    if (!scope.isConnected || keyFor() !== url || !ready()) return;
    if (Math.abs(window.scrollY - saved.y) > 4) window.scrollTo({ top: saved.y, behavior: "instant" });
    const card = target();
    if (!card) return;
    const box = card.getBoundingClientRect();
    if (box.bottom < 0 || box.top >= window.innerHeight) card.scrollIntoView({ block: "center", behavior: "instant" });
    highlighted = card;
    card.setAttribute("data-just-viewed", "true");
    highlightTimer = window.setTimeout(() => card.removeAttribute("data-just-viewed"), 1800);
  }

  function check() {
    frame = 0;
    if (keyFor() !== url || !scope.isConnected) return stop();
    if (!ready() || document.fonts.status === "loading") {
      previousLayout = "";
      return;
    }
    const card = target();
    const top = (card ?? scope).getBoundingClientRect().top + window.scrollY;
    const layout = `${Math.round(top)}:${scope.offsetHeight}:${document.documentElement.scrollHeight}`;
    if (layout === previousLayout) return restore();
    previousLayout = layout;
    schedule();
  }

  function schedule() {
    if (listening && !frame) frame = requestAnimationFrame(check);
  }

  const observer = new MutationObserver(schedule);
  observer.observe(scope, { attributes: true, attributeFilter: ["data-restore-ready"] });
  const sizes = new ResizeObserver(schedule);
  sizes.observe(scope);
  sizes.observe(document.body);
  void document.fonts.ready.then(schedule);
  window.addEventListener("wheel", wheel, { passive: true });
  window.addEventListener("touchmove", stop, { passive: true });
  window.addEventListener("pointerdown", scrollbar, { passive: true });
  window.addEventListener("keydown", keydown);
  window.addEventListener("popstate", stop);
  window.addEventListener("pagehide", stop);
  document.addEventListener("click", navigate, true);
  deadline = window.setTimeout(restore, RESTORE_TIMEOUT_MS);
  schedule();
  return stop;
}
