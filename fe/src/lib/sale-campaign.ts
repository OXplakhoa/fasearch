// Public sale campaigns (Black Friday): normalized adapter for GET /api/v1/sale-campaigns via the catalog BFF.
import type { Language } from "../i18n/config.ts";
import { CatalogError, normalizeCatalogProduct, type CatalogProduct } from "./customer-catalog.ts";
import { pickCategoryName } from "./category-name.ts";

export type SaleStatus = "UPCOMING" | "LIVE" | "ENDED";

export type SaleCategory = { id: number; name: string; nameEn: string | null; count: number };

export type SaleCampaign = {
  id: number;
  slug: string;
  name: string;
  nameEn: string;
  description: string | null;
  descriptionEn: string | null;
  startsAt: string;
  endsAt: string;
  status: SaleStatus;
  /** Server clock minus client clock, so the countdown follows the server and not a skewed device. */
  clockOffsetMs: number;
  productCount: number;
  maxPercent: number;
  categories: SaleCategory[];
};

export type SaleProductPage = {
  items: CatalogProduct[];
  page: number;
  totalElements: number;
  totalPages: number;
  isLast: boolean;
};

export const LAST_BLACK_FRIDAY_SLUG = "black-friday-2026";
export const SALE_PAGE_SIZE = 24;

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function isSaleSlug(value: string): boolean {
  return value.length > 0 && value.length <= 100 && SLUG.test(value);
}

export function blackFridayCampaigns(campaigns: SaleCampaign[]): SaleCampaign[] {
  return campaigns.filter(({ slug }) => slug === "black-friday" || slug.startsWith("black-friday-"));
}

export function saleStatusAt(campaign: SaleCampaign, clientNow = Date.now()): SaleStatus {
  const now = clientNow + campaign.clockOffsetMs;
  if (now >= Date.parse(campaign.endsAt)) return "ENDED";
  return now < Date.parse(campaign.startsAt) ? "UPCOMING" : "LIVE";
}

export function selectBlackFriday(campaigns: SaleCampaign[], includeUpcoming = false, now = Date.now()): SaleCampaign | null {
  const events = blackFridayCampaigns(campaigns);
  return events.find((campaign) => saleStatusAt(campaign, now) === "LIVE")
    ?? (includeUpcoming ? events.find((campaign) => saleStatusAt(campaign, now) === "UPCOMING") : null)
    ?? null;
}

const BLACK_FRIDAY_SLUG = /^black-friday(?:-(\d{4}))?$/;

export function saleName(language: Language, c: Pick<SaleCampaign, "slug" | "name" | "nameEn">): string {
  if (language === "ja") {
    const match = BLACK_FRIDAY_SLUG.exec(c.slug);
    if (match) return match[1] ? `ブラックフライデー ${match[1]}` : "ブラックフライデー";
    return c.nameEn || c.name;
  }
  return language === "en" ? c.nameEn || c.name : c.name;
}

export function saleDescription(language: Language, c: Pick<SaleCampaign, "slug" | "description" | "descriptionEn">): string | null {
  if (language === "ja") {
    if (BLACK_FRIDAY_SLUG.test(c.slug)) return "期間限定セールです。一部の商品は数量限定です。";
    return c.descriptionEn || c.description;
  }
  return language === "en" ? c.descriptionEn || c.description : c.description;
}

export function formatSaleRange(locale: string, startsAt: string, endsAt: string): string {
  const formatter = new Intl.DateTimeFormat(locale, { day: "2-digit", month: "2-digit", timeZone: "Asia/Ho_Chi_Minh" });
  function parts(iso: string) {
    const map = Object.fromEntries(formatter.formatToParts(new Date(iso)).map((part) => [part.type, part.value]));
    return { day: map.day, month: map.month };
  }
  const start = parts(startsAt);
  const end = parts(endsAt);
  if (locale === "ja-JP") return `${Number(start.month)}月${Number(start.day)}日〜${Number(end.month)}月${Number(end.day)}日`;
  return start.month === end.month
    ? `${start.day} — ${end.day}.${end.month}`
    : `${start.day}.${start.month} — ${end.day}.${end.month}`;
}

