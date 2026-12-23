// Typed client adapter for the public re teammate BE catalog (pinned 283503f).
// UI receives only normalized fields; upstream envelopes/paging never leak into components.

import type { Language } from "@/i18n/config";
import { pickCategoryName } from "./category-name.ts";

export const CATALOG_PAGE_SIZE = 12;

export type CatalogCategory = { id: number; name: string; categoryNameEn: string | null };

export function localizedCategoryName(language: Language, name: string | null, nameEn: string | null): string | null {
  return pickCategoryName(language, name, nameEn);
}

export type CatalogProduct = {
  id: number;
  name: string;
  categoryId: number | null;
  categoryName: string | null;
  categoryNameEn: string | null;
  material: string | null;
  style: string | null;
  price: number;
  imageUrl: string | null;
  status: string | null;
  /** Nhãn hiệu là metadata/lexical từ DB; không phải suy luận từ ảnh. */
  brandName: string | null;
  brandSlug: string | null;
  /** Logo thật do BE trả (null khi hãng chưa có asset) — FE chỉ render, không bịa mark. */
  brandLogoUrl: string | null;
  /** First-party provenance snapshot; present only for rows imported from a verified feed. */
  sourceBrand: string | null;
  curationClass: string | null;
  /** Present only while a live sale campaign discounts the product; `price` stays the regular price. */
  sale?: ProductSale | null;
};

/** Sale facts from the BE; salePrice is what the cart charges while the campaign is live. */
export type ProductSale = {
  salePrice: number;
  percent: number;
  endsAt: string | null;
  quota: number | null;
  remaining: number | null;
  soldOut: boolean;
  campaignSlug: string | null;
};

export type CatalogVariant = {
  skuId: number;
  productId: number;
  color: string | null;
  size: string | null;
  additionalPrice: number;
  /** Cờ BE (additive, có thể vắng): true = placeholder, không bao giờ thành pill. */
  colorIsSentinel: boolean | null;
  sizeIsSentinel: boolean | null;
  /** Tồn khả dụng theo SKU từ BE (public detail). null = chưa rõ, không hiện số. */
  availableStock: number | null;
};

export type CatalogProductDetail = CatalogProduct & {
  description: string | null;
  variants: CatalogVariant[];
  /** Gallery sẵn sàng: BE sau này có thể trả mảng ảnh phụ. Hiện tại chỉ có imageUrl đơn. */
  images?: string[] | null;
  /** Catalog spec list (attribute labels already in the request language). */
  attributes?: ProductSpec[];
  /** True when a brand x category size chart exists for this product. */
  hasSizeChart?: boolean;
};

export type ProductSpec = { attributeCode: string; attributeLabel: string; valueCode: string; valueLabel: string };

export type CatalogPage = {
  items: CatalogProduct[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  isLast: boolean;
};

export type CatalogQuery = {
  keyword?: string;
  brand?: string;
  categoryId?: number | null;
  minPrice?: number | null;
  maxPrice?: number | null;
  page: number;
  size: number;
  sort: string;
  /** Attribute filters as `code:value` tokens; values of one attribute are OR-ed. */
  attrs?: string[];
};

export type CatalogSort =
  | "id,desc"
  | "price,asc"
  | "price,desc"
  | "productName,asc"
  | "productName,desc";

export class CatalogError extends Error {
  status: number;
  code?: string | number;
  constructor(message: string, status: number, code?: string | number) {
    super(message);
    this.name = "CatalogError";
    this.status = status;
    this.code = code;
  }
}

type Envelope<T> = { success?: boolean; code?: number; message?: string; result?: T };

export const ATTR_TOKEN = /^[a-z][a-z_]{0,48}:[a-z][a-z_]{0,78}$/;
const SORTS: CatalogSort[] = ["id,desc", "price,asc", "price,desc", "productName,asc", "productName,desc"];

const INVALID_DATA = "Có trục trặc nhỏ. Thử lại sau ít phút nhé.";

function requireInteger(value: unknown, minimum = 0): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < minimum) {
    throw new CatalogError(INVALID_DATA, 502);
  }
  return value;
}

function requireFinite(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new CatalogError(INVALID_DATA, 502);
  }
  return value;
}

export function normalizeSale(p: Record<string, unknown>, regularPrice: number): ProductSale | null {
  const salePrice = p.salePrice;
  if (typeof salePrice !== "number" || !Number.isFinite(salePrice) || salePrice <= 0 || salePrice >= regularPrice) return null;
  const count = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.trunc(v)) : null);
  return {
    salePrice,
    percent: typeof p.salePercent === "number" && p.salePercent > 0 ? Math.trunc(p.salePercent) : Math.round((1 - salePrice / regularPrice) * 100),
    endsAt: typeof p.saleEndsAt === "string" && !Number.isNaN(Date.parse(p.saleEndsAt)) ? p.saleEndsAt : null,
    quota: count(p.saleQuota),
    remaining: count(p.saleRemaining),
    soldOut: p.saleSoldOut === true,
    campaignSlug: typeof p.saleCampaignSlug === "string" && p.saleCampaignSlug ? p.saleCampaignSlug : null,
  };
}

