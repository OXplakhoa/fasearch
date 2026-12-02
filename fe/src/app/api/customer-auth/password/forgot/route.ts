import type { NextRequest } from "next/server";
import { authError, clientIpHeader, readJsonObject, requestAborted, requireJsonPost } from "@/lib/server/customer-auth";
import { authBackendUrl } from "@/lib/server/be-upstream";
import { parseCooldownSeconds } from "@/lib/password-otp";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const GENERIC_SUCCESS = "Nếu email đã đăng ký, mã đặt lại mật khẩu đã được gửi. Kiểm tra hộp thư (kể cả thư rác).";

// Public: khong yeu cau attempt cookie (quen mat khau dung duoc ngay ca khi chua co phien).
export async function POST(request: NextRequest) {
  const guard = requireJsonPost(request);
  if (guard) return guard;
  const parsed = await readJsonObject(request);
  if (!parsed.ok) return parsed.response;
  const email = typeof parsed.body.email === "string" ? parsed.body.email.trim() : "";
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return authError("Nhập địa chỉ email đúng định dạng.", 400, "INVALID_REQUEST");
  }
  try {
    const response = await fetch(`${authBackendUrl()}/api/v1/auth/password/forgot`, {
      method: "POST",
      cache: "no-store",
      headers: { accept: "application/json", ...clientIpHeader(request), "content-type": "application/json" },
      body: JSON.stringify({ email }),
      signal: request.signal,
    });
    if (request.signal.aborted) return requestAborted();
    if (response.status === 429) {
      return authError("Bạn thao tác quá nhiều lần. Chờ ít phút rồi thử lại.", 429, "RATE_LIMITED");
    }
    let payload: { result?: { cooldownSeconds?: unknown } } | null = null;
    try { payload = (await response.json()) as { result?: { cooldownSeconds?: unknown } }; } catch { /* non-json */ }
    // BE luon tra 200 giong nhau du email co ton tai hay khong: giu nguyen de khong lo tai khoan.
    if (!response.ok) {
      return authError("Không gửi được yêu cầu lúc này. Thử lại sau ít phút.", response.status || 502, "FORGOT_UNAVAILABLE");
    }
    const cooldownSeconds = parseCooldownSeconds(payload?.result?.cooldownSeconds, 60);
    return Response.json(
      { success: true, message: GENERIC_SUCCESS, cooldownSeconds },
      { headers: { "cache-control": "no-store" } },
    );
  } catch {
    if (request.signal.aborted) return requestAborted();
    return authError("Mạng đang chập chờn. Thử lại nhé.", 503, "AUTH_UNAVAILABLE");
  }
}
