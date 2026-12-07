/** Quản trị viên (ADMIN) và Quản lý (STAFF) là hai vai trò nội bộ; chỉ tài khoản/vai trò là ADMIN. */
export const canManage = (role: string | null): boolean => role === "ADMIN" || role === "STAFF";

/**
 * Mã quyền nghiệp vụ (khớp `security/Permission.java` ở BE). ADMIN luôn có mọi quyền; Quản lý có các quyền
 * Quản trị viên bật trong "Vai trò & quyền". FE chỉ dùng để ẩn/hiện; BE luôn kiểm tra lại từng yêu cầu.
 */
export type PermissionCode =
  | "RETURN_VIEW" | "RETURN_PROCESS" | "RETURN_REFUND"
  | "ORDER_VIEW" | "ORDER_UPDATE_STATUS" | "ORDER_CANCEL" | "ORDER_COLLECT_CASH" | "POS_USE"
  | "CUSTOMER_VIEW" | "CUSTOMER_CREATE" | "CUSTOMER_EDIT" | "CUSTOMER_DELETE"
  | "EMPLOYEE_VIEW" | "EMPLOYEE_CREATE" | "EMPLOYEE_EDIT" | "EMPLOYEE_DELETE"
  | "PRODUCT_VIEW" | "PRODUCT_EDIT" | "PRODUCT_DELETE" | "PRODUCT_PUBLISH" | "PRODUCT_IMPORT" | "CATEGORY_MANAGE" | "REVIEW_MODERATE"
  | "INVENTORY_VIEW" | "INVENTORY_RECEIPT_CREATE" | "STOCKTAKE_CREATE" | "INVENTORY_RECONCILE"
  | "PROMOTION_VIEW" | "PROMOTION_MANAGE"
  | "LOYALTY_POLICY_VIEW" | "LOYALTY_POLICY_MANAGE" | "LOYALTY_ADJUST"
  | "AUDIT_VIEW" | "REPORT_VIEW" | "DATA_EXPORT"
  | "TRASH_VIEW" | "TRASH_RESTORE";

/** Quyền hiệu lực: ADMIN luôn đúng; Quản lý theo danh sách my-info; vai trò khác luôn sai. */
export function hasPermission(role: string | null, permissions: readonly string[] | null | undefined, code: PermissionCode): boolean {
  if (role === "ADMIN") return true;
  if (role !== "STAFF") return false;
  return Array.isArray(permissions) && permissions.includes(code);
}

/**
 * Quyền cần để mở một trang quản trị (khớp tiền tố dài nhất). null = mọi tài khoản nội bộ.
 * Tài khoản nội bộ (`/quan-tri/tai-khoan-noi-bo`) là ADMIN-only và được khung chặn riêng.
 */
const ROUTE_PERMISSIONS: Array<{ pattern: RegExp; perm: PermissionCode }> = [
  { pattern: /^\/quan-tri\/nhat-ky(\/|$)/, perm: "AUDIT_VIEW" },
  { pattern: /^\/quan-tri\/doi-tra(\/|$)/, perm: "RETURN_VIEW" },
  { pattern: /^\/quan-tri\/danh-gia(\/|$)/, perm: "REVIEW_MODERATE" },
  { pattern: /^\/quan-tri\/pos(\/|$)/, perm: "POS_USE" },
  { pattern: /^\/quan-tri\/don-hang(\/|$)/, perm: "ORDER_VIEW" },
  { pattern: /^\/quan-tri\/khach-hang\/moi(\/|$)/, perm: "CUSTOMER_CREATE" },
  { pattern: /^\/quan-tri\/khach-hang(\/|$)/, perm: "CUSTOMER_VIEW" },
  { pattern: /^\/quan-tri\/khuyen-mai(\/|$)/, perm: "PROMOTION_VIEW" },
  { pattern: /^\/quan-tri\/chien-dich-sale(\/|$)/, perm: "PRODUCT_EDIT" },
  { pattern: /^\/quan-tri\/chinh-sach-diem(\/|$)/, perm: "LOYALTY_POLICY_VIEW" },
  { pattern: /^\/quan-tri\/san-pham\/new(\/|$)/, perm: "PRODUCT_EDIT" },
  { pattern: /^\/quan-tri\/san-pham\/[^/]+\/sua(\/|$)/, perm: "PRODUCT_EDIT" },
  { pattern: /^\/quan-tri\/san-pham\/nhap-csv(\/|$)/, perm: "PRODUCT_IMPORT" },
  { pattern: /^\/quan-tri\/san-pham\/nhap(\/|$)/, perm: "PRODUCT_VIEW" },
  { pattern: /^\/quan-tri\/san-pham(\/|$)/, perm: "PRODUCT_VIEW" },
  { pattern: /^\/quan-tri\/danh-muc(\/|$)/, perm: "PRODUCT_VIEW" },
  { pattern: /^\/quan-tri\/bang-size(\/|$)/, perm: "PRODUCT_VIEW" },
  { pattern: /^\/quan-tri\/in-tem(\/|$)/, perm: "PRODUCT_VIEW" },
  { pattern: /^\/quan-tri\/(phieu-nhap|phieu-xuat)\/moi(\/|$)/, perm: "INVENTORY_RECEIPT_CREATE" },
  { pattern: /^\/quan-tri\/kiem-ke\/moi(\/|$)/, perm: "STOCKTAKE_CREATE" },
  { pattern: /^\/quan-tri\/(ton-kho|phieu-nhap|phieu-xuat|kiem-ke)(\/|$)/, perm: "INVENTORY_VIEW" },
  { pattern: /^\/quan-tri\/bao-cao(\/|$)/, perm: "REPORT_VIEW" },
  { pattern: /^\/quan-tri\/nhan-vien\/moi(\/|$)/, perm: "EMPLOYEE_CREATE" },
  { pattern: /^\/quan-tri\/nhan-vien(\/|$)/, perm: "EMPLOYEE_VIEW" },
  { pattern: /^\/quan-tri\/thung-rac(\/|$)/, perm: "TRASH_VIEW" },
];

