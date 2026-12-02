"use client";

/**
 * Fly-to-cart (lane animperf): sau khi thêm vào giỏ / mua ngay thành công, một
 * bản sao ảnh sản phẩm bay theo đường cong tới icon giỏ ở header, rồi số đếm nảy
 * đúng lúc ảnh "đáp".
 *
 * - WAAPI, chỉ transform/opacity trên một node `position: fixed` (compositor).
 *   Không setState mỗi frame; node tự gỡ khi xong hoặc khi bị huỷ.
 * - Bỏ qua hoàn toàn khi giảm chuyển động, `html[data-motion="off"]`, tab ẩn,
 *   hoặc icon giỏ không nằm trong khung nhìn (header thu gọn trên mobile).
 * - Bấm liên tục: chuyến bay trước bị huỷ, chuyến mới bay từ đầu (không chồng).
 */

const FLIGHT_MS = 620;
let current: Animation[] = [];
let currentNode: HTMLElement | null = null;
let clearTimer = 0;

export function canFlyToCart(): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") return false;
  if (document.documentElement.getAttribute("data-motion") === "off") return false;
  if (document.visibilityState === "hidden") return false;
  try {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  } catch {
    return false;
  }
  return typeof Element.prototype.animate === "function";
}

function visibleCartTarget(): DOMRect | null {
  const nodes = Array.from(document.querySelectorAll<HTMLElement>(".chCart"));
  for (const node of nodes) {
    const rect = node.getBoundingClientRect();
    if (rect.width < 4 || rect.height < 4) continue;
    if (rect.bottom <= 0 || rect.top >= window.innerHeight || rect.right <= 0 || rect.left >= window.innerWidth) continue;
    const icon = node.querySelector("svg")?.getBoundingClientRect();
    return icon && icon.width > 0 ? icon : rect;
  }
  return null;
}

function cancelCurrent() {
  for (const animation of current) animation.cancel();
  current = [];
  currentNode?.remove();
  currentNode = null;
}

/**
 * Bay từ ảnh `source` tới icon giỏ. Trả về true nếu chuyến bay được phát.
 * Ảnh đã cuộn khuất (mobile: nút mua nằm dưới ảnh) → cất cánh từ `origin`
 * (nút vừa bấm), vẫn mang ảnh sản phẩm.
 * Gọi ngay khi biết thêm thành công, trước khi state giỏ cập nhật.
 */
export function flyToCart(source: Element | null | undefined, origin?: Element | null): boolean {
  if (!source || !canFlyToCart()) return false;
  const target = visibleCartTarget();
  if (!target) return false;
  const img = source instanceof HTMLImageElement ? source : source.querySelector("img");
  const src = img?.currentSrc || img?.src;
  if (!src) return false;
  const onScreen = (r: DOMRect) => r.width >= 8 && r.height >= 8 && r.bottom > 0 && r.top < window.innerHeight;
  const imageRect = source.getBoundingClientRect();
  const originRect = origin?.getBoundingClientRect();
  const fromImage = onScreen(imageRect);
  const from = fromImage ? imageRect : originRect && onScreen(originRect) ? originRect : null;
  if (!from) return false;

  cancelCurrent();
  // Ảnh bay là một thẻ vuông nhỏ (không phải cả khung ảnh lớn): lấy 120px quanh tâm ảnh
  // (72px khi cất cánh từ nút).
  const size = Math.min(fromImage ? 120 : 72, Math.max(from.width, from.height));
  const startX = from.left + from.width / 2 - size / 2;
  const startY = from.top + from.height / 2 - size / 2;
  const endX = target.left + target.width / 2 - size / 2;
  const endY = target.top + target.height / 2 - size / 2;
  const dx = endX - startX;
  const dy = endY - startY;
  const endScale = Math.max(0.12, Math.min(target.width, target.height) / size);
  // Đường cong: đỉnh cung cao hơn điểm đầu/cuối, tỉ lệ theo quãng bay.
  const lift = Math.min(160, Math.max(60, Math.hypot(dx, dy) * 0.28));

  const node = document.createElement("div");
  node.setAttribute("aria-hidden", "true");
  node.className = "fa-cart-flight";
  Object.assign(node.style, {
    position: "fixed",
    left: `${startX}px`,
    top: `${startY}px`,
    width: `${size}px`,
    height: `${size}px`,
    zIndex: "2147483000",
    pointerEvents: "none",
    borderRadius: "14px",
    overflow: "hidden",
    backgroundImage: `url("${src.replace(/"/g, "%22")}")`,
    backgroundSize: "cover",
    backgroundPosition: "center",
    boxShadow: "0 10px 28px rgb(18 17 73 / 0.28)",
    willChange: "transform, opacity",
    contain: "strict",
  } satisfies Partial<CSSStyleDeclaration>);
  document.body.appendChild(node);
  currentNode = node;

  // Hai chuyển động độc lập (X tuyến tính theo ease-in-out, Y vòng cung) gộp
  // thành keyframes của một transform: đi như một vật bị ném vào giỏ.
  const steps = 12;
  const frames: Keyframe[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const ex = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    const x = dx * ex;
    const y = dy * t * t - lift * 4 * t * (1 - t) * (dy < 0 ? 0.35 : 1);
    const s = 1 + (endScale - 1) * Math.pow(t, 1.6);
    const r = -6 * Math.sin(Math.PI * t);
    frames.push({ transform: `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${r.toFixed(2)}deg) scale(${s.toFixed(3)})`, offset: t });
  }
  const move = node.animate(frames, { duration: FLIGHT_MS, easing: "linear", fill: "forwards" });
  const fade = node.animate(
    [{ opacity: 0, offset: 0 }, { opacity: 1, offset: 0.08 }, { opacity: 1, offset: 0.82 }, { opacity: 0, offset: 1 }],
    { duration: FLIGHT_MS, easing: "linear", fill: "forwards" },
  );
  current = [move, fade];
  // Số đếm ở header nảy lúc ảnh đáp: CSS đọc --fa-land làm animation-delay.
  // Đặt trên chính nút giỏ (không phải <html>) để chỉ tính lại style cục bộ.
  const carts = Array.from(document.querySelectorAll<HTMLElement>(".chCart"));
  for (const cart of carts) {
    cart.style.setProperty("--fa-land", `${Math.round(FLIGHT_MS * 0.9)}ms`);
    cart.setAttribute("data-flight", "");
  }
  window.clearTimeout(clearTimer);
  clearTimer = window.setTimeout(() => {
    for (const cart of carts) {
      cart.style.removeProperty("--fa-land");
      cart.removeAttribute("data-flight");
    }
  }, FLIGHT_MS + 1200);
  move.finished.then(() => {
    if (currentNode === node) cancelCurrent();
  }).catch(() => { /* cancelled */ });
  return true;
}
