/**
 * Customer list filters shared by the page, the BFF routes and the CSV export, so the file
 * always carries the same filters as the screen.
 */
export const CUSTOMER_ACCOUNT_STATUSES = ["ACTIVE", "INACTIVE", "LOCKED"] as const;
export type CustomerAccountStatus = (typeof CUSTOMER_ACCOUNT_STATUSES)[number];

export const CUSTOMER_ACCOUNT_STATUS_LABEL: Record<CustomerAccountStatus, string> = {
  ACTIVE: "Hoạt động",
  INACTIVE: "Chưa kích hoạt",
  LOCKED: "Đã khóa",
};

export type CustomerFilters = { keyword?: string; tierId?: string; accountStatus?: string };

export function isTierId(value: string | null | undefined): value is string {
  return typeof value === "string" && /^[1-9]\d{0,17}$/.test(value);
}

export function isAccountStatus(value: string | null | undefined): value is CustomerAccountStatus {
  return CUSTOMER_ACCOUNT_STATUSES.includes(value as CustomerAccountStatus);
}

/** Drops unknown values instead of sending them upstream. */
export function normalizeCustomerFilters(filters: CustomerFilters): { tierId: string; accountStatus: string } {
  return {
    tierId: isTierId(filters.tierId) ? filters.tierId : "",
    accountStatus: isAccountStatus(filters.accountStatus) ? filters.accountStatus : "",
  };
}

export function customerListQuery(filters: CustomerFilters & { page: number; size: number }): string {
  const q = new URLSearchParams({ page: String(filters.page), size: String(filters.size) });
  const keyword = (filters.keyword ?? "").trim();
  if (keyword) q.set("keyword", keyword);
  const { tierId, accountStatus } = normalizeCustomerFilters(filters);
  if (tierId) q.set("tierId", tierId);
  if (accountStatus) q.set("accountStatus", accountStatus);
  return q.toString();
}
