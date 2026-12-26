// Pure AI search hand-off, result mapping, and error-mapping helpers shared
// between the homepage AI module (`HomeAiSearch`) and `/tim-kiem-ai` (`AiSearchView`).

import type { CardProduct } from "../components/storefront/product-card.tsx";
import type { Translator } from "../i18n/translate.ts";
import type { AiHit } from "./ai-search.ts";
import { colorSwatch } from "./color-swatch.ts";

export const AI_REQUEST_TIMEOUT_MS = 25000;
export const AI_LONG_WAIT_MS = 4000;
export const AI_PENDING_KEY = "fa-ai-pending";
export const AI_HANDOFF_KEY = "fa-ai-handoff";
export const AI_HANDOFF_TTL_MS = 10 * 60 * 1000;

export type AiHandoffPayload = {
  mode: "text" | "image";
  query?: string;
  image?: string;
  fileName?: string;
  at: number;
};

/** Extract and validate `?q=` hand-off query (1..200 codepoints after trim). */
export function normalizeHandoffQuery(raw: string | string[] | undefined): string | null {
  const first = Array.isArray(raw) ? raw[0] : raw;
  if (typeof first !== "string") return null;
  const trimmed = first.trim();
  if (!trimmed || [...trimmed].length > 200) return null;
  return trimmed;
}

/** Build `/tim-kiem-ai` destination URL for a Home search hand-off. */
export function buildAiHandoffHref(intent: { mode: "text" | "image"; query?: string }): string {
  if (intent.mode === "text") {
    const q = normalizeHandoffQuery(intent.query);
    return q ? `/tim-kiem-ai?q=${encodeURIComponent(q)}` : "/tim-kiem-ai";
  }
  return "/tim-kiem-ai?handoff=1";
}

/** Re-run destination for a history entry: only TEXT entries with a valid query (images are not stored). */
export function historyRerunHref(entry: { mode: string; query?: string | null }): string | null {
  if (entry.mode !== "TEXT") return null;
  const q = normalizeHandoffQuery(entry.query ?? undefined);
  return q ? buildAiHandoffHref({ mode: "text", query: q }) : null;
}

/** Accept only normalized base64 JPEG or PNG data URLs from session hand-off. */
export function isSafeImageDataUrl(value: unknown): value is string {
  return typeof value === "string" && /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(value);
}

/** Persist a one-shot hand-off payload in sessionStorage (swallows quota/private-mode errors). */
export function saveAiHandoff(
  storage: Pick<Storage, "setItem"> | null | undefined,
  payload: Omit<AiHandoffPayload, "at">,
  now: number = Date.now(),
): boolean {
  if (!storage) return false;
  try {
    const record: AiHandoffPayload = { ...payload, at: now };
    storage.setItem(AI_HANDOFF_KEY, JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}

/** Read and immediately clear a valid hand-off payload; returns null when missing, expired, or invalid. */
export function consumeAiHandoff(
  storage: Pick<Storage, "getItem" | "removeItem"> | null | undefined,
  now: number = Date.now(),
): AiHandoffPayload | null {
  if (!storage) return null;
  let raw: string | null = null;
  try {
    raw = storage.getItem(AI_HANDOFF_KEY);
    if (raw) storage.removeItem(AI_HANDOFF_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const p = parsed as Record<string, unknown>;
  if (typeof p.at !== "number" || !Number.isFinite(p.at)) return null;
  if (now - p.at > AI_HANDOFF_TTL_MS || p.at - now > 60_000) return null;

  if (p.mode === "text") {
    const query = normalizeHandoffQuery(typeof p.query === "string" ? p.query : undefined);
    if (!query) return null;
    return { mode: "text", query, at: p.at };
  }
  if (p.mode === "image") {
    if (!isSafeImageDataUrl(p.image)) return null;
    const fileName = typeof p.fileName === "string" && p.fileName.trim() ? p.fileName.trim().slice(0, 120) : "anh-tim-kiem.jpg";
    return { mode: "image", image: p.image, fileName, at: p.at };
  }
  return null;
}

/** Convert an AI catalog hit into `ProductCard` props (up to 4 color dots). */
export function hitToCard(hit: AiHit): CardProduct {
  // Nhiều tên màu có thể cùng một chấm ("Đen", "Đen nhám"): mỗi chấm chỉ hiện một lần.
  const swatches = hit.colors.map(colorSwatch);
  const dots = [...new Set(swatches.filter((c): c is string => c !== null))].slice(0, 4);
  const hidden = swatches.filter((c) => c === null || !dots.includes(c)).length;
  return {
    id: hit.productId,
    name: hit.name,
    price: hit.price,
    sale: hit.sale,
    image: hit.imageUrl ?? undefined,
    colors: dots,
    moreColors: hidden > 0 ? hidden : undefined,
    ...(hit.inStock === false ? { badges: [{ text: "Hết hàng", kind: "plain" }] } : {}),
    href: `/san-pham/${hit.productId}`,
  };
}

/** Map HTTP error status from `/api/ai/search/*` to localized copy. */
export function aiErrorMessage(status: number, t: Translator): string {
  if (status === 400) return t("Yêu cầu chưa hợp lệ. Kiểm tra mô tả/ảnh rồi thử lại.");
  if (status === 413) return t("Ảnh quá lớn. Chọn ảnh nhỏ hơn rồi thử lại.");
  if (status === 415) return t("Định dạng ảnh chưa được hỗ trợ. Chọn ảnh JPEG hoặc PNG.");
  if (status === 502) return t("Có trục trặc nhỏ. Thử lại sau ít phút nhé.");
  if (status === 503) return t("Tìm kiếm AI tạm thời chưa sẵn sàng. Thử lại sau ít phút.");
  return t("Mạng đang chập chờn. Thử lại nhé.");
}
