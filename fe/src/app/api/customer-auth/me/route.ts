import { NextRequest, NextResponse } from "next/server";
import { authCookie, authError, clearAuthCookie, fetchMyInfo, requestAborted, validateIdentity } from "@/lib/server/customer-auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// The storefront asks "who is signed in?" on every page. With ?soft=1 a missing or
// expired session is a normal answer (200, guest: true) instead of a console-red 401.
// Without the flag the endpoint keeps its 401 contract for API clients and tests.
function guestOr401(request: NextRequest, message: string, code: string) {
  const out = request.nextUrl.searchParams.get("soft") === "1"
    ? NextResponse.json({ success: false, guest: true, code, message }, { headers: { "cache-control": "no-store, private" } })
    : authError(message, 401, code);
  return out;
}

export async function GET(request: NextRequest) {
  const token = authCookie(request);
  if (!token) return guestOr401(request, "Cần đăng nhập để xem tài khoản.", "NO_SESSION");
  try {
    const { response, payload } = await fetchMyInfo(token, request.signal);
    if (request.signal.aborted) return requestAborted();
    if (response.status === 401 || response.status === 403) {
      if (request.signal.aborted) return requestAborted();
      const out = guestOr401(request, "Phiên đăng nhập đã hết. Đăng nhập lại để tiếp tục.", "SESSION_EXPIRED");
      clearAuthCookie(out, request);
      return out;
    }
    if (!response.ok) return authError("Không tải được thông tin tài khoản. Thử lại.", response.status || 502, "IDENTITY_UNAVAILABLE");
    const identity = validateIdentity(payload as never);
    if (identity.status !== "ACTIVE") {
      if (request.signal.aborted) return requestAborted();
      const out = guestOr401(request, "Tài khoản chưa hoạt động hoặc đã bị vô hiệu hóa.", "ACCOUNT_INACTIVE");
      clearAuthCookie(out, request);
      return out;
    }
    return NextResponse.json({ success: true, identity }, { headers: { "cache-control": "no-store, private" } });
  } catch {
    if (request.signal.aborted) return requestAborted();
    return authError("Không tải được thông tin tài khoản. Thử lại.", 503, "IDENTITY_UNAVAILABLE");
  }
}
