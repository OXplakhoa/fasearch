/** Payment mode locked at checkout (BE `checkoutPaymentMode`). */
export type CheckoutPaymentMode = "COD" | "STRIPE" | "VNPAY";
export type RepayProvider = "STRIPE" | "VNPAY";

const MODES: readonly CheckoutPaymentMode[] = ["COD", "STRIPE", "VNPAY"];

export function parseCheckoutPaymentMode(value: unknown): CheckoutPaymentMode | null {
  return typeof value === "string" && (MODES as readonly string[]).includes(value) ? value as CheckoutPaymentMode : null;
}

type PayableOrder = {
  status: string;
  paymentStatus: string | null;
  totalAmount: number;
  checkoutPaymentMode?: CheckoutPaymentMode | null;
};

/** Mirrors OrderPaymentRules.providerPayableStage: stages where the BE still takes an online payment. */
export function isProviderPayableStatus(status: string | null | undefined): boolean {
  return status === "PENDING" || status === "CONFIRMED" || status === "PACKING" || status === "SHIPPING";
}

/**
 * Online repay channels the BE will accept (mirrors OrderPaymentRules.acceptsProvider):
 * a locked STRIPE/VNPAY order only takes that provider, COD takes none, and an order
 * without a mode (legacy order or older BE without the field) still takes either.
 */
export function repayProviders(order: PayableOrder | null | undefined): RepayProvider[] {
  if (!order || !isProviderPayableStatus(order.status) || order.paymentStatus === "PAID" || order.paymentStatus === "REFUNDED"
    || !(order.totalAmount > 0)) return [];
  switch (order.checkoutPaymentMode) {
    case "STRIPE": return ["STRIPE"];
    case "VNPAY": return ["VNPAY"];
    case "COD": return [];
    default: return ["STRIPE", "VNPAY"];
  }
}

/** Display name for an unpaid order's chosen method; null means cash on delivery (also the legacy default). */
export function unpaidMethodName(mode: CheckoutPaymentMode | null | undefined): string | null {
  if (mode === "STRIPE") return "Stripe";
  if (mode === "VNPAY") return "VNPay";
  return null;
}

/** The `fasearch:pay-attempt` session hint written before redirecting to a provider. */
export function parsePayAttemptHint(raw: string | null | undefined): { attemptId: number; orderId: number } | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as { attemptId?: unknown; orderId?: unknown };
    const ok = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0;
    return ok(v?.attemptId) && ok(v?.orderId) ? { attemptId: v.attemptId, orderId: v.orderId } : null;
  } catch {
    return null;
  }
}

/** Amount a courier collects in cash: 0 when settled, cancelled/returned, or when the order was locked to an online provider. */
export function codToCollect(order: PayableOrder): number {
  if (order.paymentStatus === "PAID" || order.paymentStatus === "REFUNDED"
    || order.status === "CANCELLED" || order.status === "RETURNED") return 0;
  if (order.checkoutPaymentMode === "STRIPE" || order.checkoutPaymentMode === "VNPAY") return 0;
  return order.totalAmount;
}

/** Whether a payment attempt hint still points at an order waiting for online payment. */
export function isLivePayAttempt(attempt: { status: string; expiresAt?: string | null } | null | undefined, now = Date.now()): boolean {
  if (!attempt || (attempt.status !== "CREATED" && attempt.status !== "PENDING")) return false;
  if (!attempt.expiresAt) return true;
  const at = Date.parse(attempt.expiresAt);
  return Number.isNaN(at) || at > now;
}

/** Show the "waiting for payment" link when the checkout has nothing to buy (empty, none selected, or a missing Mua ngay line). */
export function showPendingOrderLink(s: { authenticated: boolean; pendingOrderId: number | null; empty: boolean; noneSelected: boolean; buyNowMissing: boolean }): boolean {
  return s.authenticated && s.pendingOrderId !== null && (s.empty || s.noneSelected || s.buyNowMissing);
}

/** Once an order is created the cart is already pruned, so the empty / none-selected / missing Mua ngay / pending-link states would flash while redirecting or after a provider failure. */
export function hidesCheckoutEmptyStates(s: { redirecting: boolean; createdOrderId: number | null }): boolean {
  return s.redirecting || s.createdOrderId !== null;
}
