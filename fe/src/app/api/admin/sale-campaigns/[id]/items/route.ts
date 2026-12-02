import type { NextRequest } from "next/server";
import { readBoundedJsonObject } from "@/lib/server/bounded-json";
import { saleAdminUpstream, saleId } from "@/lib/server/sale-admin-bff";
import { campaignItemsBody } from "@/lib/server/sale-admin-validation";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const bad = (message: string, status = 400) => Response.json({ success: false, code: status, message, result: null }, { status, headers: { "cache-control": "no-store" } });
type Context = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Context) {
  const id = saleId((await params).id);
  return id ? saleAdminUpstream(request, `/api/v1/admin/sale-campaigns/${id}/items`, "GET") : bad("Mã chiến dịch chưa hợp lệ.");
}

export async function PUT(request: NextRequest, { params }: Context) {
  const id = saleId((await params).id);
  if (!id) return bad("Mã chiến dịch chưa hợp lệ.");
  const parsed = await readBoundedJsonObject(request, 64 * 1024);
  if (!parsed.ok) return bad(parsed.reason === "TOO_LARGE" ? "Dữ liệu gửi lên vượt quá giới hạn." : "Chưa thực hiện được. Kiểm tra lại thông tin rồi thử lại.", parsed.reason === "TOO_LARGE" ? 413 : 400);
  const body = campaignItemsBody(parsed.body);
  if (!body) return bad("Danh sách sản phẩm chưa hợp lệ.");
  return saleAdminUpstream(request, `/api/v1/admin/sale-campaigns/${id}/items`, "PUT", body);
}
