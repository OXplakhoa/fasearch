/** Ba tầng tài khoản nội bộ: Chủ cửa hàng (OWNER), Quản trị hệ thống (SYSTEM_ADMIN), nhân viên (STAFF). */
export const canManage = (role: string | null): boolean => role === "OWNER" || role === "SYSTEM_ADMIN" || role === "STAFF";
export const isOwner = (role: string | null | undefined): boolean => role === "OWNER";
export const isSystemAdmin = (role: string | null | undefined): boolean => role === "SYSTEM_ADMIN";
/** Tầng có thể có quyền nghiệp vụ (Quản trị hệ thống thì không bao giờ). */
export const hasBusinessAccess = (role: string | null | undefined): boolean => role === "OWNER" || role === "STAFF";

/**
 * Mã quyền nghiệp vụ (khớp `security/Permission.java` ở BE). OWNER luôn có mọi quyền; nhân viên có hợp quyền của
 * các Vai trò được gán; Quản trị hệ thống không có quyền nghiệp vụ nào. FE chỉ dùng để ẩn/hiện; BE luôn kiểm tra lại.
 */
export type PermissionCode =
  | "RETURN_VIEW" | "RETURN_PROCESS" | "RETURN_REFUND"
  | "ORDER_VIEW" | "ORDER_UPDATE_STATUS" | "ORDER_CANCEL" | "ORDER_COLLECT_CASH" | "POS_USE"
  | "CUSTOMER_VIEW" | "CUSTOMER_CREATE" | "CUSTOMER_EDIT" | "CUSTOMER_DELETE"
  | "EMPLOYEE_VIEW" | "EMPLOYEE_CREATE" | "EMPLOYEE_EDIT" | "EMPLOYEE_DELETE"
  | "PRODUCT_VIEW" | "PRODUCT_EDIT" | "PRODUCT_DELETE" | "PRODUCT_PUBLISH" | "PRODUCT_IMPORT" | "CATEGORY_MANAGE" | "REVIEW_MODERATE"
  | "CATALOG_ENRICH_REVIEW" | "TRANSLATION_EDIT" | "SOURCING_HANDLE" | "QUOTE_APPROVE" | "ROLE_MANAGE"
  | "INVENTORY_VIEW" | "INVENTORY_RECEIPT_CREATE" | "STOCKTAKE_CREATE" | "INVENTORY_RECONCILE"
  | "PROMOTION_VIEW" | "PROMOTION_MANAGE"
  | "LOYALTY_POLICY_VIEW" | "LOYALTY_POLICY_MANAGE" | "LOYALTY_ADJUST"
  | "AUDIT_VIEW" | "REPORT_VIEW" | "DATA_EXPORT"
  | "TRASH_VIEW" | "TRASH_RESTORE";

/** Quyền hiệu lực: OWNER luôn đúng; nhân viên theo danh sách my-info; Quản trị hệ thống và vai trò khác luôn sai. */
export function hasPermission(role: string | null, permissions: readonly string[] | null | undefined, code: PermissionCode): boolean {
  if (role === "OWNER") return true;
  if (role !== "STAFF") return false;
  return Array.isArray(permissions) && permissions.includes(code);
}

/**
 * Quyền cần để mở một trang quản trị (khớp tiền tố dài nhất). null = mọi tài khoản nội bộ.
 * Trang của Quản trị hệ thống (`/quan-tri/tai-khoan-noi-bo`, `/quan-tri/he-thong`) được khung chặn riêng.
 */
const ROUTE_PERMISSIONS: Array<{ pattern: RegExp; perm: PermissionCode }> = [
  { pattern: /^\/quan-tri\/nhat-ky(\/|$)/, perm: "AUDIT_VIEW" },
  { pattern: /^\/quan-tri\/doi-tra(\/|$)/, perm: "RETURN_VIEW" },
  { pattern: /^\/quan-tri\/danh-gia(\/|$)/, perm: "REVIEW_MODERATE" },
  { pattern: /^\/quan-tri\/pos(\/|$)/, perm: "POS_USE" },
  { pattern: /^\/quan-tri\/don-hang(\/|$)/, perm: "ORDER_VIEW" },
  { pattern: /^\/quan-tri\/yeu-cau-tim-hang(\/|$)/, perm: "SOURCING_HANDLE" },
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
  { pattern: /^\/quan-tri\/vai-tro(\/|$)/, perm: "ROLE_MANAGE" },
];

/** Trang chỉ dành cho Quản trị hệ thống; mọi trang /quan-tri khác là nghiệp vụ cửa hàng. */
const SYSTEM_ONLY_PATHS = [/^\/quan-tri\/tai-khoan-noi-bo(\/|$)/, /^\/quan-tri\/he-thong(\/|$)/];
/** Trang Quản trị hệ thống cũng được dùng (nhật ký hệ thống, thùng rác tài khoản). */
const SYSTEM_SHARED_PATHS = [/^\/quan-tri\/nhat-ky(\/|$)/, /^\/quan-tri\/thung-rac(\/|$)/];
export const isSystemOnlyPath = (pathname: string): boolean => SYSTEM_ONLY_PATHS.some((re) => re.test(pathname));
/** Quản trị hệ thống chỉ vào được trang hệ thống (và nhật ký, thùng rác tab tài khoản). */
export const systemAdminMayOpen = (pathname: string): boolean => isSystemOnlyPath(pathname) || SYSTEM_SHARED_PATHS.some((re) => re.test(pathname));

export function routePermission(pathname: string): PermissionCode | null {
  for (const rule of ROUTE_PERMISSIONS) if (rule.pattern.test(pathname)) return rule.perm;
  return null;
}

export function missingRoutePermission(pathname: string, role: string | null, permissions: readonly string[] | null | undefined): PermissionCode | null {
  const can = (code: PermissionCode) => hasPermission(role, permissions, code);
  const required = routePermission(pathname);
  if (/^\/quan-tri\/danh-muc(\/|$)/.test(pathname) && can("CATEGORY_MANAGE")) return null;
  if (/^\/quan-tri\/yeu-cau-tim-hang(\/|$)/.test(pathname) && (can("SOURCING_HANDLE") || can("QUOTE_APPROVE"))) return null;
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
