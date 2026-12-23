import type { NextRequest } from "next/server";
import { authCookie } from "@/lib/server/customer-auth";
import { BE } from "@/lib/server/admin-bff";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const token = authCookie(request);
  if (!token) {
    return Response.json(
      { success: false, code: 401, message: "Vui lòng đăng nhập để tải ảnh.", result: null },
      { status: 401, headers: { "cache-control": "no-store" } },
    );
  }
  const contentType = request.headers.get("content-type");
  if (!contentType || !contentType.toLowerCase().includes("multipart/form-data")) {
    return Response.json(
      { success: false, code: 400, message: "Yêu cầu phải là multipart/form-data.", result: null },
      { status: 400, headers: { "cache-control": "no-store" } },
    );
  }
  try {
    const body = await request.arrayBuffer();
    const upstream = await fetch(`${BE}/api/v1/sourcing/images`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, accept: "application/json", "content-type": contentType },
      body,
      cache: "no-store",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(30000)]),
    });
    const out = new Headers({ "cache-control": "no-store" });
    const type = upstream.headers.get("content-type");
    if (type) out.set("content-type", type);
    return new Response(upstream.body, { status: upstream.status, headers: out });
  } catch {
    return Response.json(
      { success: false, code: 503, message: "Không tải được ảnh lên máy chủ.", result: null },
      { status: 503, headers: { "cache-control": "no-store" } },
    );
  }
}
