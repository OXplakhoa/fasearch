export type CropRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type SourcingRequestStatus = "OPEN" | "QUOTED" | "ACCEPTED" | "ORDERED" | "CLOSED" | "EXPIRED";
export type SourcingQuoteStatus = "DRAFT" | "SENT" | "ACCEPTED" | "DECLINED" | "EXPIRED" | "SUPERSEDED";
export type SourcingSenderRole = "CUSTOMER" | "STAFF";

export type SourcingPhoto = {
  id: number;
  imageUrl: string;
  croppedImageUrl: string | null;
  crop: CropRect | null;
};

export type SourcingLookalike = {
  productId: number;
  productName: string;
  brandName: string | null;
  price: number;
  salePrice: number | null;
  salePercent: number | null;
  imageUrl: string | null;
  score: number;
  inStock: boolean;
};

export type SourcingMessage = {
  id: number;
  senderRole: SourcingSenderRole;
  senderName: string | null;
  body: string | null;
  imageUrls: string[];
  createdAt: string;
};

export type SourcingQuote = {
  id: number;
  versionNo: number;
  status: SourcingQuoteStatus;
  supplierPhotos: string[];
  priceVnd: number;
  leadTimeDays: number;
  validityDays: number;
  chosenSize: string | null;
  chosenColor: string | null;
  note: string | null;
  depositPercent: number;
  depositAmountVnd: number;
  remainingCodAmountVnd: number;
  acceptable: boolean;
  approvedAt: string | null;
  sentAt: string | null;
  expiresAt: string | null;
  acceptedAt: string | null;
  declinedAt: string | null;
  declineReason: string | null;
  createdAt: string;
  draftRevision: number;
};

export type SourcingDepositAttempt = {
  attemptId: number;
  quoteId: number | null;
  quoteVersion: number | null;
  status: string;
  amountVnd: number;
  createdAt: string | null;
  refundStatus: string | null;
};

export type SourcingLinkedOrder = {
  orderId: number;
  orderCode: string;
  status: string;
  totalAmount: number;
  depositPaidAmount: number;
  remainingCodAmount: number;
  paymentStatus: string | null;
};

