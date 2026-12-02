import type { NextRequest } from "next/server";
import { readBoundedJsonObject } from "@/lib/server/bounded-json";
import { requireJsonPost, authCookie } from "@/lib/server/customer-auth";
import { adminIdentity, BE } from "@/lib/server/admin-bff";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string; action: string }> };

const fail = (message: string, status: number) => Response.json({ success: false, code: status, message, result: null }, { status, headers: { "cache-control": "no-store" } });

async function forward(request: NextRequest, context: Context, method: "PUT" | "PATCH" | "DELETE") {
  const { id, action } = await context.params;
  const allowed = (action === "reply" && (method === "PUT" || method === "DELETE")) || (action === "visibility" && method === "PATCH");
  if (!/^[1-9]\d{0,15}$/.test(id) || !allowed) return fail("Đường dẫn không hợp lệ.", 400);
  const rejected = requireJsonPost(request);
  if (rejected) return rejected;
  const who = await adminIdentity(request);
  if ("response" in who) return who.response;
  const token = authCookie(request);
  if (!token) return fail("Thiếu phiên quản trị.", 401);
  let body: string | undefined;
  if (method !== "DELETE") {
    const parsed = await readBoundedJsonObject(request, 4 * 1024);
    if (!parsed.ok) return fail("Nội dung không hợp lệ hoặc quá lớn.", parsed.reason === "TOO_LARGE" ? 413 : 400);
    body = JSON.stringify(parsed.body);
  }
  try {
    const upstream = await fetch(`${BE}/api/v1/admin/reviews/${id}/${action}`, {
      method,
      headers: { accept: "application/json", authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/json" } : {}) },
      body,
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(12000)]),
    });
    return new Response(upstream.body, { status: upstream.status, headers: { "cache-control": "no-store", "content-type": upstream.headers.get("content-type") ?? "application/json" } });
  } catch {
    return fail("Không kết nối được máy chủ.", 503);
  }
}

export const PUT = (request: NextRequest, context: Context) => forward(request, context, "PUT");
export const PATCH = (request: NextRequest, context: Context) => forward(request, context, "PATCH");
export const DELETE = (request: NextRequest, context: Context) => forward(request, context, "DELETE");
