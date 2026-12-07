import { missingRoutePermission } from "./admin-roles.ts";

export type TrashBlockerKind = "PRODUCT" | "VARIANT" | "CATEGORY" | "CUSTOMER" | "EMPLOYEE" | "ACCOUNT";
export type TrashBlocker = { kind: TrashBlockerKind; id: number; inTrash: boolean; parentId: number | null };

const KINDS: readonly string[] = ["PRODUCT", "VARIANT", "CATEGORY", "CUSTOMER", "EMPLOYEE", "ACCOUNT"];
const positive = (value: unknown): number | null => (typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : null);

/** Only a known kind with a positive integer id passes; anything else from upstream is dropped. */
export function readBlocker(raw: unknown): TrashBlocker | null {
  if (typeof raw !== "object" || raw === null) return null;
  const value = raw as Record<string, unknown>;
  const id = positive(value.id);
  if (typeof value.kind !== "string" || !KINDS.includes(value.kind) || id === null) return null;
  return { kind: value.kind as TrashBlockerKind, id, inTrash: value.inTrash === true, parentId: positive(value.parentId) };
}

export type BlockerTarget =
  | { type: "tab"; tab: "products" | "variants" | "categories" | "customers" | "employees" | "accounts" }
  | { type: "link"; href: string };

const TAB: Record<TrashBlockerKind, "products" | "variants" | "categories" | "customers" | "employees" | "accounts"> = {
  PRODUCT: "products", VARIANT: "variants", CATEGORY: "categories", CUSTOMER: "customers", EMPLOYEE: "employees", ACCOUNT: "accounts",
};

function liveHref(blocker: TrashBlocker): string | null {
  if (blocker.kind === "PRODUCT") return `/quan-tri/san-pham/${blocker.id}`;
  if (blocker.kind === "VARIANT") return blocker.parentId ? `/quan-tri/san-pham/${blocker.parentId}` : null;
  if (blocker.kind === "CATEGORY") return "/quan-tri/danh-muc";
  if (blocker.kind === "CUSTOMER") return `/quan-tri/khach-hang/${blocker.id}`;
  if (blocker.kind === "EMPLOYEE") return `/quan-tri/nhan-vien/${blocker.id}`;
  return "/quan-tri/tai-khoan";
}

/**
 * Where the operator can go to resolve the blocker, or null when this account may not open it.
 * A dependency in the trash opens its trash tab; a live record opens its page when the route permission allows it.
 */
export function blockerTarget(blocker: TrashBlocker, role: string | null, permissions: readonly string[] | null | undefined): BlockerTarget | null {
  const systemOnly = blocker.kind === "ACCOUNT" && role !== "SYSTEM_ADMIN";
  if (systemOnly) return null;
  if (blocker.inTrash) return { type: "tab", tab: TAB[blocker.kind] };
  const href = liveHref(blocker);
  if (!href || missingRoutePermission(href, role, permissions)) return null;
  return { type: "link", href };
}
