import { normalizeOrderDetail, type CustomerOrderDetail } from "./customer-commerce.ts";
export type FulfillmentStop = "FAILED_DELIVERY" | "PAID_CANCELLATION";
type AdminActions = {
  collectCash: boolean;
  complete: boolean;
  dispatch: boolean;
  reconcileCash: boolean;
  cancel: boolean;
  stop: FulfillmentStop | null;
};
export type OrderStatusEvent = { id: number; status: string; at: string | null; actor: string | null; note: string | null };
export type OrderDetail = CustomerOrderDetail & {
  statusHistory: OrderStatusEvent[];
  adminActions?: AdminActions;
  fulfillmentStop?: FulfillmentStop;
  fulfillmentRefundId?: number;
};

function readStop(value: unknown): FulfillmentStop | undefined {
  return value === "FAILED_DELIVERY" || value === "PAID_CANCELLATION" ? value : undefined;
}

const STATUSES = new Set(["PENDING", "CONFIRMED", "PACKING", "SHIPPING", "COMPLETED", "CANCELLED", "RETURNED", "DRAFT"]);
const optionalText = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value : null);

export function normalizeStatusHistory(raw: unknown): OrderStatusEvent[] {
  if (!Array.isArray(raw)) return [];
  const events: OrderStatusEvent[] = [];
  for (const item of raw) {
    if (typeof item !== "object" || item === null) continue;
    const e = item as Record<string, unknown>;
    if (typeof e.status !== "string" || !STATUSES.has(e.status)) continue;
    events.push({
      id: typeof e.id === "number" ? e.id : events.length + 1,
      status: e.status,
      at: optionalText(e.at),
      actor: optionalText(e.actor),
      note: optionalText(e.note),
    });
  }
  return events;
}

function normalizeAdminOrder(raw: unknown): OrderDetail {
  const order: OrderDetail = { ...normalizeOrderDetail(raw), statusHistory: [] };
  if (typeof raw !== "object" || raw === null) return order;
  if ("statusHistory" in raw) order.statusHistory = normalizeStatusHistory(raw.statusHistory);
  if ("fulfillmentStop" in raw) order.fulfillmentStop = readStop(raw.fulfillmentStop);
  if ("fulfillmentRefundId" in raw && typeof raw.fulfillmentRefundId === "number" && raw.fulfillmentRefundId > 0) {
    order.fulfillmentRefundId = raw.fulfillmentRefundId;
  }
  if ("adminActions" in raw && typeof raw.adminActions === "object" && raw.adminActions !== null) {
    const a = raw.adminActions;
    order.adminActions = {
      collectCash: "collectCash" in a && a.collectCash === true,
      complete: "complete" in a && a.complete === true,
      dispatch: "dispatch" in a && a.dispatch === true,
      reconcileCash: "reconcileCash" in a && a.reconcileCash === true,
      cancel: "cancel" in a && a.cancel === true,
      stop: "stop" in a ? readStop(a.stop) ?? null : null,
    };
  }
  return order;
}
export class OrderError extends Error { status: number; code: string; constructor(message: string, status: number, code = "ORDER_ERROR") { super(message); this.name = "OrderError"; this.status = status; this.code = code; } }
type Envelope<T> = { success?: boolean; message?: string; code?: number | string; result?: T };
async function parse<T>(r: Response): Promise<T> { let j: Envelope<T> | null = null; try { j = await r.json(); } catch {} if (!r.ok || j?.success !== true || j.result === undefined) throw new OrderError(j?.message || "Không cập nhật được đơn.", r.status || 502, j?.code === undefined ? "ORDER_ERROR" : String(j.code)); return j.result; }
export const getOrder = async (id: string, signal?: AbortSignal) => normalizeAdminOrder(await parse<unknown>(await fetch(`/api/admin/orders/${id}`, { cache: "no-store", signal })));
export const updateOrderStatus = async (id: string, status: string, note: string, signal?: AbortSignal) => normalizeAdminOrder(await parse<unknown>(await fetch(`/api/admin/orders/${id}/status`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status, ...(note.trim() ? { note: note.trim() } : {}) }), signal })));
export const cancelAdminOrder = async (id: string, body: { reason: string; outcome?: FulfillmentStop; stockRecovered?: boolean }) => normalizeAdminOrder(await parse<unknown>(await fetch(`/api/admin/orders/${id}/cancel`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })));
export async function recordCashCollection(id: string, amountPaid: number, note: string | null, reconcile = false): Promise<void> {
  await parse<unknown>(await fetch(`/api/admin/orders/${id}/cash-collection`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ amountPaid, note, ...(reconcile ? { intent: "RECONCILE" } : {}) }) }));
}
