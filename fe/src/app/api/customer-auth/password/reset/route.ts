import { NextResponse, type NextRequest } from "next/server";
import { authError, clientIpHeader, readJsonObject, requestAborted, requireJsonPost } from "@/lib/server/customer-auth";
import { authBackendUrl } from "@/lib/server/be-upstream";
import { RESET_TICKET_COOKIE, RESET_TICKET_IN_COOKIE, resetTicketCookieOptions } from "@/lib/server/reset-ticket";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function clearResetCookie(res: NextResponse, request: NextRequest): NextResponse {
  res.cookies.set(RESET_TICKET_COOKIE, "", resetTicketCookieOptions(request, 0));
  return res;
}

export async function POST(request: NextRequest) {
  const guard = requireJsonPost(request);
  if (guard) return guard;
  const parsed = await readJsonObject(request);
  if (!parsed.ok) return parsed.response;
  const bodyToken = typeof parsed.body.token === "string" ? parsed.body.token.trim() : "";
  const fromCookie = bodyToken === RESET_TICKET_IN_COOKIE;
  const token = fromCookie ? request.cookies.get(RESET_TICKET_COOKIE)?.value?.trim() ?? "" : bodyToken;
  const newPassword = typeof parsed.body.newPassword === "string" ? parsed.body.newPassword : "";
  if (!token) {
    if (fromCookie) {
      return clearResetCookie(
        authError("Phiên đặt lại mật khẩu đã hết hạn. Gửi mã mới để tiếp tục.", 400, "RESET_SESSION_EXPIRED"),
        request,
      );
    }
    return authError("Liên kết đặt lại mật khẩu không hợp lệ.", 400, "INVALID_REQUEST");
  }
  // Giong quy tac BE doi mat khau (6-100 ky tu) de BFF khong chan mat khau BE chap nhan.
  if (newPassword.length < 6 || newPassword.length > 100) {
    return authError("Mật khẩu mới phải từ 6 đến 100 ký tự.", 400, "INVALID_REQUEST");
  }
  try {
    const response = await fetch(`${authBackendUrl()}/api/v1/auth/password/reset`, {
      method: "POST",
      cache: "no-store",
      headers: { accept: "application/json", ...clientIpHeader(request), "content-type": "application/json" },
      body: JSON.stringify({ token, newPassword }),
      signal: request.signal,
    });
    let message: string | undefined;
    try { message = ((await response.json()) as { message?: string }).message; } catch { /* non-json */ }
    if (request.signal.aborted) return requestAborted();
    if (response.status === 429) {
      return authError("Bạn thao tác quá nhiều lần. Chờ ít phút rồi thử lại.", 429, "RATE_LIMITED");
    }
    if (response.status === 400) {
      if (fromCookie) {
        return clearResetCookie(
          authError("Phiên đặt lại mật khẩu đã hết hạn. Gửi mã mới để tiếp tục.", 400, "RESET_SESSION_EXPIRED"),
          request,
        );
      }
      return authError(message || "Liên kết không hợp lệ hoặc đã hết hạn. Yêu cầu liên kết mới qua \"Quên mật khẩu\".", 400, "INVALID_TOKEN");
    }
    if (!response.ok) {
      return authError(message || "Đặt lại mật khẩu chưa thành công. Thử lại sau.", response.status || 502, "RESET_FAILED");
    }
    const res = NextResponse.json(
      { success: true, message: message || "Đặt lại mật khẩu thành công. Hãy đăng nhập bằng mật khẩu mới." },
      { headers: { "cache-control": "no-store" } },
    );
    return fromCookie ? clearResetCookie(res, request) : res;
  } catch {
    if (request.signal.aborted) return requestAborted();
    return authError("Mạng đang chập chờn. Thử lại nhé.", 503, "AUTH_UNAVAILABLE");
  }
}
