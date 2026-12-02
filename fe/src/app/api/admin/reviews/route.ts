import type { NextRequest } from "next/server";
import { adminRead } from "@/lib/server/admin-bff";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const incoming = request.nextUrl.searchParams;
  const page = incoming.get("page") ?? "0";
  const size = incoming.get("size") ?? "20";
  const hidden = incoming.get("hidden");
  const productId = incoming.get("productId");
  if (!/^\d{1,6}$/.test(page) || !/^(?:[1-9]|[1-9]\d|100)$/.test(size) || (hidden && hidden !== "true" && hidden !== "false") || (productId && !/^[1-9]\d{0,15}$/.test(productId))) {
    return Response.json({ success: false, code: 400, message: "Bộ lọc đánh giá chưa hợp lệ.", result: null }, { status: 400, headers: { "cache-control": "no-store" } });
  }
  const query = new URLSearchParams({ page, size });
  if (hidden) query.set("hidden", hidden);
  if (productId) query.set("productId", productId);
  return adminRead(request, `/api/v1/admin/reviews?${query}`);
}
