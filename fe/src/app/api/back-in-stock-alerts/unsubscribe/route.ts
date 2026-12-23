import type { NextRequest } from "next/server";
import { readBoundedJsonObject } from "@/lib/server/bounded-json";
import { requireJsonPost } from "@/lib/server/customer-auth";
import { forwardBackInStock } from "@/lib/server/back-in-stock-bff";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const rejected = requireJsonPost(request);
  if (rejected) return rejected;
  const parsed = await readBoundedJsonObject(request, 1024);
  if (!parsed.ok) {
    return Response.json(
      { success: false, code: 400, message: "Liên kết hủy đăng ký không hợp lệ.", result: null },
      { status: 400, headers: { "cache-control": "no-store" } },
    );
  }
  const token = typeof parsed.body.token === "string" ? parsed.body.token.trim() : "";
  if (!token) {
    return Response.json(
      { success: false, code: 400, message: "Liên kết hủy đăng ký không hợp lệ.", result: null },
      { status: 400, headers: { "cache-control": "no-store" } },
    );
  }
  return forwardBackInStock(request, "/api/v1/back-in-stock-alerts/unsubscribe", {
    method: "POST",
    body: { token },
  });
}
