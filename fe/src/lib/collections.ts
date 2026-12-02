// Public seasonal collections: normalized client adapter for the catalog BE (GET /api/v1/collections).
import type { Language } from "../i18n/config.ts";
import { CatalogError, normalizeCatalogProduct, type CatalogProduct } from "./customer-catalog.ts";

export type Collection = {
  id: number;
  slug: string;
  name: string;
  nameEn: string;
  season: string;
  description: string | null;
  descriptionEn: string | null;
  heroImageUrl: string | null;
  productCount: number;
  previewImages: string[];
};

const JAPANESE_COLLECTION_COPY = new Map<string, { name: string; description: string }>([
  ["thu-dong-2026", { name: "2026年 秋冬コレクション", description: "肌寒い日に活躍するジャケット、パーカー、ロングパンツ。" }],
  ["xuan-he-2026", { name: "2026年 春夏コレクション", description: "晴れた日にぴったりの軽やかなTシャツ、ショートパンツ、ワンピース。" }],
  ["tet-2027", { name: "2027年 テトコレクション", description: "新年の集いを彩るアオザイ、錦織のトップス、赤いワンピース。" }],
  ["le-hoi-2026", { name: "2026年 ホリデーギフト", description: "贈り物にも自分用にも選びたいバッグ、リュック、キャップ、小物。" }],
]);

export function collectionName(language: Language, c: Pick<Collection, "slug" | "name" | "nameEn">): string {
  if (language === "ja") return JAPANESE_COLLECTION_COPY.get(c.slug)?.name ?? c.name;
  return language === "en" ? c.nameEn || c.name : c.name;
}

export function collectionDescription(language: Language, c: Pick<Collection, "slug" | "description" | "descriptionEn">): string | null {
  if (language === "ja") return JAPANESE_COLLECTION_COPY.get(c.slug)?.description ?? c.description;
  return language === "en" ? c.descriptionEn || c.description : c.description;
}

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function isCollectionSlug(value: string): boolean {
  return value.length > 0 && value.length <= 100 && SLUG.test(value);
}

function productImage(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw) return null;
  const m = raw.match(/^\/api\/v1\/products\/images\/([A-Za-z0-9._-]+)$/);
  if (m) return `/api/catalog/product-images/${m[1]}`;
  return raw.startsWith("/api/catalog/product-images/") ? raw : null;
}

export function normalizeCollection(raw: unknown): Collection {
  if (!raw || typeof raw !== "object") throw new CatalogError("Dữ liệu bộ sưu tập không hợp lệ.", 502);
  const c = raw as Record<string, unknown>;
  const slug = typeof c.slug === "string" ? c.slug : "";
  const name = typeof c.name === "string" ? c.name.trim() : "";
  if (!Number.isSafeInteger(c.id) || !isCollectionSlug(slug) || !name) {
    throw new CatalogError("Dữ liệu bộ sưu tập không hợp lệ.", 502);
  }
  const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  return {
    id: c.id as number,
    slug,
    name,
    nameEn: text(c.nameEn) ?? name,
    season: typeof c.season === "string" ? c.season : "",
    description: text(c.description),
    descriptionEn: text(c.descriptionEn),
    heroImageUrl: productImage(c.heroImageUrl),
    productCount: typeof c.productCount === "number" && c.productCount >= 0 ? Math.trunc(c.productCount) : 0,
    previewImages: Array.isArray(c.previewImages)
      ? c.previewImages.map(productImage).filter((u): u is string => !!u)
      : [],
  };
}

type Envelope<T> = { success?: boolean; message?: string; result?: T };

async function getEnvelope<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { cache: "no-store", signal, headers: { accept: "application/json" } });
  let payload: Envelope<T> | null = null;
  try {
    payload = (await response.json()) as Envelope<T>;
  } catch {
    throw new CatalogError("Có trục trặc nhỏ. Thử lại sau ít phút nhé.", response.status || 502);
  }
  if (!response.ok || !payload?.success || payload.result === undefined) {
    throw new CatalogError(payload?.message || "Không tải được bộ sưu tập.", response.status || 502);
  }
  return payload.result;
}

export async function fetchCollections(signal?: AbortSignal): Promise<Collection[]> {
  const result = await getEnvelope<unknown>("/api/catalog/collections", signal);
  if (!Array.isArray(result)) throw new CatalogError("Dữ liệu bộ sưu tập không hợp lệ.", 502);
  return result.map(normalizeCollection);
}

export type CollectionDetail = { collection: Collection; products: CatalogProduct[] };

export async function fetchCollection(slug: string, signal?: AbortSignal): Promise<CollectionDetail> {
  const result = await getEnvelope<{ collection?: unknown; products?: unknown }>(
    `/api/catalog/collections/${encodeURIComponent(slug)}`,
    signal,
  );
  if (!Array.isArray(result.products)) throw new CatalogError("Dữ liệu bộ sưu tập không hợp lệ.", 502);
  return { collection: normalizeCollection(result.collection), products: result.products.map(normalizeCatalogProduct) };
}
