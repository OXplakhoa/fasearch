import { NextResponse, type NextRequest } from "next/server";
import { authError, clientIpHeader, readJsonObject, requestAborted, requireJsonPost } from "@/lib/server/customer-auth";
import { authBackendUrl } from "@/lib/server/be-upstream";
import { RESET_TICKET_COOKIE, RESET_TICKET_IN_COOKIE, resetTicketCookieOptions } from "@/lib/server/reset-ticket";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const guard = requireJsonPost(request);
  if (guard) return guard;
  const parsed = await readJsonObject(request);
  if (!parsed.ok) return parsed.response;
  const email = typeof parsed.body.email === "string" ? parsed.body.email.trim() : "";
  const code = typeof parsed.body.code === "string" ? parsed.body.code.trim() : "";
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return authError("Nhập địa chỉ email đúng định dạng.", 400, "INVALID_REQUEST");
  }
  if (!/^\d{6}$/.test(code)) {
    return authError("Nhập đủ 6 chữ số.", 400, "INVALID_REQUEST");
  }
  try {
    const response = await fetch(`${authBackendUrl()}/api/v1/auth/password/otp/verify`, {
      method: "POST",
      cache: "no-store",
      headers: { accept: "application/json", ...clientIpHeader(request), "content-type": "application/json" },
      body: JSON.stringify({ email, code }),
      signal: request.signal,
    });
    let payload: { result?: { resetTicket?: unknown; expiresInSeconds?: unknown } } | null = null;
    try {
      payload = (await response.json()) as { result?: { resetTicket?: unknown; expiresInSeconds?: unknown } };
    } catch { /* non-json */ }
    if (request.signal.aborted) return requestAborted();
    if (response.status === 429) {
      return authError("Bạn thao tác quá nhiều lần. Chờ ít phút rồi thử lại.", 429, "RATE_LIMITED");
    }
    if (response.status === 400) {
      return authError("Mã xác nhận không đúng hoặc đã hết hạn.", 400, "PASSWORD_OTP_INVALID");
    }
    if (!response.ok) {
      return authError("Không thể xác nhận mã lúc này. Thử lại sau ít phút.", response.status || 502, "OTP_VERIFY_FAILED");
    }
    const resetTicket = typeof payload?.result?.resetTicket === "string" ? payload.result.resetTicket.trim() : "";
    const expiresInSeconds = typeof payload?.result?.expiresInSeconds === "number" && Number.isFinite(payload.result.expiresInSeconds)
      ? payload.result.expiresInSeconds
      : 600;
    if (!resetTicket) {
      return authError("Không thể xác nhận mã lúc này. Thử lại sau ít phút.", 502, "OTP_VERIFY_FAILED");
    }
    // Ve dat lai mat khau chi nam trong cookie httpOnly: JS khong doc duoc, khong vao URL/body.
    const maxAge = Math.max(1, Math.min(600, Math.floor(expiresInSeconds)));
    const res = NextResponse.json(
      { success: true, resetTicket: RESET_TICKET_IN_COOKIE, expiresInSeconds: maxAge },
      { headers: { "cache-control": "no-store" } },
    );
    res.cookies.set(RESET_TICKET_COOKIE, resetTicket, resetTicketCookieOptions(request, maxAge));
    return res;
  } catch {
    if (request.signal.aborted) return requestAborted();
    return authError("Mạng đang chập chờn. Thử lại nhé.", 503, "AUTH_UNAVAILABLE");
  }
}
