import type { NextRequest } from "next/server";
import { authCookie, authError, fetchMyInfo, readJsonObject, requireJsonPost } from "@/lib/server/customer-auth";
import { BE } from "@/lib/server/admin-bff";

function outHeaders(upstream: Response): Headers {
  const h = new Headers({ "cache-control": "no-store" });
  const ct = upstream.headers.get("content-type");
  if (ct) h.set("content-type", ct);
  const retry = upstream.headers.get("retry-after");
  if (retry) h.set("retry-after", retry);
  return h;
}

async function adminCtx(request: NextRequest): Promise<{ token: string } | { response: Response }> {
  const token = authCookie(request);
  if (!token) {
    return { response: authError("Thiếu phiên quản trị.", 401, "AUTH_REQUIRED") };
  }
  try {
    const { response, payload } = await fetchMyInfo(token, request.signal);
    if (response.status >= 500) {
      const retry = response.headers.get("retry-after");
      if (response.status === 503 && retry) {
        return { response: Response.json(
          { success: false, code: 503, errorCode: "RESTORE_MAINTENANCE" },
          { status: 503, headers: { "cache-control": "no-store", "retry-after": retry } },
        ) };
      }
      return { response: authError("Không xác minh được phiên quản trị.", 503, "SYSTEM_UNAVAILABLE") };
    }
    if (response.status === 401) {
      return { response: authError("Phiên quản trị đã hết hạn.", 401, "AUTH_REQUIRED") };
    }
    if (!response.ok || payload?.result?.role !== "SYSTEM_ADMIN" || payload.result.status !== "ACTIVE") {
      return { response: authError("Chỉ Quản trị hệ thống được truy cập mục này.", 403, "ADMIN_REQUIRED") };
    }
    return { token };
  } catch {
    return { response: authError("Không xác minh được phiên quản trị.", 503, "SYSTEM_UNAVAILABLE") };
  }
}

async function forwardJson(
  request: NextRequest,
  path: string,
  method: "GET" | "POST" | "DELETE",
  timeoutMs: number,
  body?: unknown,
  idempotencyKey?: string,
): Promise<Response> {
  const ctx = await adminCtx(request);
  if ("response" in ctx) return ctx.response;
  try {
    const upstream = await fetch(`${BE}${path}`, {
      method,
      headers: {
        accept: "application/json",
        authorization: `Bearer ${ctx.token}`,
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
        ...(idempotencyKey ? { "idempotency-key": idempotencyKey } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(timeoutMs)]),
    });
    return new Response(upstream.body, { status: upstream.status, headers: outHeaders(upstream) });
  } catch {
    return authError("Không kết nối được máy chủ quản trị hệ thống.", 503, "SYSTEM_UNAVAILABLE");
  }
}

export function parseBackupId(raw: string): number | null {
  if (!/^[1-9]\d{0,15}$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

export function systemHealthGet(request: NextRequest): Promise<Response> {
  return forwardJson(request, "/api/v1/admin/system/health", "GET", 10000);
}

export function systemBackupsList(request: NextRequest): Promise<Response> {
  return forwardJson(request, "/api/v1/admin/system/backups", "GET", 12000);
}

function isOperationKey(value: string | null): value is string {
  return value !== null && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
}

export async function systemRestoreStatus(request: NextRequest): Promise<Response> {
  const key = request.headers.get("x-restore-status-key");
  if (key !== null) {
    if (!isOperationKey(key)) {
      return authError("Mã tác vụ không hợp lệ.", 400, "INVALID_REQUEST");
    }
    try {
      const upstream = await fetch(`${BE}/api/v1/admin/system/backups/restore-progress`, {
        headers: { accept: "application/json", "x-restore-status-key": key },
        cache: "no-store",
        redirect: "manual",
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(10000)]),
      });
      return new Response(upstream.body, { status: upstream.status, headers: outHeaders(upstream) });
    } catch {
      return authError("Không kết nối được máy chủ quản trị hệ thống.", 503, "SYSTEM_UNAVAILABLE");
    }
  }
  const id = request.nextUrl.searchParams.get("operationId");
  if (!isOperationKey(id)) {
    return Promise.resolve(authError("Mã tác vụ không hợp lệ.", 400, "INVALID_REQUEST"));
  }
  return forwardJson(request, `/api/v1/admin/system/backups/restore-status?operationId=${id}`, "GET", 10000);
}

