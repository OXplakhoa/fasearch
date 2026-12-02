// Admin sale campaigns: pure helpers (status, price, ICT date handling, validation). No DOM, no fetch.
export type AdminSaleCampaign = {
  id: number;
  slug: string;
  name: string;
  nameEn: string;
  description: string | null;
  descriptionEn: string | null;
  startsAt: string;
  endsAt: string;
  active: boolean;
  archived: boolean;
  supportsHistory: boolean;
  productCount: number;
  maxPercent: number;
};

export type AdminSaleItem = {
  itemId: number | null;
  productId: number;
  productName: string;
  price: number;
  salePrice: number | null;
  percentOff: number | null;
  quota: number | null;
  sold: number;
  retired: boolean;
};

export type SalePhase = "UPCOMING" | "LIVE" | "ENDED" | "OFF";

const ICT_MS = 7 * 3600_000;

export function salePhase(c: { active: boolean; startsAt: string; endsAt: string }, now: number): SalePhase {
  const start = Date.parse(c.startsAt);
  const end = Date.parse(c.endsAt);
  if (Number.isFinite(end) && now >= end) return "ENDED";
  if (!c.active) return "OFF";
  if (Number.isFinite(start) && now < start) return "UPCOMING";
  return "LIVE";
}

export const PHASE_LABEL: Record<SalePhase, string> = {
  UPCOMING: "Sắp diễn ra",
  LIVE: "Đang diễn ra",
  ENDED: "Đã kết thúc",
  OFF: "Tắt",
};

/** Same rule as the BE: price * (100 - percent) / 100, rounded to the nearest 1.000 VND (half up). */
export function percentSalePrice(price: number, percentOff: number): number {
  if (!Number.isFinite(price) || price <= 0) return 0;
  const raw = (price * (100 - percentOff)) / 100;
  return Math.round(raw / 1000 + 1e-9) * 1000;
}

export function itemSalePrice(price: number, percentOff: number | null, fixed: number | null): number | null {
  if (percentOff !== null) return percentOff >= 1 && percentOff <= 90 ? percentSalePrice(price, percentOff) : null;
  return fixed;
}

/** ISO instant -> "YYYY-MM-DDTHH:mm" in Asia/Ho_Chi_Minh, for <input type="datetime-local">. */
export function isoToIct(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  return new Date(ms + ICT_MS).toISOString().slice(0, 16);
}

/** "YYYY-MM-DDTHH:mm" read as Vietnam time -> ISO with +07:00; null when invalid. */
export function ictToIso(local: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local);
  if (!m) return null;
  const ms = Date.parse(`${local}:00+07:00`);
  if (!Number.isFinite(ms)) return null;
  return isoToIct(new Date(ms).toISOString()) === local ? `${local}:00+07:00` : null;
}

/** Move a local ICT value by whole days (negative allowed). */
export function shiftIctDays(local: string, days: number): string {
  const iso = ictToIso(local);
  if (!iso) return local;
  return isoToIct(new Date(Date.parse(iso) + days * 86_400_000).toISOString());
}

const DAY_FMT = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

export function formatIct(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  const p = Object.fromEntries(DAY_FMT.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}

export function slugify(name: string): string {
  return name
    .normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 100).replace(/-+$/g, "");
}

export type CampaignForm = { name: string; nameEn: string; slug: string; startsAt: string; endsAt: string; active: boolean };
export type CampaignFormErrors = Partial<Record<"name" | "nameEn" | "slug" | "startsAt" | "endsAt", string>>;

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export function validateCampaignForm(f: CampaignForm): CampaignFormErrors {
  const e: CampaignFormErrors = {};
  if (!f.name.trim()) e.name = "Nhập tên chiến dịch.";
  else if (f.name.trim().length > 150) e.name = "Tối đa 150 ký tự.";
  if (!f.nameEn.trim()) e.nameEn = "Nhập tên tiếng Anh.";
  else if (f.nameEn.trim().length > 150) e.nameEn = "Tối đa 150 ký tự.";
  if (!f.slug) e.slug = "Nhập slug.";
  else if (f.slug.length > 100 || !SLUG.test(f.slug)) e.slug = "Chỉ chữ thường, số và dấu gạch ngang.";
  const s = ictToIso(f.startsAt);
  const t = ictToIso(f.endsAt);
  if (!s) e.startsAt = "Chọn thời gian bắt đầu.";
  if (!t) e.endsAt = "Chọn thời gian kết thúc.";
  if (s && t && Date.parse(t) <= Date.parse(s)) e.endsAt = "Kết thúc phải sau bắt đầu.";
  return e;
}

