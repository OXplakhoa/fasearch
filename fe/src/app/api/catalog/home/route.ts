import { catalogUpstream, jsonError, readJson, resolveCatalogImage } from "@/lib/catalog-upstream";
import { normalizeCollection, type Collection } from "@/lib/collections";
import {
  HOME_CATEGORY_COVERS,
  HOME_DEMO_IDS,
  HOME_HERO_LOOKS,
  HOME_HERO_LOOK_IDS,
  HOME_MATERIAL_SHOWCASES,
  HOME_MATERIAL_SHOWCASE_IDS,
  HOME_PHOTO_IDS,
  HOME_PICK_IDS,
  HOME_SKIP_CATEGORY_NAMES,
  isSellable,
  mixByCategory,
  pickInOrder,
  toFeedProduct,
  type HeroSlideId,
  type HomeFeed,
  type HomeFeedProduct,
  type MaterialShowcaseId,
} from "@/lib/home-feed";

export const dynamic = "force-dynamic";

/**
 * Public, read-only Home feed: one same-origin request instead of ~40 from the
 * browser. Only public catalog GETs (no cookies/auth). Short in-memory cache;
 * on upstream failure a recent copy is served, otherwise an honest 503.
 */
const FRESH_MS = 3 * 60_000;
const STALE_MS = 30 * 60_000;
let cached: { at: number; feed: HomeFeed } | null = null;
let inflight: Promise<HomeFeed> | null = null;

type Envelope = { success?: boolean; result?: unknown } | null;

async function upstreamResult(path: string, params?: URLSearchParams): Promise<unknown> {
  const response = await catalogUpstream(path, params);
  const payload = (await readJson(response)) as Envelope;
  if (!response.ok || !payload?.success) throw new Error(`upstream ${response.status}`);
  return payload.result;
}

/** Small concurrency pool so a cache miss never floods the BE. */
async function pool<T, R>(items: readonly T[], size: number, run: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      out[index] = await run(items[index]);
    }
  }));
  return out;
}

async function productById(id: number): Promise<HomeFeedProduct | null> {
  try {
    const result = (await upstreamResult(`/api/v1/products/${id}`)) as Record<string, unknown> | null;
    return isSellable(result) ? toFeedProduct(result, resolveCatalogImage) : null;
  } catch {
    return null;
  }
}

async function newestIn(categoryId: number): Promise<HomeFeedProduct[]> {
  try {
    const params = new URLSearchParams({ page: "0", size: "3", sort: "id,desc", status: "ACTIVE", categoryId: String(categoryId) });
    const result = (await upstreamResult("/api/v1/products", params)) as { content?: unknown[] } | null;
    return (result?.content ?? []).flatMap((row) => {
      const item = isSellable(row as Record<string, unknown>) ? toFeedProduct(row, resolveCatalogImage) : null;
      return item ? [item] : [];
    });
  } catch {
    return [];
  }
}

async function buildFeed(): Promise<HomeFeed> {
  const rawCategories = (await upstreamResult("/api/v1/categories/with-counts")) as Array<Record<string, unknown>> | null;
  const categories = (Array.isArray(rawCategories) ? rawCategories : []).flatMap((row) => {
    const id = row.id;
    const name = typeof row.categoryName === "string" ? row.categoryName.trim() : "";
    const count = typeof row.productCount === "number" ? row.productCount : null;
    if (typeof id !== "number" || !Number.isInteger(id) || id <= 0 || !name || !count || count <= 0) return [];
    if (HOME_SKIP_CATEGORY_NAMES.has(name)) return [];
    return [{ id, name, categoryNameEn: typeof row.categoryNameEn === "string" ? row.categoryNameEn.trim() || null : null, productCount: count }];
  });

  const curatedIds = [...new Set([
    ...categories.map((c) => HOME_CATEGORY_COVERS[c.id]).filter((id): id is number => typeof id === "number"),
    ...HOME_PICK_IDS,
    ...HOME_MATERIAL_SHOWCASE_IDS,
    ...HOME_HERO_LOOK_IDS,
    HOME_DEMO_IDS.main,
    ...HOME_DEMO_IDS.suggestions,
    ...HOME_PHOTO_IDS,
  ])];

  const totalParams = new URLSearchParams({ page: "0", size: "1", sort: "id,desc", status: "ACTIVE" });
  const [newest, curated, totalResult, rawCollections] = await Promise.all([
    pool(categories, 6, (c) => newestIn(c.id)),
    pool(curatedIds, 8, productById),
    upstreamResult("/api/v1/products", totalParams).catch(() => null) as Promise<{ totalElements?: unknown } | null>,
    upstreamResult("/api/v1/collections").catch(() => []) as Promise<unknown>,
  ]);

  const found = new Map<number, HomeFeedProduct>();
  curated.forEach((item) => { if (item) found.set(item.id, item); });

  const picks = pickInOrder(HOME_PICK_IDS, found);
  const demoMain = found.get(HOME_DEMO_IDS.main) ?? null;
  const showcases = Object.fromEntries(
    HOME_MATERIAL_SHOWCASES.map((s) => [s.id, pickInOrder(s.productIds, found)]),
  ) as Record<MaterialShowcaseId, HomeFeedProduct[]>;
  const heroLooks = Object.fromEntries(
    (Object.keys(HOME_HERO_LOOKS) as HeroSlideId[]).map((slideId) => [slideId, pickInOrder(HOME_HERO_LOOKS[slideId], found)]),
  ) as Record<HeroSlideId, HomeFeedProduct[]>;
  const collections: Collection[] = Array.isArray(rawCollections)
    ? rawCollections.flatMap((row) => {
      try {
        return [normalizeCollection(row)];
      } catch {
        return [];
      }
    })
    : [];
  const excludeIds = new Set<number>([
    ...picks.map((p) => p.id),
    ...HOME_MATERIAL_SHOWCASE_IDS,
  ]);
  const newArrivals = mixByCategory(newest, 12, excludeIds);

  return {
    categories: categories.map((c, index) => {
      const cover = found.get(HOME_CATEGORY_COVERS[c.id] ?? -1);
      // Fallback: the category's newest sellable product photo.
      const image = cover?.imageUrl ?? newest[index]?.find((p) => p.imageUrl)?.imageUrl ?? null;
      return { ...c, imageUrl: image };
    }),
    newArrivals,
    picks,
    demo: { main: demoMain, suggestions: pickInOrder(HOME_DEMO_IDS.suggestions, found) },
    photos: pickInOrder(HOME_PHOTO_IDS, found),
    showcases,
    heroLooks,
    collections,
    total: typeof totalResult?.totalElements === "number" ? totalResult.totalElements : null,
  };
}

export async function GET() {
  const now = Date.now();
  if (cached && now - cached.at < FRESH_MS) {
    return Response.json({ success: true, code: 200, message: "OK", result: cached.feed });
  }
  try {
    inflight ??= buildFeed().finally(() => { inflight = null; });
    const feed = await inflight;
    // Do not pin an empty feed (BE warming up): serve it, but retry next time.
    if (feed.categories.length > 0 || feed.newArrivals.length > 0) cached = { at: Date.now(), feed };
    return Response.json({ success: true, code: 200, message: "OK", result: feed });
  } catch {
    if (cached && now - cached.at < STALE_MS) {
      return Response.json({ success: true, code: 200, message: "OK", result: cached.feed });
    }
    return jsonError("Mạng đang chập chờn. Thử lại nhé.", 503);
  }
}
