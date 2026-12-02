import type { NextRequest } from "next/server";
import { adminIdentity } from "@/lib/server/admin-bff";
import { authCookie, requireJsonPost } from "@/lib/server/customer-auth";
import { DEMO_READ_ONLY_CODE, DEMO_READ_ONLY_MESSAGE, isDemoReadOnlyPayload } from "@/lib/demo-guard";

const noStore = { "cache-control": "no-store" };

function fail(status: number, code: number | string, message: string): Response {
  return Response.json({ success: false, code, message, result: null }, { status, headers: noStore });
}

/** BE 400 messages are written for staff (quota below sold, duplicate slug...), so they pass through. */
async function refusal(upstream: Response): Promise<Response> {
  let payload: { code?: unknown; errorCode?: unknown; message?: unknown } | null = null;
  try { payload = await upstream.json(); } catch { /* status-only fallback */ }
  if (isDemoReadOnlyPayload(upstream.status, payload)) return fail(403, DEMO_READ_ONLY_CODE, DEMO_READ_ONLY_MESSAGE);
  const code = typeof payload?.code === "number" ? payload.code : upstream.status;
  const text = typeof payload?.message === "string" && payload.message.length <= 300 ? payload.message : "";
  const message = upstream.status === 400 && text ? text
    : upstream.status === 401 ? "Vui lòng đăng nhập lại."
      : upstream.status === 403 ? "Bạn không có quyền thực hiện thao tác này."
        : upstream.status === 404 ? "Không tìm thấy chiến dịch."
          : upstream.status >= 500 ? "Dịch vụ đang bận. Thử lại sau."
            : "Chưa thực hiện được. Kiểm tra lại thông tin rồi thử lại.";
  return fail(upstream.status, code, message);
}

export function saleId(raw: string): number | null {
  if (!/^[1-9]\d{0,14}$/.test(raw)) return null;
  return Number(raw);
}

export async function saleAdminUpstream(request: NextRequest, path: string, method: "GET" | "POST" | "PUT" | "DELETE", body?: unknown): Promise<Response> {
  if (method !== "GET") {
    const guard = requireJsonPost(request);
    if (guard) return new Response(guard.body, { status: guard.status, headers: { ...Object.fromEntries(guard.headers), ...noStore } });
  }
  const who = await adminIdentity(request);
  if ("response" in who) return who.response;
  const token = authCookie(request);
  if (!token) return fail(401, 401, "Thiếu phiên quản trị.");
  const raw = process.env.FASEARCH_BACKEND_URL;
  if (!raw) return fail(503, 503, "Máy chủ chưa cấu hình upstream.");
  try {
    const upstream = await fetch(`${raw.replace(/\/+$/, "")}${path}`, {
      method,
      headers: { accept: "application/json", authorization: `Bearer ${token}`, ...(body !== undefined ? { "content-type": "application/json" } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(12000)]),
    });
    if (!upstream.ok) return refusal(upstream);
    const headers = new Headers(noStore);
    const type = upstream.headers.get("content-type");
    if (type) headers.set("content-type", type);
    return new Response(upstream.body, { status: upstream.status, headers });
  } catch {
    return fail(503, 503, "Không kết nối được máy chủ chiến dịch.");
  }
}