export type ItemRow = {
  itemId: number | null;
  productId: number;
  productName: string;
  price: number;
  imageUrl: string | null;
  /** Percent, as typed. Empty when the item carries a fixed price. */
  percent: string;
  fixedPrice: number | null;
  /** Empty = unlimited. */
  quota: string;
  sold: number;
  retired: boolean;
};

export type RowError = { percent?: string; fixed?: string; quota?: string };

/** A row carries a fixed price while its percent box is empty. */
export const isFixedRow = (r: Pick<ItemRow, "percent" | "fixedPrice">): boolean => r.fixedPrice !== null && r.percent.trim() === "";

function parseInt10(s: string): number | null {
  return /^\d{1,9}$/.test(s.trim()) ? Number(s.trim()) : null;
}

export function rowErrors(r: ItemRow): RowError {
  const e: RowError = {};
  if (isFixedRow(r)) {
    if (r.fixedPrice === null || r.fixedPrice < 1 || r.fixedPrice >= r.price) e.fixed = "Giá cố định phải thấp hơn giá bán.";
  } else {
    const p = parseInt10(r.percent);
    if (p === null || p < 1 || p > 90) e.percent = "1 đến 90";
  }
  if (r.quota.trim() !== "") {
    const q = parseInt10(r.quota);
    if (q === null || q < 1) e.quota = "Từ 1 trở lên";
    else if (q < r.sold) e.quota = `Không thấp hơn số suất đã dùng (${r.sold})`;
  }
  return e;
}

export function rowSalePrice(r: ItemRow): number | null {
  const p = parseInt10(r.percent);
  return itemSalePrice(r.price, r.percent.trim() === "" ? null : p, r.fixedPrice);
}

export function itemsPayload(rows: ItemRow[]): { items: Array<{ productId: number; percentOff?: number; salePrice?: number; quota?: number }> } {
  return {
    items: rows.filter((r) => !r.retired).map((r) => {
      const quota = r.quota.trim() === "" ? undefined : Number(r.quota.trim());
      const percent = r.percent.trim();
      return {
        productId: r.productId,
        ...(percent !== "" ? { percentOff: Number(percent) } : { salePrice: r.fixedPrice ?? undefined }),
        ...(quota !== undefined ? { quota } : {}),
      };
    }),
  };
}

export function itemsTotals(rows: Array<Pick<ItemRow, "quota" | "sold">>): { count: number; sold: number; quota: number | null } {
  let quota = 0;
  let unlimited = false;
  let sold = 0;
  for (const r of rows) {
    sold += r.sold;
    const q = r.quota.trim() === "" ? null : Number(r.quota.trim());
    if (q === null || !Number.isFinite(q)) unlimited = true;
    else quota += q;
  }
  return { count: rows.length, sold, quota: unlimited ? null : quota };
}

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}
function str(v: unknown): string | null {
  return typeof v === "string" ? v : null;
}

export function normalizeAdminCampaign(raw: unknown): AdminSaleCampaign | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const id = num(o.id);
  const slug = str(o.slug);
  const name = str(o.name);
  const startsAt = str(o.startsAt);
  const endsAt = str(o.endsAt);
  if (id === null || slug === null || name === null || startsAt === null || endsAt === null) return null;
  return {
    id, slug, name, nameEn: str(o.nameEn) ?? name, description: str(o.description), descriptionEn: str(o.descriptionEn),
    startsAt, endsAt, active: o.active !== false, archived: o.archived === true, supportsHistory: typeof o.archived === "boolean", productCount: num(o.productCount) ?? 0, maxPercent: num(o.maxPercent) ?? 0,
  };
}

export function normalizeAdminItem(raw: unknown): AdminSaleItem | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const productId = num(o.productId);
  const name = str(o.productName);
  const price = num(o.price);
  if (productId === null || name === null || price === null) return null;
  return { itemId: num(o.itemId), productId, productName: name, price, salePrice: num(o.salePrice), percentOff: num(o.percentOff), quota: num(o.quota), sold: num(o.sold) ?? 0, retired: o.status === "RETIRED" };
}

export function itemToRow(i: AdminSaleItem, imageUrl: string | null = null): ItemRow {
  return {
    itemId: i.itemId, productId: i.productId, productName: i.productName, price: i.price, imageUrl,
    percent: i.percentOff !== null ? String(i.percentOff) : "", fixedPrice: i.percentOff !== null ? null : i.salePrice,
    quota: i.quota !== null ? String(i.quota) : "", sold: i.sold, retired: i.retired,
  };
}
