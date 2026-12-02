// Một quy tắc số điện thoại Việt Nam cho mọi form Customer (đăng ký, hồ sơ,
// thanh toán) và BFF thanh toán — khớp ràng buộc của BE: 0 hoặc +84 rồi 9 chữ số.
export const PHONE_VN = /^(0|\+84)[0-9]{9}$/;
export const POS_LOOKUP_PHONE = /^(?:[0-9]{9,11}|\+84[0-9]{9})$/;
export const PHONE_INPUT_LIMITS = { vn: "+84".length + 9, "pos-lookup": 12 };
export type PhoneInputFormat = keyof typeof PHONE_INPUT_LIMITS;

export const PHONE_VN_MESSAGE = "Số điện thoại không đúng định dạng Việt Nam (10 chữ số, ví dụ 0922222222).";

export function isVnPhone(value: string): boolean {
  return PHONE_VN.test(value.trim());
}

export function sanitizePhoneInput(value: string, format: PhoneInputFormat = "vn"): string {
  const prefix = value.trimStart().startsWith("+") ? "+" : "";
  const limit = format === "pos-lookup" && !prefix ? 11 : PHONE_INPUT_LIMITS[format];
  return (prefix + value.replace(/[^0-9]/g, "")).slice(0, limit);
}

/** Phần số sau +84 (tối đa 9 chữ số): bỏ 84 khi dán số quốc tế đủ 11 số, bỏ số 0 đầu. */
export function nationalPhoneDigits(value: string): string {
  let digits = value.replace(/[^0-9]/g, "");
  if (digits.length >= 11 && digits.startsWith("84")) digits = digits.slice(2);
  else if (digits.startsWith("0")) digits = digits.slice(1);
  return digits.slice(0, 9);
}
