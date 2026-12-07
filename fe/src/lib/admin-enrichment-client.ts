/** Admin client for catalog enrichment (attributes, translations) and size charts, via same-origin BFF routes. */
export type TaxonomyValue = { valueCode: string; viLabel: string; enLabel: string; jaLabel: string };
export type TaxonomyAttribute = { code: string; viLabel: string; multiValue: boolean; values: TaxonomyValue[] };
export type ProductAttributeItem = {
  attributeCode: string; valueCode: string; source: "AI" | "MANUAL"; confidence?: number | null; locked: boolean;
};
export type ProductAttributes = {
  productId: number; attributes: ProductAttributeItem[]; enrichmentJobStatus?: string | null; enrichmentJobError?: string | null;
};
export type TranslationEntry = { lang: "en" | "ja"; productName?: string | null; description?: string | null; locked: boolean; needsReview: boolean };
export type ProductTranslations = {
  productId: number; viName: string; viDescription?: string | null; brandName?: string | null; modelCode?: string | null;
  en: TranslationEntry; ja: TranslationEntry; jobStatus?: string | null; jobError?: string | null; geminiConfigured: boolean;
};
export type BatchEnqueue = { enqueuedCount: number; pendingCount: number; geminiConfigured: boolean };

export type SizeChartRowInput = {
  sizeLabel: string; chestCm?: number | null; waistCm?: number | null; hipCm?: number | null; lengthCm?: number | null;
  shoulderCm?: number | null; sleeveCm?: number | null; inseamCm?: number | null;
};
export type SizeChartAdmin = {
  id: number; brandId: number; brandName?: string | null; categoryId: number; categoryName?: string | null;
  title?: string | null; unit?: string | null; note?: string | null; rows: SizeChartRowInput[];
};
export type SizeChartInput = { brandId: number; categoryId: number; title?: string; note?: string; rows: SizeChartRowInput[] };

type Envelope<T> = { success?: boolean; message?: string; result?: T };

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: "no-store", ...init, headers: { accept: "application/json", ...(init?.body ? { "content-type": "application/json" } : init?.method && init.method !== "GET" ? { "content-type": "application/json" } : {}) } });
  let body: Envelope<T> | null = null;
  try { body = (await response.json()) as Envelope<T>; } catch { body = null; }
  if (!response.ok || body?.success !== true) throw new Error(body?.message || "Không thực hiện được. Thử lại sau.");
  return body.result as T;
}
const base = "/api/admin/catalog-enrichment";
const send = (method: string, url: string, body?: unknown) => call<never>(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });

export const getTaxonomy = (signal?: AbortSignal) => call<{ attributes: TaxonomyAttribute[] }>(`${base}/taxonomy`, { signal });
export const getProductAttributes = (id: number | string, signal?: AbortSignal) => call<ProductAttributes>(`${base}/products/${id}/attributes`, { signal });
export const saveProductAttributes = (id: number | string, attributes: Array<{ attributeCode: string; valueCodes: string[] }>) => send("PUT", `${base}/products/${id}/attributes`, { attributes }) as Promise<ProductAttributes>;
export const acceptAttribute = (id: number | string, code: string) => send("POST", `${base}/products/${id}/attributes/${code}/accept`) as Promise<ProductAttributes>;
export const acceptAllAttributes = (id: number | string) => send("POST", `${base}/products/${id}/attributes/accept-all`) as Promise<ProductAttributes>;
export const enqueueEnrichment = (id: number | string) => send("POST", `${base}/products/${id}/enrichment/enqueue`) as Promise<BatchEnqueue>;
export const getTranslations = (id: number | string, signal?: AbortSignal) => call<ProductTranslations>(`${base}/products/${id}/translations`, { signal });
export const saveTranslation = (id: number | string, lang: "en" | "ja", body: { productName: string; description: string; locked: boolean }) => send("PUT", `${base}/products/${id}/translations/${lang}`, body) as Promise<ProductTranslations>;
export const enqueueTranslation = (id: number | string) => send("POST", `${base}/products/${id}/translations/enqueue`) as Promise<BatchEnqueue>;
export const enqueueAllTranslations = () => send("POST", `${base}/translations/enqueue-all`) as Promise<BatchEnqueue>;

export const listSizeCharts = (signal?: AbortSignal) => call<SizeChartAdmin[]>("/api/admin/size-charts", { signal });
export const createSizeChart = (input: SizeChartInput) => send("POST", "/api/admin/size-charts", input) as Promise<SizeChartAdmin>;
export const updateSizeChart = (id: number, input: SizeChartInput) => send("PUT", `/api/admin/size-charts/${id}`, input) as Promise<SizeChartAdmin>;
export const deleteSizeChart = (id: number) => send("DELETE", `/api/admin/size-charts/${id}`) as Promise<null>;

/** Draft selection: attribute code to chosen value codes. */
export type AttributeDraft = Record<string, string[]>;

export function draftFromAttributes(items: readonly ProductAttributeItem[]): AttributeDraft {
  const draft: AttributeDraft = {};
  for (const item of items) (draft[item.attributeCode] ??= []).push(item.valueCode);
  return draft;
}

/** Single-value attributes replace the selection; multi-value attributes toggle. */
export function toggleDraftValue(draft: AttributeDraft, attribute: Pick<TaxonomyAttribute, "code" | "multiValue">, valueCode: string): AttributeDraft {
  const current = draft[attribute.code] ?? [];
  const next = current.includes(valueCode)
    ? current.filter((v) => v !== valueCode)
    : attribute.multiValue ? [...current, valueCode] : [valueCode];
  return { ...draft, [attribute.code]: next };
}

/** Only attributes whose value set differs from the saved one are sent, so untouched AI values stay AI. */
export function changedAttributes(saved: AttributeDraft, draft: AttributeDraft): Array<{ attributeCode: string; valueCodes: string[] }> {
  const codes = new Set([...Object.keys(saved), ...Object.keys(draft)]);
  const out: Array<{ attributeCode: string; valueCodes: string[] }> = [];
  for (const code of codes) {
    const a = [...(saved[code] ?? [])].sort().join("|");
    const b = [...(draft[code] ?? [])].sort().join("|");
    if (a !== b) out.push({ attributeCode: code, valueCodes: draft[code] ?? [] });
  }
  return out;
}

/** AI confidence as a whole percent for the "AI gợi ý" badge. */
export function aiBadge(items: readonly ProductAttributeItem[], code: string): { percent: number | null } | null {
  const ai = items.filter((i) => i.attributeCode === code && i.source === "AI");
  if (!ai.length) return null;
  const confidences = ai.map((i) => i.confidence).filter((c): c is number => typeof c === "number");
  return { percent: confidences.length ? Math.round(Math.min(...confidences) * 100) : null };
}