export function normalizeCatalogProduct(raw: unknown): CatalogProduct {
  if (!raw || typeof raw !== "object") throw new CatalogError(INVALID_DATA, 502);
  const p = raw as Record<string, unknown>;
  const name = typeof p.productName === "string" ? p.productName.trim() : "";
  if (!name) throw new CatalogError(INVALID_DATA, 502);
  return {
    id: requireInteger(p.id, 1),
    name,
    categoryId: p.categoryId === null || p.categoryId === undefined ? null : requireInteger(p.categoryId, 1),
    categoryName: typeof p.categoryName === "string" ? p.categoryName : null,
    categoryNameEn: typeof p.categoryNameEn === "string" ? p.categoryNameEn.trim() || null : null,
    material: typeof p.material === "string" ? p.material : null,
    style: typeof p.style === "string" ? p.style : null,
    price: requireFinite(p.price),
    brandName: typeof p.brandName === "string" && p.brandName ? p.brandName : null,
    brandSlug: typeof p.brandSlug === "string" && p.brandSlug ? p.brandSlug : null,
    brandLogoUrl: (() => {
      const raw = typeof p.brandLogoUrl === "string" && p.brandLogoUrl ? p.brandLogoUrl : null;
      if (!raw) return null;
      // BE trả đường dẫn nội bộ; FE phục vụ qua BFF cùng origin.
      const m = raw.match(/^\/api\/v1\/brands\/([a-z0-9-]+)\/logo$/);
      return m ? `/api/catalog/brands/${m[1]}/logo` : raw;
    })(),
    sourceBrand: typeof p.sourceBrand === "string" && p.sourceBrand ? p.sourceBrand : null,
    curationClass: typeof p.curationClass === "string" && p.curationClass ? p.curationClass : null,
    imageUrl: (() => {
      const raw = typeof p.imageUrl === "string" && p.imageUrl ? p.imageUrl : null;
      if (!raw) return null;
      const m = raw.match(/^\/api\/v1\/products\/images\/(.+)$/);
      return m ? `/api/catalog/product-images/${m[1]}` : raw;
    })(),
    status: typeof p.status === "string" ? p.status : null,
    sale: normalizeSale(p, requireFinite(p.price)),
  };
}

function normalizeVariant(raw: unknown): CatalogVariant {
  if (!raw || typeof raw !== "object") throw new CatalogError(INVALID_DATA, 502);
  const v = raw as Record<string, unknown>;
  const flag = (key: string): boolean | null =>
    typeof v[key] === "boolean" ? (v[key] as boolean) : null;
  return {
    skuId: requireInteger(v.skuId, 1),
    productId: requireInteger(v.productId, 1),
    color: typeof v.color === "string" ? v.color : null,
    size: typeof v.size === "string" ? v.size : null,
    // BE cho phép additionalPrice null; null/absent = 0 surcharge. Any other
    // non-number value is malformed, never silently turned into 0.
    additionalPrice: v.additionalPrice === null || v.additionalPrice === undefined ? 0 : requireFinite(v.additionalPrice),
    colorIsSentinel: flag("colorIsSentinel"),
    sizeIsSentinel: flag("sizeIsSentinel"),
    availableStock: v.availableStock === null || v.availableStock === undefined ? null : requireInteger(v.availableStock as number, 0),
  };
}

function normalizePage(result: unknown, fallbackSize: number): CatalogPage {
  if (!result || typeof result !== "object") throw new CatalogError(INVALID_DATA, 502);
  const page = result as Record<string, unknown>;
  if (!Array.isArray(page.content) || typeof page.last !== "boolean") {
    throw new CatalogError(INVALID_DATA, 502);
  }
  return {
    items: page.content.map(normalizeCatalogProduct),
    page: requireInteger(page.pageNumber),
    size: page.pageSize === undefined ? fallbackSize : requireInteger(page.pageSize, 1),
    totalElements: requireInteger(page.totalElements),
    totalPages: requireInteger(page.totalPages),
    isLast: page.last,
  };
}

async function readEnvelope<T>(response: Response): Promise<T> {
  let payload: Envelope<T> | null = null;
  try {
    payload = (await response.json()) as Envelope<T>;
  } catch {
    throw new CatalogError("Có trục trặc nhỏ. Thử lại sau ít phút nhé.", response.status || 502);
  }
  if (!response.ok || !payload || payload.success !== true || payload.result === undefined) {
    throw new CatalogError(
      payload?.message || (response.status === 404 ? "Không tìm thấy sản phẩm." : "Chưa tải được sản phẩm. Thử lại nhé."),
      response.status || 502,
      payload?.code,
    );
  }
  return payload.result;
}

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { cache: "no-store", signal, headers: { accept: "application/json" } });
  return readEnvelope<T>(response);
}

