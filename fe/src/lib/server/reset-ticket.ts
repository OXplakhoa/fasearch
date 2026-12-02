import type { NextRequest } from "next/server";

/** Ve dat lai mat khau sau khi xac nhan OTP: chi nam trong cookie httpOnly, gioi han o route dat lai. */
export const RESET_TICKET_COOKIE = "fa-reset-ticket";
export const RESET_TICKET_PATH = "/api/customer-auth/password/reset";
/** Gia tri thay the gui cho trinh duyet; ve that nam trong cookie. */
export const RESET_TICKET_IN_COOKIE = "cookie";

export function isSecureResetRequest(request: NextRequest): boolean {
  return new URL(request.url).protocol === "https:"
    || request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase() === "https";
}

export function resetTicketCookieOptions(request: NextRequest, maxAge: number) {
  return {
    httpOnly: true,
    sameSite: "strict" as const,
    path: RESET_TICKET_PATH,
    maxAge,
    secure: isSecureResetRequest(request),
  };
}
