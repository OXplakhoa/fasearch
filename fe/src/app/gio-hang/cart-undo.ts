import type { CustomerCart, CustomerCartItem } from "@/lib/customer-commerce";

export type CartRestoreLine = Pick<CustomerCartItem, "skuId" | "productName" | "color" | "size" | "quantity" | "unavailableReason"> & {
  targetQuantity?: number;
};

function quantityInCart(cart: CustomerCart, skuId: number): number {
  return cart.items.find((item) => item.skuId === skuId)?.quantity ?? 0;
}

export async function restoreCartLines({ lines, readCart, addItem }: {
  lines: CartRestoreLine[];
  readCart: () => Promise<CustomerCart>;
  addItem: (skuId: number, quantity: number) => Promise<CustomerCart>;
}): Promise<{ cart: CustomerCart | null; remaining: CartRestoreLine[] }> {
  let cart: CustomerCart;
  try {
    cart = await readCart();
  } catch {
    return { cart: null, remaining: lines };
  }

  const remaining: Array<CartRestoreLine & { targetQuantity: number }> = [];
  for (const line of lines) {
    const current = quantityInCart(cart, line.skuId);
    const targetQuantity = line.targetQuantity ?? current + line.quantity;
    if (current >= targetQuantity) continue;
    try {
      cart = await addItem(line.skuId, targetQuantity - current);
      if (quantityInCart(cart, line.skuId) >= targetQuantity) continue;
    } catch {
      // Other SKUs can still be restored even if this one fails.
    }
    remaining.push({ ...line, targetQuantity });
  }

  if (remaining.length > 0) {
    try {
      // A lost response can hide a successful write. Keep the last confirmed cart if this read also fails.
      cart = await readCart();
    } catch { /* The next retry reads the cart again before adding anything. */ }
  }

  const confirmed = cart;
  return {
    cart: confirmed,
    remaining: remaining.filter((line) => quantityInCart(confirmed, line.skuId) < line.targetQuantity),
  };
}