export type SourcingRequestSummary = {
  id: number;
  requestCode: string;
  status: SourcingRequestStatus;
  description: string;
  sizeWish: string | null;
  colorWish: string | null;
  budgetVnd: number | null;
  contactEmail: string | null;
  contactPhone: string | null;
  customerName: string | null;
  primaryPhotoUrl: string | null;
  photoCount: number;
  messageCount: number;
  latestQuoteStatus: SourcingQuoteStatus | null;
  latestQuotePriceVnd: number | null;
  latestQuoteExpiresAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type SourcingRequestDetail = {
  id: number;
  requestCode: string;
  status: SourcingRequestStatus;
  description: string;
  sizeWish: string | null;
  colorWish: string | null;
  budgetVnd: number | null;
  contactEmail: string | null;
  contactPhone: string | null;
  sourceProductId: number | null;
  customerName: string | null;
  closedByRole: string | null;
  closeReason: string | null;
  closedAt: string | null;
  orderedAt: string | null;
  depositPercentSetting: number;
  photos: SourcingPhoto[];
  lookalikes: SourcingLookalike[];
  messages: SourcingMessage[];
  quotes: SourcingQuote[];
  linkedOrder: SourcingLinkedOrder | null;
  createdAt: string;
  updatedAt: string;
};

export type SourcingDraftPhoto = {
  dataUrl: string;
  fileName: string;
  crop: CropRect | null;
};

export type SourcingDraft = {
  description: string;
  sizeWish: string;
  colorWish: string;
  budgetVnd: string;
  contactEmail: string;
  contactPhone: string;
  sourceProductId: number | null;
  photos: SourcingDraftPhoto[];
  returnPath: string;
  savedAt: number;
};

export const SOURCING_DRAFT_KEY = "fasearch:sourcing-draft";
export const SOURCING_DRAFT_TTL_MS = 30 * 60 * 1000;
const MIN_CROP_SPAN = 0.03;

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function normalizeCropDrag(startX: number, startY: number, endX: number, endY: number): CropRect | null {
  const x1 = clamp01(startX);
  const y1 = clamp01(startY);
  const x2 = clamp01(endX);
  const y2 = clamp01(endY);
  const x = Math.min(x1, x2);
  const y = Math.min(y1, y2);
  const width = Math.abs(x2 - x1);
  const height = Math.abs(y2 - y1);
  if (width < MIN_CROP_SPAN || height < MIN_CROP_SPAN) {
    return null;
  }
  return {
    x: Number(x.toFixed(4)),
    y: Number(y.toFixed(4)),
    width: Number(Math.min(1 - x, width).toFixed(4)),
    height: Number(Math.min(1 - y, height).toFixed(4)),
  };
}

export function cropPixelBox(
  naturalWidth: number,
  naturalHeight: number,
  crop: CropRect,
): { sx: number; sy: number; sw: number; sh: number } {
  const w = Math.max(1, Math.round(naturalWidth));
  const h = Math.max(1, Math.round(naturalHeight));
  const sx = Math.max(0, Math.min(w - 1, Math.round(clamp01(crop.x) * w)));
  const sy = Math.max(0, Math.min(h - 1, Math.round(clamp01(crop.y) * h)));
  const sw = Math.max(1, Math.min(w - sx, Math.round(clamp01(crop.width) * w)));
  const sh = Math.max(1, Math.min(h - sy, Math.round(clamp01(crop.height) * h)));
  return { sx, sy, sw, sh };
}

export function toSourcingImageProxyUrl(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  const sourcingMatch = trimmed.match(/^\/api\/v1\/sourcing\/images\/([A-Za-z0-9._-]+)$/);
  if (sourcingMatch) return `/api/sourcing/images/${sourcingMatch[1]}`;
  const productMatch = trimmed.match(/^\/api\/v1\/products\/images\/([A-Za-z0-9._-]+)$/);
  if (productMatch) return `/api/catalog/product-images/${productMatch[1]}`;
  if (trimmed.startsWith("/api/sourcing/images/") || trimmed.startsWith("/api/catalog/product-images/")) {
    return trimmed;
  }
  return null;
}

export function sourcingStatusText(status: string): string {
  const labels: Record<string, string> = {
    OPEN: "Đang tìm",
    QUOTED: "Đã báo giá",
    ACCEPTED: "Đã nhận báo giá",
    ORDERED: "Đã đặt hàng",
    CLOSED: "Đã đóng",
    EXPIRED: "Hết hạn báo giá",
  };
  return labels[status] ?? status;
}

export function sourcingQuoteStatusText(status: string): string {
  const labels: Record<string, string> = {
    DRAFT: "Bản nháp",
    SENT: "Đã gửi khách",
    ACCEPTED: "Đã chấp nhận",
    DECLINED: "Đã từ chối",
    EXPIRED: "Đã hết hạn",
    SUPERSEDED: "Đã thay thế",
  };
  return labels[status] ?? status;
}

export function computeDepositPreview(priceVnd: number, depositPercent: number): { deposit: number; remaining: number } {
  if (!Number.isFinite(priceVnd) || priceVnd <= 0) return { deposit: 0, remaining: 0 };
  const pct = Number.isFinite(depositPercent) && depositPercent >= 1 && depositPercent <= 100 ? Math.round(depositPercent) : 50;
  const deposit = Math.max(1, Math.round((priceVnd * pct) / 100));
  const clamped = Math.min(Math.round(priceVnd), deposit);
  return { deposit: clamped, remaining: Math.max(0, Math.round(priceVnd) - clamped) };
}

export function saveSourcingDraft(storage: Storage | null | undefined, draft: Omit<SourcingDraft, "savedAt">): void {
  if (!storage) return;
  try {
    storage.setItem(SOURCING_DRAFT_KEY, JSON.stringify({ ...draft, savedAt: Date.now() }));
  } catch { /* ignore storage quota/blocked */ }
}

export function readSourcingDraft(storage: Storage | null | undefined, currentPath?: string): SourcingDraft | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(SOURCING_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SourcingDraft>;
    if (!parsed || typeof parsed.savedAt !== "number" || Date.now() - parsed.savedAt > SOURCING_DRAFT_TTL_MS) {
      storage.removeItem(SOURCING_DRAFT_KEY);
      return null;
    }
    if (currentPath && parsed.returnPath && parsed.returnPath !== currentPath) {
      return null;
    }
    return {
      description: typeof parsed.description === "string" ? parsed.description : "",
      sizeWish: typeof parsed.sizeWish === "string" ? parsed.sizeWish : "",
      colorWish: typeof parsed.colorWish === "string" ? parsed.colorWish : "",
      budgetVnd: typeof parsed.budgetVnd === "string" ? parsed.budgetVnd : "",
      contactEmail: typeof parsed.contactEmail === "string" ? parsed.contactEmail : "",
      contactPhone: typeof parsed.contactPhone === "string" ? parsed.contactPhone : "",
      sourceProductId: typeof parsed.sourceProductId === "number" ? parsed.sourceProductId : null,
      photos: Array.isArray(parsed.photos) ? parsed.photos : [],
      returnPath: typeof parsed.returnPath === "string" ? parsed.returnPath : "",
      savedAt: parsed.savedAt,
    };
  } catch {
    return null;
  }
}

export function clearSourcingDraft(storage: Storage | null | undefined): void {
  if (!storage) return;
  try {
    storage.removeItem(SOURCING_DRAFT_KEY);
  } catch { /* ignore */ }
}
