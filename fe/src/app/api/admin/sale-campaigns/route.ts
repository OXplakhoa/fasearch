import type { NextRequest } from "next/server";
import { readBoundedJsonObject } from "@/lib/server/bounded-json";
import { saleAdminUpstream } from "@/lib/server/sale-admin-bff";
import { campaignInfoBody } from "@/lib/server/sale-admin-validation";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const bad = (message: string, status = 400) => Response.json({ success: false, code: status, message, result: null }, { status, headers: { "cache-control": "no-store" } });

const STATES = new Set(["UPCOMING", "LIVE", "ENDED", "OFF", "ARCHIVED"]);

export async function GET(request: NextRequest) {
  const incoming = request.nextUrl.searchParams;
  const query = new URLSearchParams();
  const page = incoming.get("page");
  const size = incoming.get("size");
  const q = incoming.get("q")?.trim();
  const state = incoming.get("state");
  if (page !== null || size !== null || q || state) {
    if (!/^\d{1,6}$/.test(page ?? "0") || !/^(?:[1-9]|[1-9]\d|100)$/.test(size ?? "10") || (q && q.length > 100) || (state && !STATES.has(state))) {
      return bad("Bộ lọc chiến dịch chưa hợp lệ.");
    }
    query.set("page", page ?? "0");
    query.set("size", size ?? "10");
    if (q) query.set("q", q);
    if (state) query.set("state", state);
  }
  const suffix = query.size ? `?${query}` : "";
  return saleAdminUpstream(request, `/api/v1/admin/sale-campaigns${suffix}`, "GET");
}

export async function POST(request: NextRequest) {
  const parsed = await readBoundedJsonObject(request, 16 * 1024);
  if (!parsed.ok) return bad(parsed.reason === "TOO_LARGE" ? "Dữ liệu gửi lên vượt quá giới hạn." : "Chưa thực hiện được. Kiểm tra lại thông tin rồi thử lại.", parsed.reason === "TOO_LARGE" ? 413 : 400);
  const body = campaignInfoBody(parsed.body);
  if (!body) return bad("Thông tin chiến dịch chưa hợp lệ.");
  return saleAdminUpstream(request, "/api/v1/admin/sale-campaigns", "POST", body);
}
