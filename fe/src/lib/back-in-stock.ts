import { isSentinel, type VariantLike } from "./variant-select.ts";

export type BackInStockAlertStatus =
  | "PENDING_CONFIRM"
  | "ACTIVE"
  | "NOTIFIED"
  | "CANCELLED"
  | "EXPIRED";

export type BackInStockAlertItem = {
  id: number;
  skuId: number;
  productId: number;
  productName: string | null;
  color: string | null;
  size: string | null;
  price: number | null;
  imageUrl: string | null;
  email: string;
  status: BackInStockAlertStatus;
  createdAt: string;
  confirmedAt?: string | null;
  notifiedAt?: string | null;
  expiresAt: string;
  confirmationSent?: boolean | null;
  cooldownSecondsRemaining?: number | null;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeAlertEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidAlertEmail(raw: string): boolean {
  const normalized = normalizeAlertEmail(raw);
  return normalized.length > 0 && normalized.length <= 255 && EMAIL_RE.test(normalized);
}

/** Resolve initial color/size selection when ?sku=<skuId> is present in the product URL. */
export function pickInitialVariantSelection(
  variants: VariantLike[],
  rawSkuId: string | number | null | undefined,
): { color: string; size: string } {
  const skuId = typeof rawSkuId === "number" ? rawSkuId : Number(rawSkuId);
  if (!Number.isInteger(skuId) || skuId <= 0) return { color: "", size: "" };
  const match = variants.find((v) => v.skuId === skuId);
  if (!match) return { color: "", size: "" };
  return {
    color: isSentinel(match.color, match.colorIsSentinel) || !match.color ? "" : match.color,
    size: isSentinel(match.size, match.sizeIsSentinel) || !match.size ? "" : match.size,
  };
}

export function backInStockStatusLabel(status: BackInStockAlertStatus): string {
  switch (status) {
    case "ACTIVE":
      return "Đang theo dõi";
    case "PENDING_CONFIRM":
      return "Chờ xác nhận";
    case "NOTIFIED":
      return "Đã thông báo";
    case "CANCELLED":
      return "Đã hủy";
    case "EXPIRED":
      return "Đã hết hạn";
  }
}
