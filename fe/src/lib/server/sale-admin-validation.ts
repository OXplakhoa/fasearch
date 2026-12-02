// Allowlist bodies for the sale-campaign admin BFF; anything else is dropped before reaching the BE.
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const isoWithZone = (v: unknown): v is string => typeof v === "string" && /(Z|[+-]\d{2}:\d{2})$/.test(v) && !Number.isNaN(Date.parse(v));
const text = (v: unknown, max: number): string | null => (typeof v === "string" && v.trim() && v.trim().length <= max ? v.trim() : null);

export function campaignInfoBody(raw: Record<string, unknown>): Record<string, unknown> | null {
  const name = text(raw.name, 150);
  const nameEn = text(raw.nameEn, 150);
  const slug = typeof raw.slug === "string" && raw.slug.length <= 100 && SLUG.test(raw.slug) ? raw.slug : null;
  if (!name || !nameEn || !slug || !isoWithZone(raw.startsAt) || !isoWithZone(raw.endsAt)) return null;
  const out: Record<string, unknown> = { slug, name, nameEn, startsAt: raw.startsAt, endsAt: raw.endsAt, active: raw.active !== false };
  for (const key of ["description", "descriptionEn"] as const) {
    const v = raw[key];
    if (v === undefined || v === null || v === "") continue;
    if (typeof v !== "string" || v.length > 500) return null;
    out[key] = v;
  }
  return out;
}

export function campaignItemsBody(raw: Record<string, unknown>): Record<string, unknown> | null {
  if (!Array.isArray(raw.items) || raw.items.length > 200) return null;
  const seen = new Set<number>();
  const items: Array<Record<string, unknown>> = [];
  for (const entry of raw.items) {
    if (!entry || typeof entry !== "object") return null;
    const e = entry as Record<string, unknown>;
    const productId = e.productId;
    if (typeof productId !== "number" || !Number.isSafeInteger(productId) || productId < 1 || seen.has(productId)) return null;
    seen.add(productId);
    const item: Record<string, unknown> = { productId };
    const hasPercent = e.percentOff !== undefined;
    const hasPrice = e.salePrice !== undefined;
    if (hasPercent === hasPrice) return null;
    if (hasPercent) {
      if (typeof e.percentOff !== "number" || !Number.isInteger(e.percentOff) || e.percentOff < 1 || e.percentOff > 90) return null;
      item.percentOff = e.percentOff;
    } else {
      if (typeof e.salePrice !== "number" || !Number.isFinite(e.salePrice) || e.salePrice < 1 || e.salePrice > 1e12) return null;
      item.salePrice = e.salePrice;
    }
    if (e.quota !== undefined) {
      if (typeof e.quota !== "number" || !Number.isInteger(e.quota) || e.quota < 1 || e.quota > 1_000_000_000) return null;
      item.quota = e.quota;
    }
    items.push(item);
  }
  return { items };
}
