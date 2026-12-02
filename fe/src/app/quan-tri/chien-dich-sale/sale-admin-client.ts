import { normalizeAdminCampaign, normalizeAdminItem, type AdminSaleCampaign, type AdminSaleItem, type CampaignForm, ictToIso } from "./sale-admin.ts";

export class SaleAdminError extends Error {
  status: number;
  constructor(message: string, status: number) { super(message); this.name = "SaleAdminError"; this.status = status; }
}

async function call(path: string, method = "GET", body?: unknown): Promise<unknown> {
  const response = await fetch(path, {
    method, cache: "no-store",
    ...(body === undefined ? (method === "DELETE" ? { headers: { "content-type": "application/json" } } : {}) : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
  });
  let envelope: { success?: boolean; message?: string; result?: unknown } | null = null;
  try { envelope = await response.json(); } catch { /* non-JSON */ }
  if (!response.ok || envelope?.success !== true || envelope.result === undefined) {
    throw new SaleAdminError(envelope?.message || "Không kết nối được máy chủ.", response.status || 502);
  }
  return envelope.result;
}

function campaign(raw: unknown): AdminSaleCampaign {
  const c = normalizeAdminCampaign(raw);
  if (!c) throw new SaleAdminError("Phản hồi chiến dịch không đúng định dạng.", 502);
  return c;
}

export async function listSaleCampaigns(): Promise<AdminSaleCampaign[]> {
  const raw = await call("/api/admin/sale-campaigns");
  if (!Array.isArray(raw)) throw new SaleAdminError("Phản hồi chiến dịch không đúng định dạng.", 502);
  return raw.map(campaign);
}

export type SaleCampaignQuery = { page: number; size: number; q: string; state: string };

export async function listSaleCampaignPage(query: SaleCampaignQuery): Promise<{ rows: AdminSaleCampaign[]; total: number; pages: number }> {
  const params = new URLSearchParams({ page: String(query.page), size: String(query.size) });
  if (query.q) params.set("q", query.q);
  if (query.state) params.set("state", query.state);
  const raw = await call(`/api/admin/sale-campaigns?${params}`);
  const o = raw && typeof raw === "object" ? raw as { content?: unknown; totalElements?: unknown; totalPages?: unknown } : null;
  if (!o || !Array.isArray(o.content) || typeof o.totalElements !== "number") throw new SaleAdminError("Phản hồi chiến dịch không đúng định dạng.", 502);
  return { rows: o.content.map(campaign), total: o.totalElements, pages: typeof o.totalPages === "number" ? o.totalPages : 1 };
}

export async function listSaleItems(id: number): Promise<AdminSaleItem[]> {
  const raw = await call(`/api/admin/sale-campaigns/${id}/items`);
  if (!Array.isArray(raw)) throw new SaleAdminError("Phản hồi sản phẩm không đúng định dạng.", 502);
  return raw.flatMap((r) => { const i = normalizeAdminItem(r); return i ? [i] : []; });
}

export function campaignBody(f: CampaignForm, extra?: { description: string | null; descriptionEn: string | null }) {
  return {
    slug: f.slug, name: f.name.trim(), nameEn: f.nameEn.trim(),
    startsAt: ictToIso(f.startsAt), endsAt: ictToIso(f.endsAt), active: f.active,
    ...(extra?.description ? { description: extra.description } : {}),
    ...(extra?.descriptionEn ? { descriptionEn: extra.descriptionEn } : {}),
  };
}

export async function createSaleCampaign(body: unknown): Promise<AdminSaleCampaign> { return campaign(await call("/api/admin/sale-campaigns", "POST", body)); }
export async function updateSaleCampaign(id: number, body: unknown): Promise<AdminSaleCampaign> { return campaign(await call(`/api/admin/sale-campaigns/${id}`, "PUT", body)); }
export async function saveSaleItems(id: number, body: unknown): Promise<AdminSaleCampaign> { return campaign(await call(`/api/admin/sale-campaigns/${id}/items`, "PUT", body)); }
export async function deleteSaleCampaign(id: number): Promise<void> { await call(`/api/admin/sale-campaigns/${id}`, "DELETE"); }
