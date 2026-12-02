/**
 * Pure data helpers + cached loader for the storefront Brands mega menu.
 * Reads `/api/catalog/brands` and resolves per-brand active product counts
 * when the backend omits `productCount`.
 */

export type MenuBrand = {
  id: number;
  slug: string;
  name: string;
  label: string;
  logoUrl: string | null;
  localLogoUrl: string | null;
  productCount: number | null;
  country: string | null;
};

export const EXCLUDED_BRAND_SLUGS: ReadonlySet<string> = new Set(["mlb"]);

export const LOCAL_BRAND_LOGOS: Readonly<Record<string, string>> = {
  adidas: "/brands/adidas.svg",
  asics: "/brands/asics.svg",
  "new-balance": "/brands/new-balance.svg",
  nike: "/brands/nike.svg",
  puma: "/brands/puma.svg",
  uniqlo: "/brands/uniqlo.svg",
  vans: "/brands/vans.svg",
};

const CACHE_KEY = "fa-brand-menu-v1";
const CACHE_TTL_MS = 10 * 60_000;
const COUNT_POOL_SIZE = 8;

let memoryCache: { at: number; items: MenuBrand[] } | null = null;
let inflight: Promise<MenuBrand[]> | null = null;

/** Canonical display label for a brand (disambiguates MLB Korea). */
export function brandDisplayName(slug: string, name: string): string {
  const clean = name.trim();
  if (slug === "mlb-korea" && !/korea/i.test(clean)) return "MLB Korea";
  return clean;
}

/** 1–2 uppercase character monogram fallback when a brand has no usable logo. */
export function brandMonogram(name: string): string {
  const words = name
    .trim()
    .split(/[\s\-_./]+/)
    .filter(Boolean);
  if (words.length === 0) return "FS";
  if (words.length === 1) {
    return words[0].slice(0, 2).toUpperCase();
  }
  return `${words[0][0] ?? ""}${words[1][0] ?? ""}`.toUpperCase();
}

function resolveBrandLogo(slug: string, rawLogo: unknown): string | null {
  if (typeof rawLogo !== "string" || !rawLogo.trim()) return null;
  const trimmed = rawLogo.trim();
  const match = trimmed.match(/^\/api\/v1\/brands\/([a-z0-9-]+)\/logo$/);
  if (match) return `/api/catalog/brands/${match[1]}/logo`;
  if (trimmed.startsWith("/api/catalog/brands/")) return trimmed;
  return `/api/catalog/brands/${slug}/logo`;
}

/** Normalize raw `/api/catalog/brands` result rows into `MenuBrand[]`. */
export function normalizeBrandsPayload(raw: unknown): MenuBrand[] {
  if (!Array.isArray(raw)) return [];
  const out: MenuBrand[] = [];
  for (const row of raw) {
    if (!row || typeof row !== "object") continue;
    const b = row as Record<string, unknown>;
    const id = b.id;
    const slug = typeof b.slug === "string" ? b.slug.trim() : "";
    const name = typeof b.name === "string" ? b.name.trim() : "";
    if (typeof id !== "number" || !Number.isInteger(id) || id <= 0 || !slug || !name) continue;
    if (EXCLUDED_BRAND_SLUGS.has(slug)) continue;
    const countRaw = b.productCount;
    const productCount =
      typeof countRaw === "number" && Number.isInteger(countRaw) && countRaw >= 0 ? countRaw : null;
    out.push({
      id,
      slug,
      name,
      label: brandDisplayName(slug, name),
      logoUrl: resolveBrandLogo(slug, b.logoUrl),
      localLogoUrl: LOCAL_BRAND_LOGOS[slug] ?? null,
      productCount,
      country: typeof b.country === "string" && b.country.trim() ? b.country.trim() : null,
    });
  }
  return out;
}

/**
 * Select the top `limit` brands for the mega menu.
 * When product counts exist, filters to active brands (`productCount > 0`),
 * sorts by `productCount` descending (tie-break: label ascending), and returns
 * `activeCount` for the footer summary.
 */
