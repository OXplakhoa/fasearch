import type { DemoQuoteItem } from "./customer-cart-mode.ts";
import {
  CommerceError, isCustomerSafeReason, normalizeCart, normalizeOrderDetail, normalizeOrderPage, normalizeCartQuote,
  normalizeShipping, normalizeCheckoutOrder, type CustomerCart, type CustomerOrder, type CustomerCartQuote,
  type CustomerOrderDetail, type CustomerOrderPage, type ShippingQuote,
} from "./customer-commerce.ts";

export async function readCommerceResponse<T>(response: Response, normalize: (raw: unknown) => T): Promise<T> {
  let body: { success?: boolean; message?: string; code?: string | number; result?: unknown; errors?: Array<{ reason?: string }> } | null = null;
  try { body = await response.json(); } catch { /* non-json */ }
  if (!response.ok || body?.success !== true || body.result === undefined) {
    const reasons = body?.errors
      ?.map((error) => error.reason)
      .filter((reason): reason is string => Boolean(reason && isCustomerSafeReason(reason)));
    const message = body?.message || "Mạng đang chập chờn. Thử lại nhé.";
    throw new CommerceError(reasons?.length ? `${message}: ${reasons.join("; ")}` : message, response.status || 502, body?.code === undefined ? undefined : String(body.code));
  }
  return normalize(body.result);
}

const read = readCommerceResponse;

async function call<T>(url: string, init: RequestInit, normalize: (raw: unknown) => T): Promise<T> {
  const response = await fetch(url, { cache: "no-store", ...init });
  return read(response, normalize);
}

export const fetchCustomerCart = (signal?: AbortSignal): Promise<CustomerCart> =>
  call("/api/customer-commerce/cart", { method: "GET", signal }, normalizeCart);

export const addCustomerCartItem = (skuId: number, quantity: number, signal?: AbortSignal): Promise<CustomerCart> =>
  call("/api/customer-commerce/cart/items", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ skuId, quantity }), signal }, normalizeCart);

export const mergeGuestCartItem = (skuId: number, quantity: number): Promise<CustomerCart> =>
  call("/api/customer-commerce/cart/items", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ skuId, quantity, retainUnavailable: true }) }, normalizeCart);

export const updateCustomerCartItem = (skuId: number, quantity: number, signal?: AbortSignal): Promise<CustomerCart> =>
  call(`/api/customer-commerce/cart/items/${skuId}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ quantity }), signal }, normalizeCart);

export const removeCustomerCartItem = (skuId: number, signal?: AbortSignal): Promise<CustomerCart> =>
  call(`/api/customer-commerce/cart/items/${skuId}`, { method: "DELETE", headers: { "content-type": "application/json" }, body: "{}", signal }, normalizeCart);

export async function clearCustomerCart(signal?: AbortSignal): Promise<void> {
  const response = await fetch("/api/customer-commerce/cart", { method: "DELETE", headers: { "content-type": "application/json" }, body: "{}", cache: "no-store", signal });
  if (response.ok) return;
  let body: { message?: string } | null = null;
  try { body = await response.json(); } catch { /* non-json */ }
  throw new CommerceError(body?.message || "Không xóa được giỏ hàng.", response.status || 502);
}

export const fetchShippingQuote = (province: string, subdivision: string | { ward: string }, totalWeightGram: number, signal?: AbortSignal, location?: { deliveryLatitude: number; deliveryLongitude: number } | null, voucherCode?: string, selectedSkuIds?: number[], demoItems?: DemoQuoteItem[], estimateOnly?: boolean): Promise<ShippingQuote> => {
  const area = typeof subdivision === "string" ? { district: subdivision } : subdivision;
  return call("/api/customer-commerce/shipping", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ province, ...area, totalWeightGram, ...location, ...(voucherCode ? { voucherCode } : {}), ...(selectedSkuIds ? { selectedSkuIds } : {}), ...(demoItems ? { demoItems } : {}), ...(estimateOnly ? { estimateOnly: true } : {}) }), signal }, normalizeShipping);
};

export type CheckoutInput = { deliveryLatitude?: number; deliveryLongitude?: number; deliveryAddress: string; province: string; ward: string; receiverName: string; receiverPhone: string; paymentMethod: string; shippingFee: number; note?: string; voucherCode?: string; redeemedPoints?: number; quoteFingerprint: string; expectedMerchandiseAmountDue: number; checkoutKey: string; selectedSkuIds?: number[] };
export const createCustomerOrder = (input: CheckoutInput, signal?: AbortSignal): Promise<CustomerOrder> =>
  call("/api/customer-commerce/orders", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(input), signal }, (raw) => normalizeCheckoutOrder(raw, input.voucherCode));

export const quoteCustomerCart = (voucherCode: string | null, redeemedPoints = 0, signal?: AbortSignal, selectedSkuIds?: number[], demoItems?: DemoQuoteItem[]): Promise<CustomerCartQuote> =>
  call("/api/customer-commerce/cart/quote", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ voucherCode, redeemedPoints, ...(selectedSkuIds ? { selectedSkuIds } : {}), ...(demoItems ? { demoItems } : {}) }), signal }, normalizeCartQuote);

export const fetchCustomerOrders = (query: string, signal?: AbortSignal): Promise<CustomerOrderPage> =>
  call(`/api/customer-commerce/orders?${query}`, { method: "GET", signal }, normalizeOrderPage);

export const fetchCustomerOrder = (id: string, signal?: AbortSignal): Promise<CustomerOrderDetail> =>
  call(`/api/customer-commerce/orders/${encodeURIComponent(id)}`, { method: "GET", signal }, normalizeOrderDetail);

export const cancelCustomerOrder = (id: string, reason: string, signal?: AbortSignal): Promise<CustomerOrderDetail> =>
  call(`/api/customer-commerce/orders/${encodeURIComponent(id)}/cancel`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ reason }), signal }, normalizeOrderDetail);
