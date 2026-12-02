import type { CustomerCart } from "@/lib/customer-commerce";
import { mergeGuestCartItem } from "@/lib/customer-commerce-client";
import { readCart, writeCart, type CartItem } from "@/components/storefront/storefront-client";
import { carryGuestSelectionToSignedIn } from "./cart-selection";

export type MergeResult = { ok: number; failed: number; cart: CustomerCart | null };

let inflight: Promise<MergeResult> | null = null;
let last: MergeResult | null = null;

const mergeable = () => readCart().filter((line): line is CartItem & { skuId: number } =>
  typeof line.skuId === "number" && Number.isSafeInteger(line.skuId) && line.skuId > 0,
);

export function hasGuestLines(): boolean {
  return typeof window !== "undefined" && mergeable().length > 0;
}

/** Moves guest lines into the signed-in cart exactly once (single-flight); failed lines stay local. */
export function mergeGuestCart(): Promise<MergeResult> {
  if (inflight) return inflight;
  const local = mergeable();
  if (!local.length) return Promise.resolve({ ok: 0, failed: 0, cart: null });
  inflight = (async () => {
    let cart: CustomerCart | null = null;
    let ok = 0;
    const mergedLines: CartItem[] = [];
    for (const line of local) {
      try {
        cart = await mergeGuestCartItem(line.skuId, Math.min(999, Math.max(1, line.qty || 1)));
        ok += 1;
        mergedLines.push(line);
        writeCart(readCart().filter((entry: CartItem) => entry.skuId !== line.skuId));
      } catch {
        // Keep the exact failed guest line; never claim it synced.
      }
    }
    carryGuestSelectionToSignedIn(mergedLines);
    last = { ok, failed: local.length - ok, cart };
    return last;
  })().finally(() => { inflight = null; });
  return inflight;
}

/** The cart page reads the outcome once to report it. */
export function takeMergeResult(): MergeResult | null {
  const result = last;
  last = null;
  return result;
}
