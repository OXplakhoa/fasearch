import "server-only";
import type { NextRequest } from "next/server";
import { resolveCatalogImage } from "@/lib/catalog-upstream";
import { authCookie, clientIpHeader } from "@/lib/server/customer-auth";

const BE = process.env.FASEARCH_BACKEND_URL?.replace(/\/+$/, "") || "http://127.0.0.1:18126";

function normalizeItem(raw: Record<string, unknown>): Record<string, unknown> {
  return {
    ...raw,
    imageUrl: resolveCatalogImage(raw.imageUrl),
  };
}

export async function forwardBackInStock(
  request: NextRequest,
  path: string,
  init: { method: "GET" | "POST" | "DELETE"; body?: unknown; requireAuth?: boolean },
): Promise<Response> {
  const token = authCookie(request);
  if (init.requireAuth && !token) {
    return Response.json(
      { success: false, code: 401, message: "Cần đăng nhập để xem thông báo có hàng.", result: null },
      { status: 401, headers: { "cache-control": "no-store" } },
    );
  }
  const headers: Record<string, string> = {
    accept: "application/json",
    ...clientIpHeader(request),
  };
  if (token) headers.authorization = `Bearer ${token}`;
  if (init.body !== undefined) headers["content-type"] = "application/json";

  try {
    const upstream = await fetch(`${BE}${path}`, {
      method: init.method,
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: "no-store",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(12000)]),
    });
    let payload: { success?: boolean; code?: unknown; message?: string; result?: unknown } | null = null;
    try {
      payload = (await upstream.json()) as { success?: boolean; code?: unknown; message?: string; result?: unknown };
    } catch {
      /* non-json */
    }
    if (!upstream.ok || payload?.success !== true) {
      return Response.json(
        {
          success: false,
          code: payload?.code ?? upstream.status,
          message: payload?.message || "Không xử lý được thông báo có hàng.",
          result: null,
        },
        { status: upstream.status || 502, headers: { "cache-control": "no-store" } },
      );
    }
    let result = payload.result;
    if (Array.isArray(result)) {
      result = result.map((entry) => (entry && typeof entry === "object" ? normalizeItem(entry as Record<string, unknown>) : entry));
    } else if (result && typeof result === "object") {
      result = normalizeItem(result as Record<string, unknown>);
    }
    return Response.json(
      { ...payload, result },
      { status: upstream.status, headers: { "cache-control": "no-store" } },
    );
  } catch {
    return Response.json(
      { success: false, code: 503, message: "Mạng đang chập chờn. Thử lại nhé.", result: null },
      { status: 503, headers: { "cache-control": "no-store" } },
    );
  }
}
