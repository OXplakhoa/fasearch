import type { NextRequest } from "next/server";
import { authCookie, authError, clientIpHeader, requestAborted, requireJsonPost } from "@/lib/server/customer-auth";
import { authBackendUrl } from "@/lib/server/be-upstream";
import { DEMO_READ_ONLY_CODE, DEMO_READ_ONLY_MESSAGE, isDemoReadOnlyPayload } from "@/lib/demo-guard";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const guard = requireJsonPost(request);
  if (guard) return guard;
  const token = authCookie(request);
  if (!token) return authError("Cần đăng nhập để gửi lại email xác thực.", 401, "AUTH_REQUIRED");
  try {
    const response = await fetch(`${authBackendUrl()}/api/v1/auth/email/verification-request`, {
      method: "POST",
      cache: "no-store",
      headers: { accept: "application/json", ...clientIpHeader(request), authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: "{}",
      signal: request.signal,
    });
    let payload: { code?: unknown; errorCode?: unknown; message?: string } | null = null;
    try { payload = (await response.json()) as { code?: unknown; errorCode?: unknown; message?: string }; } catch { /* non-json */ }
    const message = payload?.message;
    if (request.signal.aborted) return requestAborted();
    if (isDemoReadOnlyPayload(response.status, payload)) {
      return authError(DEMO_READ_ONLY_MESSAGE, 403, DEMO_READ_ONLY_CODE);
    }
    if (response.status === 401 || response.status === 403) {
      return authError("Phiên đăng nhập đã hết. Đăng nhập lại để tiếp tục.", 401, "SESSION_EXPIRED");
    }
    if (response.status === 429) {
      return authError("Bạn thao tác quá nhiều lần. Chờ ít phút rồi thử lại.", 429, "RATE_LIMITED");
    }
    if (!response.ok) {
      return authError(message || "Gửi email xác thực chưa thành công. Thử lại sau.", response.status || 502, "VERIFY_REQUEST_FAILED");
    }
    return Response.json(
      { success: true, message: message || "Email xác thực đã được gửi. Kiểm tra hộp thư (kể cả thư rác)." },
      { headers: { "cache-control": "no-store" } },
    );
  } catch {
    if (request.signal.aborted) return requestAborted();
    return authError("Mạng đang chập chờn. Thử lại nhé.", 503, "AUTH_UNAVAILABLE");
  }
}