export function systemBackupStatus(request: NextRequest, id: number): Promise<Response> {
  return forwardJson(request, `/api/v1/admin/system/backups/${id}`, "GET", 10000);
}

export async function systemBackupCreate(request: NextRequest): Promise<Response> {
  const origin = request.headers.get("origin");
  const expected = process.env.FASEARCH_AUTH_PILOT_ORIGIN?.replace(/\/+$/, "");
  if (expected && (!origin || origin.replace(/\/+$/, "") !== expected)) {
    return authError("Yêu cầu không hợp lệ. Tải lại trang rồi thử lại.", 403, "BAD_ORIGIN");
  }
  const key = request.headers.get("idempotency-key");
  if (!isOperationKey(key)) {
    return authError("Mã tác vụ không hợp lệ.", 400, "INVALID_REQUEST");
  }
  return forwardJson(request, "/api/v1/admin/system/backups", "POST", 15000, undefined, key);
}

export async function systemBackupDownload(request: NextRequest, id: number): Promise<Response> {
  const ctx = await adminCtx(request);
  if ("response" in ctx) return ctx.response;
  try {
    const upstream = await fetch(`${BE}/api/v1/admin/system/backups/${id}/download`, {
      method: "GET",
      headers: { accept: "application/octet-stream, application/json", authorization: `Bearer ${ctx.token}` },
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(120000)]),
    });
    const h = outHeaders(upstream);
    const disp = upstream.headers.get("content-disposition");
    if (disp) h.set("content-disposition", disp);
    const len = upstream.headers.get("content-length");
    if (len) h.set("content-length", len);
    h.set("x-content-type-options", "nosniff");
    return new Response(upstream.body, { status: upstream.status, headers: h });
  } catch {
    return authError("Không kết nối được máy chủ sao lưu.", 503, "SYSTEM_UNAVAILABLE");
  }
}

export async function systemBackupRestore(request: NextRequest, id: number): Promise<Response> {
  const guard = requireJsonPost(request);
  if (guard) return guard;
  const key = request.headers.get("idempotency-key");
  if (!isOperationKey(key)) {
    return authError("Mã tác vụ không hợp lệ.", 400, "INVALID_REQUEST");
  }
  const parsed = await readJsonObject(request);
  if (!parsed.ok) return parsed.response;
  const password = typeof parsed.body.password === "string" ? parsed.body.password : "";
  const confirmText = typeof parsed.body.confirmText === "string" ? parsed.body.confirmText.trim() : "";
  if (!password.trim()) {
    return authError("Vui lòng nhập mật khẩu quản trị viên.", 400, "INVALID_PASSWORD");
  }
  if (confirmText !== "RESTORE") {
    return authError("Vui lòng nhập chính xác RESTORE để xác nhận.", 400, "INVALID_CONFIRM");
  }
  return forwardJson(request, `/api/v1/admin/system/backups/${id}/restore`, "POST", 30000, { password, confirmText }, key);
}

export async function systemBackupDelete(request: NextRequest, id: number): Promise<Response> {
  const origin = request.headers.get("origin");
  const expected = process.env.FASEARCH_AUTH_PILOT_ORIGIN?.replace(/\/+$/, "");
  if (expected && (!origin || origin.replace(/\/+$/, "") !== expected)) {
    return authError("Yêu cầu không hợp lệ. Tải lại trang rồi thử lại.", 403, "BAD_ORIGIN");
  }
  return forwardJson(request, `/api/v1/admin/system/backups/${id}`, "DELETE", 15000);
}
