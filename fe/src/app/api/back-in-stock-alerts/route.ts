import type { NextRequest } from "next/server";
import { readBoundedJsonObject } from "@/lib/server/bounded-json";
import { requireJsonPost } from "@/lib/server/customer-auth";
import { forwardBackInStock } from "@/lib/server/back-in-stock-bff";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const rawProductId = request.nextUrl.searchParams.get("productId");
  let query = "";
  if (rawProductId !== null) {
    if (!/^[1-9]\d*$/.test(rawProductId)) {
      return Response.json(
        { success: false, code: 400, message: "Mã sản phẩm không hợp lệ.", result: null },
        { status: 400, headers: { "cache-control": "no-store" } },
      );
    }
    query = `?productId=${rawProductId}`;
  }
  return forwardBackInStock(request, `/api/v1/back-in-stock-alerts${query}`, {
    method: "GET",
    requireAuth: true,
  });
}

export async function POST(request: NextRequest) {
  const rejected = requireJsonPost(request);
  if (rejected) return rejected;
  const parsed = await readBoundedJsonObject(request, 1024);
  if (!parsed.ok) {
    return Response.json(
      { success: false, code: parsed.reason === "TOO_LARGE" ? 413 : 400, message: "Dữ liệu không hợp lệ.", result: null },
      { status: parsed.reason === "TOO_LARGE" ? 413 : 400, headers: { "cache-control": "no-store" } },
    );
  }
  const skuId = parsed.body.skuId;
  if (typeof skuId !== "number" || !Number.isInteger(skuId) || skuId <= 0) {
    return Response.json(
      { success: false, code: 400, message: "Mã biến thể không hợp lệ.", result: null },
      { status: 400, headers: { "cache-control": "no-store" } },
    );
  }
  const email = typeof parsed.body.email === "string" ? parsed.body.email.trim() : undefined;
  return forwardBackInStock(request, "/api/v1/back-in-stock-alerts", {
    method: "POST",
    body: email !== undefined ? { skuId, email } : { skuId },
  });
}
