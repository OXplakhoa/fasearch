import type { UiIcon } from "@/components/ui/icon";

// Which URLs render inside the persistent account frame (sidebar + identity).
// URLs are unchanged; the frame is mounted once from the root layout gate.
export const ACCOUNT_ROOTS = ["/tai-khoan", "/don-hang", "/yeu-thich", "/lich-su-ai", "/voucher"] as const;

// Destinations that stay readable for signed-out visitors.
const GUEST_ROOTS = ["/yeu-thich", "/voucher"] as const;

function under(pathname: string, root: string): boolean {
  return pathname === root || pathname.startsWith(`${root}/`);
}

export function isAccountPath(pathname: string | null | undefined): boolean {
  return !!pathname && ACCOUNT_ROOTS.some((root) => under(pathname, root));
}

export function accountAllowsGuest(pathname: string | null | undefined): boolean {
  return !!pathname && GUEST_ROOTS.some((root) => under(pathname, root));
}

export function isAccountNavActive(pathname: string, href: string): boolean {
  return under(pathname, href);
}

export const ACCOUNT_NAV: Array<{ href: string; label: string; icon: UiIcon }> = [
  { href: "/don-hang", label: "Đơn hàng", icon: "bag" },
  { href: "/tai-khoan/yeu-cau-tim-hang", label: "Yêu cầu tìm hàng", icon: "search" },
  { href: "/yeu-thich", label: "Sản phẩm yêu thích", icon: "heart" },
  { href: "/lich-su-ai", label: "Lịch sử tìm kiếm AI", icon: "camera" },
  { href: "/voucher", label: "Voucher của tôi", icon: "ticket" },
  { href: "/tai-khoan/diem-thuong", label: "Điểm thưởng & hạng", icon: "spark" },
  { href: "/tai-khoan/thong-tin", label: "Thông tin cá nhân", icon: "user" },
  { href: "/tai-khoan/bao-mat", label: "Bảo mật", icon: "shield" },
];