export function routePermission(pathname: string): PermissionCode | null {
  for (const rule of ROUTE_PERMISSIONS) if (rule.pattern.test(pathname)) return rule.perm;
  return null;
}

export function missingRoutePermission(pathname: string, role: string | null, permissions: readonly string[] | null | undefined): PermissionCode | null {
  const can = (code: PermissionCode) => hasPermission(role, permissions, code);
  const required = routePermission(pathname);
  if (/^\/quan-tri\/danh-muc(\/|$)/.test(pathname) && can("CATEGORY_MANAGE")) return null;
  if (required && !can(required)) return required;
  if ((required === "INVENTORY_RECEIPT_CREATE" || required === "STOCKTAKE_CREATE") && !can("INVENTORY_VIEW")) return "INVENTORY_VIEW";
  if (/^\/quan-tri\/in-tem(\/|$)/.test(pathname) && !can("INVENTORY_VIEW")) return "INVENTORY_VIEW";
  return null;
}

const REQUIRED_VIEW: Readonly<Partial<Record<string, PermissionCode>>> = {
  ORDER_UPDATE_STATUS: "ORDER_VIEW", ORDER_CANCEL: "ORDER_VIEW", ORDER_COLLECT_CASH: "ORDER_VIEW",
  RETURN_PROCESS: "RETURN_VIEW", RETURN_REFUND: "RETURN_VIEW",
  CUSTOMER_CREATE: "CUSTOMER_VIEW", CUSTOMER_EDIT: "CUSTOMER_VIEW", CUSTOMER_DELETE: "CUSTOMER_VIEW",
  EMPLOYEE_CREATE: "EMPLOYEE_VIEW", EMPLOYEE_EDIT: "EMPLOYEE_VIEW", EMPLOYEE_DELETE: "EMPLOYEE_VIEW",
  PRODUCT_EDIT: "PRODUCT_VIEW", PRODUCT_DELETE: "PRODUCT_VIEW", PRODUCT_PUBLISH: "PRODUCT_VIEW",
  REVIEW_MODERATE: "PRODUCT_VIEW", INVENTORY_RECEIPT_CREATE: "INVENTORY_VIEW", STOCKTAKE_CREATE: "INVENTORY_VIEW", INVENTORY_RECONCILE: "INVENTORY_VIEW",
  PROMOTION_MANAGE: "PROMOTION_VIEW", LOYALTY_POLICY_MANAGE: "LOYALTY_POLICY_VIEW", LOYALTY_ADJUST: "CUSTOMER_VIEW",
  TRASH_RESTORE: "TRASH_VIEW",
};

export function missingGrantPrerequisite(code: string, grants: ReadonlySet<string>): PermissionCode | null {
  const required = REQUIRED_VIEW[code];
  return grants.has(code) && required && !grants.has(required) ? required : null;
}
