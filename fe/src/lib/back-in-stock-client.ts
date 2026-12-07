import type { BackInStockAlertItem } from "./back-in-stock";

export class BackInStockError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code = "BACK_IN_STOCK_ERROR") {
    super(message);
    this.name = "BackInStockError";
    this.status = status;
    this.code = code;
  }
}

type Envelope<T> = {
  success?: boolean;
  code?: number | string;
  message?: string;
  result?: T;
};

async function parse<T>(response: Response): Promise<T> {
  let payload: Envelope<T> | null = null;
  try {
    payload = (await response.json()) as Envelope<T>;
  } catch {
    /* non-json */
  }
  if (!response.ok || payload?.success !== true || payload.result === undefined) {
    throw new BackInStockError(
      payload?.message || "Không xử lý được thông báo có hàng.",
      response.status || 502,
      String(payload?.code ?? "BACK_IN_STOCK_ERROR"),
    );
  }
  return payload.result;
}

export async function subscribeBackInStock(
  skuId: number,
  email?: string,
  signal?: AbortSignal,
): Promise<BackInStockAlertItem> {
  const response = await fetch("/api/back-in-stock-alerts", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(email !== undefined ? { skuId, email } : { skuId }),
    cache: "no-store",
    signal,
  });
  return parse<BackInStockAlertItem>(response);
}

export async function confirmBackInStock(
  token: string,
  signal?: AbortSignal,
): Promise<BackInStockAlertItem> {
  const response = await fetch("/api/back-in-stock-alerts/confirm", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token }),
    cache: "no-store",
    signal,
  });
  return parse<BackInStockAlertItem>(response);
}

export async function unsubscribeBackInStock(
  token: string,
  signal?: AbortSignal,
): Promise<BackInStockAlertItem> {
  const response = await fetch("/api/back-in-stock-alerts/unsubscribe", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token }),
    cache: "no-store",
    signal,
  });
  return parse<BackInStockAlertItem>(response);
}

export async function fetchMyBackInStockAlerts(
  productId?: number,
  signal?: AbortSignal,
): Promise<BackInStockAlertItem[]> {
  const query = productId ? `?productId=${encodeURIComponent(String(productId))}` : "";
  const response = await fetch(`/api/back-in-stock-alerts${query}`, {
    cache: "no-store",
    signal,
  });
  return parse<BackInStockAlertItem[]>(response);
}

export async function cancelMyBackInStockAlert(
  id: number,
  signal?: AbortSignal,
): Promise<boolean> {
  const response = await fetch(`/api/back-in-stock-alerts/${id}`, {
    method: "DELETE",
    cache: "no-store",
    signal,
  });
  return parse<boolean>(response);
}
