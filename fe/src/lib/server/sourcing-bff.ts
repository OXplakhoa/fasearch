import type { NextRequest } from "next/server";
import { authCookie, requireJsonPost } from "@/lib/server/customer-auth";
import { adminIdentity, BE } from "@/lib/server/admin-bff";
import { readBoundedJsonObject } from "@/lib/server/bounded-json";

const bad = (message: string, status: number, code: string | number = "SOURCING_ERROR") =>
  Response.json({ success: false, code, message, result: null }, { status, headers: { "cache-control": "no-store" } });

export function positiveId(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

export async function forwardCustomerSourcing(
  request: NextRequest,
  path: string,
  method: "GET" | "POST",
): Promise<Response> {
  let body: unknown = undefined;
  if (method === "POST") {
    const guard = requireJsonPost(request);
    if (guard) return new Response(guard.body, { status: guard.status, headers: { "cache-control": "no-store" } });
    const parsed = await readBoundedJsonObject(request, 32 * 1024);
    if (!parsed.ok) {
      return bad(
        parsed.reason === "TOO_LARGE" ? "Dữ liệu gửi lên vượt quá giới hạn." : "Dữ liệu chưa hợp lệ.",
        parsed.reason === "TOO_LARGE" ? 413 : 400,
        parsed.reason,
      );
    }
    body = parsed.body;
  }
  const token = authCookie(request);
  if (!token) return bad("Vui lòng đăng nhập để tiếp tục.", 401, "UNAUTHENTICATED");

  try {
    const headers: Record<string, string> = { accept: "application/json", authorization: `Bearer ${token}` };
    if (body !== undefined) headers["content-type"] = "application/json";
    const upstream = await fetch(`${BE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(20000)]),
    });
    const out = new Headers({ "cache-control": "no-store" });
    const type = upstream.headers.get("content-type");
    if (type) out.set("content-type", type);
    return new Response(upstream.status === 204 ? null : upstream.body, { status: upstream.status, headers: out });
  } catch {
    return bad("Không kết nối được dịch vụ tìm hàng.", 503, 503);
  }
}

export async function forwardAdminSourcing(
  request: NextRequest,
  path: string,
  method: "GET" | "POST" | "PUT",
): Promise<Response> {
  if (method === "POST" || method === "PUT") {
    const guard = requireJsonPost(request);
    if (guard) return new Response(guard.body, { status: guard.status, headers: { "cache-control": "no-store" } });
  }
  const who = await adminIdentity(request);
  if ("response" in who) return who.response;
  const token = authCookie(request);
  if (!token) return bad("Thiếu phiên quản trị.", 401, "UNAUTHENTICATED");

  let body: unknown = undefined;
  if (method === "POST" || method === "PUT") {
    const parsed = await readBoundedJsonObject(request, 32 * 1024);
    if (!parsed.ok) {
      return bad(
        parsed.reason === "TOO_LARGE" ? "Dữ liệu gửi lên vượt quá giới hạn." : "Dữ liệu chưa hợp lệ.",
        parsed.reason === "TOO_LARGE" ? 413 : 400,
        parsed.reason,
      );
    }
    body = parsed.body;
  }

  try {
    const headers: Record<string, string> = { accept: "application/json", authorization: `Bearer ${token}` };
    if (body !== undefined) headers["content-type"] = "application/json";
    const upstream = await fetch(`${BE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(20000)]),
    });
    const out = new Headers({ "cache-control": "no-store" });
    const type = upstream.headers.get("content-type");
    if (type) out.set("content-type", type);
    return new Response(upstream.status === 204 ? null : upstream.body, { status: upstream.status, headers: out });
  } catch {
    return bad("Không kết nối được dịch vụ tìm hàng.", 503, 503);
  }
}