function text(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

function isoTime(v: unknown): string | null {
  return typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : null;
}

export function normalizeSaleCampaign(raw: unknown, clientNow: number = Date.now()): SaleCampaign {
  if (!raw || typeof raw !== "object") throw new CatalogError("Dữ liệu chiến dịch không hợp lệ.", 502);
  const c = raw as Record<string, unknown>;
  const slug = typeof c.slug === "string" ? c.slug : "";
  const name = text(c.name);
  const startsAt = isoTime(c.startsAt);
  const endsAt = isoTime(c.endsAt);
  const status = c.status === "UPCOMING" || c.status === "LIVE" || c.status === "ENDED" ? c.status : null;
  if (!Number.isSafeInteger(c.id) || !isSaleSlug(slug) || !name || !startsAt || !endsAt || !status) {
    throw new CatalogError("Dữ liệu chiến dịch không hợp lệ.", 502);
  }
  const server = isoTime(c.serverTime);
  const categories = Array.isArray(c.categories)
    ? c.categories.flatMap((row): SaleCategory[] => {
        if (!row || typeof row !== "object") return [];
        const r = row as Record<string, unknown>;
        const label = text(r.name);
        return Number.isSafeInteger(r.id) && label && typeof r.count === "number"
          ? [{ id: r.id as number, name: label, nameEn: text(r.nameEn), count: r.count }]
          : [];
      })
    : [];
  return {
    id: c.id as number,
    slug,
    name,
    nameEn: text(c.nameEn) ?? name,
    description: text(c.description),
    descriptionEn: text(c.descriptionEn),
    startsAt,
    endsAt,
    status,
    clockOffsetMs: server ? Date.parse(server) - clientNow : 0,
    productCount: typeof c.productCount === "number" ? Math.max(0, Math.trunc(c.productCount)) : 0,
    maxPercent: typeof c.maxPercent === "number" ? Math.max(0, Math.trunc(c.maxPercent)) : 0,
    categories,
  };
}

type Envelope<T> = { success?: boolean; message?: string; result?: T };

async function getEnvelope<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { cache: "no-store", signal, headers: { accept: "application/json" } });
  let payload: Envelope<T> | null = null;
  try {
    payload = (await response.json()) as Envelope<T>;
  } catch {
    throw new CatalogError("Máy chủ trả về không đúng định dạng.", response.status || 502);
  }
  if (!response.ok || !payload?.success || payload.result === undefined) {
    throw new CatalogError(payload?.message || "Không tải được chiến dịch khuyến mãi.", response.status || 502);
  }
  return payload.result;
}

/** Campaigns that are running or about to start. */
export async function fetchSaleCampaigns(signal?: AbortSignal): Promise<SaleCampaign[]> {
  const sentAt = Date.now();
  const result = await getEnvelope<unknown>("/api/catalog/sale-campaigns", signal);
  if (!Array.isArray(result)) throw new CatalogError("Dữ liệu chiến dịch không hợp lệ.", 502);
  return result.map((row) => normalizeSaleCampaign(row, sentAt));
}

let currentCampaignsRequest: Promise<SaleCampaign[]> | null = null;

export function getCurrentSaleCampaigns(): Promise<SaleCampaign[]> {
  currentCampaignsRequest ??= fetchSaleCampaigns().finally(() => { currentCampaignsRequest = null; });
  return currentCampaignsRequest;
}

export async function fetchSaleCampaign(slug: string, signal?: AbortSignal): Promise<SaleCampaign> {
  const sentAt = Date.now();
  return normalizeSaleCampaign(await getEnvelope<unknown>(`/api/catalog/sale-campaigns/${encodeURIComponent(slug)}`, signal), sentAt);
}

export async function fetchSaleProducts(
  slug: string,
  options: { categoryId?: number | null; page?: number; size?: number },
  signal?: AbortSignal,
): Promise<SaleProductPage> {
  const params = new URLSearchParams({ page: String(options.page ?? 0), size: String(options.size ?? SALE_PAGE_SIZE) });
  if (options.categoryId != null) params.set("categoryId", String(options.categoryId));
  const result = await getEnvelope<Record<string, unknown>>(
    `/api/catalog/sale-campaigns/${encodeURIComponent(slug)}/products?${params.toString()}`,
    signal,
  );
  if (!Array.isArray(result.content)) throw new CatalogError("Dữ liệu chiến dịch không hợp lệ.", 502);
  return {
    items: result.content.map(normalizeCatalogProduct),
    page: typeof result.pageNumber === "number" ? result.pageNumber : 0,
    totalElements: typeof result.totalElements === "number" ? result.totalElements : result.content.length,
    totalPages: typeof result.totalPages === "number" ? result.totalPages : 1,
    isLast: result.last !== false,
  };
}

export function saleCategoryName(language: Language, c: Pick<SaleCategory, "name" | "nameEn">): string {
  return pickCategoryName(language, c.name, c.nameEn) ?? c.name;
}

export type Countdown = { total: number; days: number; hours: number; minutes: number; seconds: number };

export function countdownParts(remainingMs: number): Countdown {
  const total = Math.max(0, Math.floor(remainingMs / 1000));
  return {
    total,
    days: Math.floor(total / 86400),
    hours: Math.floor((total % 86400) / 3600),
    minutes: Math.floor((total % 3600) / 60),
    seconds: total % 60,
  };
}

/** Share of a limited stock already taken, 0..1; null for unlimited items. */
export function saleSoldShare(quota: number | null, remaining: number | null): number | null {
  if (!quota || remaining === null) return null;
  return Math.min(1, Math.max(0, (quota - remaining) / quota));
}