export function selectTopMenuBrands(
  brands: readonly MenuBrand[],
  limit = 16,
): { items: MenuBrand[]; activeCount: number; hasCounts: boolean } {
  const hasCounts = brands.some((b) => b.productCount !== null);
  if (hasCounts) {
    const active = brands
      .filter((b) => (b.productCount ?? 0) > 0)
      .slice()
      .sort((a, b) => {
        const diff = (b.productCount ?? 0) - (a.productCount ?? 0);
        return diff !== 0 ? diff : a.label.localeCompare(b.label);
      });
    return {
      items: active.slice(0, limit),
      activeCount: active.length,
      hasCounts: true,
    };
  }
  const sorted = brands.slice().sort((a, b) => {
    const aHasLogo = Number(Boolean(a.logoUrl || a.localLogoUrl));
    const bHasLogo = Number(Boolean(b.logoUrl || b.localLogoUrl));
    if (bHasLogo !== aHasLogo) return bHasLogo - aHasLogo;
    return a.label.localeCompare(b.label);
  });
  return {
    items: sorted.slice(0, limit),
    activeCount: sorted.length,
    hasCounts: false,
  };
}

function readSessionCache(): MenuBrand[] | null {
  try {
    if (typeof window === "undefined") return null;
    const raw = window.sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { at?: unknown; items?: unknown } | null;
    if (!parsed || typeof parsed.at !== "number" || Date.now() - parsed.at > CACHE_TTL_MS) return null;
    const items = normalizeBrandsPayload(parsed.items);
    return items.length > 0 ? items : null;
  } catch {
    return null;
  }
}

function writeSessionCache(items: MenuBrand[]) {
  try {
    if (typeof window === "undefined") return;
    window.sessionStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), items }));
  } catch {
    // Storage unavailable in private browsing or restricted frames.
  }
}

/** Synchronously return fresh cached brands if available, avoiding skeleton flash. */
export function peekCachedBrands(): MenuBrand[] | null {
  if (memoryCache && Date.now() - memoryCache.at < CACHE_TTL_MS) {
    return memoryCache.items;
  }
  const stored = readSessionCache();
  if (stored) {
    memoryCache = { at: Date.now(), items: stored };
    return stored;
  }
  return null;
}

async function mapPool<T, R>(items: readonly T[], concurrency: number, run: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, async () => {
      while (next < items.length) {
        const index = next++;
        out[index] = await run(items[index]);
      }
    }),
  );
  return out;
}

async function fetchBrandCount(slug: string): Promise<number | null> {
  try {
    const res = await fetch(`/api/catalog/products?size=1&brand=${encodeURIComponent(slug)}`, {
      cache: "no-store",
      headers: { accept: "application/json" },
    });
    if (!res.ok) return null;
    const payload = (await res.json().catch(() => null)) as {
      success?: boolean;
      result?: { totalElements?: unknown };
    } | null;
    const total = payload?.result?.totalElements;
    return typeof total === "number" && Number.isInteger(total) && total >= 0 ? total : null;
  } catch {
    return null;
  }
}

async function fetchAndEnrichBrands(): Promise<MenuBrand[]> {
  const response = await fetch("/api/catalog/brands", {
    cache: "no-store",
    headers: { accept: "application/json" },
  });
  const payload = (await response.json().catch(() => null)) as {
    success?: boolean;
    result?: unknown;
  } | null;
  if (!response.ok || payload?.success !== true || !Array.isArray(payload.result)) {
    throw new Error("Could not load brands");
  }
  const brands = normalizeBrandsPayload(payload.result);
  const alreadyHasCounts = brands.some((b) => b.productCount !== null);
  const enriched = alreadyHasCounts
    ? brands
    : await mapPool(brands, COUNT_POOL_SIZE, async (brand) => ({
        ...brand,
        productCount: await fetchBrandCount(brand.slug),
      }));

  if (enriched.length > 0) {
    memoryCache = { at: Date.now(), items: enriched };
    writeSessionCache(enriched);
  }
  return enriched;
}

/** Load brands with product counts, deduplicating concurrent callers. */
export async function loadBrandsWithCounts(signal?: AbortSignal): Promise<MenuBrand[]> {
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  const cached = peekCachedBrands();
  if (cached) return cached;

  inflight ??= fetchAndEnrichBrands().finally(() => {
    inflight = null;
  });

  if (!signal) return inflight;
  return new Promise<MenuBrand[]>((resolve, reject) => {
    const onAbort = () => reject(new DOMException("Aborted", "AbortError"));
    signal.addEventListener("abort", onAbort, { once: true });
    inflight!.then(
      (data) => {
        signal.removeEventListener("abort", onAbort);
        resolve(data);
      },
      (err) => {
        signal.removeEventListener("abort", onAbort);
        reject(err);
      },
    );
  });
}
