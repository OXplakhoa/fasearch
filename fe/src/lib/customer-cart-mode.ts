import type { AuthIdentity } from "./customer-auth-client.ts";
import type { CustomerCart } from "./customer-commerce.ts";

export type LocalCartMode = "guest" | "demo";
export type CartMode = LocalCartMode | "account";

export function customerCartMode(identity: Pick<AuthIdentity, "isDemo" | "role"> | null): CartMode {
  if (!identity) return "guest";
  return identity.role === "CUSTOMER" && identity.isDemo === true ? "demo" : "account";
}

export const LOCAL_CART_KEYS: Record<LocalCartMode, string> = {
  guest: "fasearch-cart-v1",
  demo: "fasearch-demo-cart-v1",
};

export type DemoQuoteItem = { skuId: number; quantity: number };

type LocalLine = {
  skuId?: number;
  name: string;
  price: number;
  qty: number;
  image?: string;
  size?: string;
  color?: string;
};

export function demoCheckoutCart(lines: LocalLine[]): CustomerCart {
  const items = lines.flatMap(({ skuId, qty, name, price, image, size, color }) =>
    typeof skuId === "number" && Number.isSafeInteger(skuId) && skuId > 0 && Number.isInteger(qty) && qty >= 1 && qty <= 999
      ? [{
          skuId, quantity: qty, productName: name, unitPrice: price, totalPrice: price * qty,
          color: color ?? "", size: size ?? "", barcode: "", imageUrl: image ?? "",
          available: true, availableStock: null, originalUnitPrice: null, saleEndsAt: null,
        }]
      : [],
  );
  return {
    cartId: 0,
    items,
    totalItems: items.reduce((sum, item) => sum + item.quantity, 0),
    subTotal: items.reduce((sum, item) => sum + item.totalPrice, 0),
  };
}