export async function fetchCatalogCategories(signal?: AbortSignal): Promise<CatalogCategory[]> {
  const result = await getJson<unknown>("/api/catalog/categories", signal);
  if (!Array.isArray(result)) throw new CatalogError("Có trục trặc nhỏ. Thử lại sau ít phút nhé.", 502);
  return result.map((item) => {
    if (!item || typeof item !== "object") throw new CatalogError("Có trục trặc nhỏ. Thử lại sau ít phút nhé.", 502);
    const row = item as Record<string, unknown>;
    const name = typeof row.categoryName === "string" ? row.categoryName.trim() : "";
    if (!name) throw new CatalogError("Có trục trặc nhỏ. Thử lại sau ít phút nhé.", 502);
    const categoryNameEn = typeof row.categoryNameEn === "string" ? row.categoryNameEn.trim() || null : null;
    return { id: requireInteger(row.id, 1), name, categoryNameEn };
  });
}

export function buildCatalogQuery(query: CatalogQuery): string {
  const params = new URLSearchParams();
  if (query.keyword?.trim()) params.set("keyword", query.keyword.trim());
  if (query.brand?.trim()) params.set("brand", query.brand.trim());
  if (query.categoryId != null && Number.isFinite(query.categoryId)) params.set("categoryId", String(query.categoryId));
  if (query.minPrice != null && Number.isFinite(query.minPrice)) params.set("minPrice", String(query.minPrice));
  if (query.maxPrice != null && Number.isFinite(query.maxPrice)) params.set("maxPrice", String(query.maxPrice));
  for (const token of query.attrs ?? []) if (ATTR_TOKEN.test(token)) params.append("attr", token);
  params.set("page", String(Math.max(0, Math.trunc(query.page))));
  params.set("size", String(Math.min(24, Math.max(1, Math.trunc(query.size)))));
  const sort = SORTS.includes(query.sort as CatalogSort) ? query.sort : "id,desc";
  params.set("sort", sort);
  return params.toString();
}

export async function fetchCatalogProducts(query: CatalogQuery, signal?: AbortSignal): Promise<CatalogPage> {
  const result = await getJson<unknown>(`/api/catalog/products?${buildCatalogQuery(query)}`, signal);
  return normalizePage(result, query.size);
}

export async function fetchCatalogProduct(id: string, signal?: AbortSignal): Promise<CatalogProductDetail> {
  const result = await getJson<Record<string, unknown>>(
    `/api/catalog/products/${encodeURIComponent(id)}`,
    signal,
  );
  return normalizeCatalogProductDetail(result);
}

export function normalizeCatalogProductDetail(result: Record<string, unknown>): CatalogProductDetail {
  const base = normalizeCatalogProduct(result);
  if (result.variants !== null && result.variants !== undefined && !Array.isArray(result.variants)) {
    throw new CatalogError(INVALID_DATA, 502);
  }
  const variants = Array.isArray(result.variants) ? result.variants.map(normalizeVariant) : [];
  const rawImages = result.images;
  const images = Array.isArray(rawImages)
    ? rawImages
        .filter((u): u is string => typeof u === "string" && u.length > 0)
        .map((u) => {
          const m = u.match(/^\/api\/v1\/products\/images\/(.+)$/);
          return m ? `/api/catalog/product-images/${m[1]}` : u;
        })
    : null;
  return {
    ...base,
    description: typeof result.description === "string" ? result.description : null,
    variants,
    images,
    attributes: normalizeSpecs(result.attributes),
    hasSizeChart: result.hasSizeChart === true,
  };
}

function normalizeSpecs(raw: unknown): ProductSpec[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item): ProductSpec[] => {
    const r = item as Record<string, unknown> | null;
    if (!r || typeof r.attributeCode !== "string" || typeof r.valueCode !== "string") return [];
    const attributeLabel = typeof r.attributeLabel === "string" ? r.attributeLabel : r.attributeCode;
    const valueLabel = typeof r.valueLabel === "string" ? r.valueLabel : r.valueCode;
    return [{ attributeCode: r.attributeCode, attributeLabel, valueCode: r.valueCode, valueLabel }];
  });
}

export function formatVnd(value: number): string {
  return Number.isFinite(value) ? `${value.toLocaleString("vi-VN")}đ` : "—";
}


export type CatalogBrand = { id: number; name: string; slug: string; logoUrl: string | null; country: string | null };

/** `GET /api/v1/brands` — công khai trên catalog candidate; rỗng khi chưa import. */
export async function fetchCatalogBrands(signal?: AbortSignal): Promise<CatalogBrand[]> {
  const result = await getJson<unknown>("/api/catalog/brands", signal);
  return normalizeCatalogBrands(result);
}

export function normalizeCatalogBrands(result: unknown): CatalogBrand[] {
  const list = Array.isArray(result) ? result : [];
  return list.flatMap((raw) => {
    if (!raw || typeof raw !== "object") return [];
    const b = raw as Record<string, unknown>;
    if (!Number.isSafeInteger(b.id) || typeof b.name !== "string" || typeof b.slug !== "string") return [];
    return [{ id: b.id as number, name: b.name, slug: b.slug, logoUrl: typeof b.logoUrl === "string" ? b.logoUrl : null, country: typeof b.country === "string" ? b.country : null }];
  });
}
