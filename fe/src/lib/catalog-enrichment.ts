import { ATTR_TOKEN, type ProductSpec } from "./customer-catalog.ts";

/** Storefront side of catalog enrichment: attribute facets, size chart and size advice. */
export type AttributeFacetValue = { valueCode: string; valueLabel: string; count: number };
export type AttributeFacet = { attributeCode: string; attributeLabel: string; multiValue: boolean; values: AttributeFacetValue[] };

export type SizeChartRow = {
  sizeLabel: string;
  chestCm?: number | null; waistCm?: number | null; hipCm?: number | null; lengthCm?: number | null;
  shoulderCm?: number | null; sleeveCm?: number | null; inseamCm?: number | null;
};
export type SizeChart = { title: string | null; unit: string; note: string | null; rows: SizeChartRow[] };
export type SizeAdvice = { hasChart: boolean; suggestedSize: string | null };

export const MEASUREMENTS = [
  ["chestCm", "Vòng ngực"], ["waistCm", "Vòng eo"], ["hipCm", "Vòng mông"], ["lengthCm", "Dài áo"],
  ["shoulderCm", "Ngang vai"], ["sleeveCm", "Dài tay"], ["inseamCm", "Dài ống"],
] as const;

/** Measurement columns that have a value in at least one row, so empty columns never render. */
export function usedMeasurements(rows: readonly SizeChartRow[]) {
  return MEASUREMENTS.filter(([key]) => rows.some((row) => row[key] !== null && row[key] !== undefined));
}

/** `color:black` tokens for one URL; malformed tokens are dropped. */
export function parseAttrTokens(values: readonly string[]): string[] {
  return [...new Set(values.filter((token) => ATTR_TOKEN.test(token)))].sort();
}

export function toggleAttrToken(tokens: readonly string[], token: string): string[] {
  return tokens.includes(token) ? tokens.filter((t) => t !== token) : parseAttrTokens([...tokens, token]);
}

type Envelope<T> = { success?: boolean; result?: T };

async function getResult<T>(url: string, signal?: AbortSignal): Promise<T | null> {
  try {
    const response = await fetch(url, { cache: "no-store", signal, headers: { accept: "application/json" } });
    const body = (await response.json()) as Envelope<T>;
    return response.ok && body.success ? body.result ?? null : null;
  } catch {
    return null;
  }
}

export async function fetchAttributeFacets(
  query: { categoryId?: number | null; brand?: string; keyword?: string },
  signal?: AbortSignal,
): Promise<AttributeFacet[]> {
  const params = new URLSearchParams();
  if (query.categoryId != null) params.set("categoryId", String(query.categoryId));
  if (query.brand) params.set("brand", query.brand);
  if (query.keyword?.trim()) params.set("keyword", query.keyword.trim());
  return (await getResult<AttributeFacet[]>(`/api/catalog/attribute-facets?${params}`, signal)) ?? [];
}

export function fetchSizeChart(id: string | number, signal?: AbortSignal): Promise<SizeChart | null> {
  return getResult<SizeChart>(`/api/catalog/products/${encodeURIComponent(String(id))}/size-chart`, signal);
}

export async function fetchSizeAdvice(
  id: string | number,
  body: { heightCm: number; weightKg: number; chestCm?: number; waistCm?: number },
  signal?: AbortSignal,
): Promise<SizeAdvice | null> {
  try {
    const response = await fetch(`/api/catalog/products/${encodeURIComponent(String(id))}/size-advice`, {
      method: "POST", cache: "no-store", signal,
      headers: { accept: "application/json", "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const payload = (await response.json()) as Envelope<SizeAdvice>;
    return response.ok && payload.success ? payload.result ?? null : null;
  } catch {
    return null;
  }
}

/** Groups the catalog spec list by attribute so multi-value attributes read on one row. */
export function specGroups(attributes: readonly ProductSpec[] | undefined): Array<[string, string, string]> {
  const groups = new Map<string, { label: string; values: string[] }>();
  for (const a of attributes ?? []) {
    const group = groups.get(a.attributeCode) ?? { label: a.attributeLabel, values: [] };
    group.values.push(a.valueLabel);
    groups.set(a.attributeCode, group);
  }
  return [...groups].map(([code, g]) => [code, g.label, g.values.join(", ")]);
}

