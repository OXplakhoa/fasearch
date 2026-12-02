export const OTP_LENGTH = 6;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_TTL_MS = 10 * 60 * 1000;
export const LOGIN_PREFILL_STORAGE_KEY = "fasearch-login-prefill-email";

export function saveLoginPrefillEmail(email: string): void {
  const trimmed = email.trim().slice(0, 100);
  if (!trimmed || typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.setItem(LOGIN_PREFILL_STORAGE_KEY, trimmed);
  } catch { /* private browsing */ }
}

export function consumeLoginPrefillEmail(): string {
  if (typeof sessionStorage === "undefined") return "";
  try {
    const value = sessionStorage.getItem(LOGIN_PREFILL_STORAGE_KEY) ?? "";
    if (value) sessionStorage.removeItem(LOGIN_PREFILL_STORAGE_KEY);
    return value.trim().slice(0, 100);
  } catch {
    return "";
  }
}

/** Chuẩn hóa dữ liệu nhập OTP: đổi số fullwidth về ASCII, giữ tối đa 6 chữ số. */
export function sanitizeOtpInput(raw: string): string {
  if (!raw) return "";
  let digits = "";
  for (const ch of raw) {
    const code = ch.codePointAt(0) ?? 0;
    if (code >= 0x30 && code <= 0x39) {
      digits += ch;
    } else if (code >= 0xff10 && code <= 0xff19) {
      digits += String.fromCharCode(code - 0xff10 + 0x30);
    }
    if (digits.length >= OTP_LENGTH) break;
  }
  return digits;
}

/** Che địa chỉ email theo dạng b•••@gmail.com để hiển thị ở bước nhập mã. */
export function maskEmail(email: string): string {
  const trimmed = email.trim();
  const at = trimmed.lastIndexOf("@");
  if (at <= 0 || at === trimmed.length - 1) return trimmed;
  const local = trimmed.slice(0, at);
  const domain = trimmed.slice(at + 1);
  const first = Array.from(local)[0] ?? "";
  return `${first}•••@${domain}`;
}

/** Định dạng bộ đếm ngược giây sang dạng m:ss (ví dụ 59 -> "0:59"). */
export function formatCountdown(seconds: number): string {
  const safe = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs < 10 ? "0" : ""}${secs}`;
}

/** Đọc cooldownSeconds từ BFF/BE, giới hạn an toàn 0..300 giây. */
export function parseCooldownSeconds(value: unknown, fallback = 60): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(300, Math.floor(value)));
}
