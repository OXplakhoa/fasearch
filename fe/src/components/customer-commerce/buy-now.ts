// "Mua ngay" = a one-shot, checkout-scoped override. It never rewrites the
// persisted cart selection: the checkout URL names the SKU (`?mua-ngay=<sku>`)
// and a short-lived, tab-scoped intent (sessionStorage) carries where the
// shopper came from. Abandoning Buy now therefore leaves the cart exactly as it was.

export const BUY_NOW_PARAM = "mua-ngay";
export const BUY_NOW_KEY = "fasearch-buy-now-v2";
/** Pre-fix marker (localStorage, rewrote the selection) — removed on sight. */
export const LEGACY_BUY_NOW_KEY = "fasearch-buy-now-v1";
export const BUY_NOW_TTL_MS = 10 * 60 * 1000;

export type BuyNowIntent = {
  skuId: number;
  productId: number;
  qty: number;
  at: number;
};

const isPositiveInt = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0;

export function buyNowCheckoutHref(skuId: number): string {
  return `/thanh-toan?${BUY_NOW_PARAM}=${skuId}`;
}

/** `?mua-ngay=` value → SKU id, or null for anything that is not a positive integer. */
export function parseBuyNowParam(raw: string | null | undefined): number | null {
  if (typeof raw !== "string" || !/^[1-9]\d{0,15}$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) ? id : null;
}

export function parseBuyNowIntent(raw: string | null, now = Date.now()): BuyNowIntent | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as Partial<BuyNowIntent> | null;
    if (!p || !isPositiveInt(p.skuId) || !isPositiveInt(p.productId) || !isPositiveInt(p.qty) || typeof p.at !== "number") return null;
    const age = now - p.at;
    if (!(age >= 0 && age <= BUY_NOW_TTL_MS)) return null;
    return { skuId: p.skuId, productId: p.productId, qty: p.qty, at: p.at };
  } catch {
    return null;
  }
}

function session(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

function dropLegacy() {
  try { window.localStorage.removeItem(LEGACY_BUY_NOW_KEY); } catch { /* storage disabled */ }
}

/** Fresh intent or null; a stale/malformed one is removed. */
export function readBuyNowIntent(now = Date.now()): BuyNowIntent | null {
  const store = session();
  if (!store) return null;
  dropLegacy();
  try {
    const raw = store.getItem(BUY_NOW_KEY);
    const intent = parseBuyNowIntent(raw, now);
    if (raw && !intent) store.removeItem(BUY_NOW_KEY);
    return intent;
  } catch {
    return null;
  }
}

export function writeBuyNowIntent(intent: Omit<BuyNowIntent, "at">, now = Date.now()): void {
  const store = session();
  if (!store) return;
  dropLegacy();
  try { store.setItem(BUY_NOW_KEY, JSON.stringify({ ...intent, at: now })); } catch { /* storage full/disabled */ }
}

export function clearBuyNowIntent(): void {
  const store = session();
  if (!store) return;
  dropLegacy();
  try { store.removeItem(BUY_NOW_KEY); } catch { /* storage disabled */ }
}

export type BuyNowScope =
  | { kind: "none" }
  | { kind: "line"; skuId: number }
  | { kind: "missing"; skuId: number; productId: number | null };

/**
 * Which cart lines the checkout may show. With `?mua-ngay=<sku>` it is that one
 * line or nothing — never a fallback to other cart lines (fail closed).
 */
export function resolveBuyNowScope(
  paramSkuId: number | null,
  selectableSkuIds: readonly number[],
  intent: BuyNowIntent | null,
): BuyNowScope {
  if (paramSkuId === null) return { kind: "none" };
  if (selectableSkuIds.includes(paramSkuId)) return { kind: "line", skuId: paramSkuId };
  const productId = intent && intent.skuId === paramSkuId ? intent.productId : null;
  return { kind: "missing", skuId: paramSkuId, productId };
}

/**
 * Buy now checks out the whole cart line. When that line already held units of
 * the SKU, the order quantity differs from what the shopper picked on the PDP;
 * the checkout must say so. Returns both numbers, or null when they agree.
 */
export function buyNowQtyMismatch(
  scope: BuyNowScope,
  intent: BuyNowIntent | null,
  lineQty: number | null | undefined,
): { picked: number; inOrder: number } | null {
  if (scope.kind !== "line" || !intent || intent.skuId !== scope.skuId) return null;
  if (!isPositiveInt(lineQty) || lineQty === intent.qty) return null;
  return { picked: intent.qty, inOrder: lineQty };
}

type LocalLine = { skuId?: number; qty: number };

/**
 * Local (guest/demo) Buy now: the line to write, or null when the cart already
 * holds all sellable stock (nothing is added; checkout uses the existing line).
 */
export function addLocalLineCapped<L extends LocalLine>(
  lines: readonly L[],
  skuId: number,
  qty: number,
  available: number | null,
  create: (qty: number) => L,
  maxLineQty = 999,
): L[] | null {
  const cap = available !== null ? Math.min(maxLineQty, Math.max(0, available)) : maxLineQty;
  const existing = lines.find((line) => line.skuId === skuId);
  const have = existing ? existing.qty || 0 : 0;
  const nextQty = Math.min(cap, have + Math.max(1, qty));
  if (nextQty <= have) return null;
  return existing
    ? lines.map((line) => line === existing ? { ...line, qty: nextQty } : line)
    : [...lines, create(nextQty)];
}

/**
 * Guest → demo sign-in when the demo cart already exists: carry just the Buy now
 * line over (if the demo cart lacks it) so the scoped checkout can find it.
 */
export function carryBuyNowLine<L extends LocalLine>(guest: readonly L[], demo: readonly L[], skuId: number): L[] | null {
  if (demo.some((line) => line.skuId === skuId)) return null;
  const line = guest.find((entry) => entry.skuId === skuId);
  return line ? [...demo, line] : null;
}
