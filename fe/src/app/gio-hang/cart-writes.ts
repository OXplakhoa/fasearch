import type { CustomerCart } from "../../lib/customer-commerce.ts";

type Quantity = number | null; // null removes the line
type PendingLine = { desired: Quantity };
export type CartReconciliation = "idle" | "pending" | "failed";
type Callbacks = {
  write: (skuId: number, quantity: Quantity) => Promise<CustomerCart>;
  apply: (cart: CustomerCart, skuId?: number) => void;
  fail: (skuId: number, error: unknown) => boolean;
  removed: (skuId: number) => void;
  pending: (lines: ReadonlyMap<number, Quantity>) => void;
  reconciliation: (state: CartReconciliation) => void;
  read: () => Promise<CustomerCart>;
};

export function applyCartLine(cart: CustomerCart, snapshot: CustomerCart, skuId: number): CustomerCart {
  const updated = snapshot.items.find((item) => item.skuId === skuId);
  const items = cart.items.flatMap((item) => item.skuId !== skuId ? [item] : updated ? [updated] : []);
  return {
    ...cart,
    items,
    totalItems: items.reduce((sum, item) => sum + item.quantity, 0),
    subTotal: items.reduce((sum, item) => sum + item.totalPrice, 0),
  };
}

export function createCartWrites({ write, apply, fail, removed, pending, reconciliation, read }: Callbacks) {
  const lines = new Map<number, PendingLine>();
  let version = 0;
  let overlapping = false;
  let refresh: { state: "pending" | "failed"; skuId?: number } | null = null;
  let settled = Promise.resolve();
  let resolveSettled: (() => void) | undefined;

  function publishPending() {
    pending(new Map(Array.from(lines, ([skuId, line]) => [skuId, line.desired])));
  }

  function reconcile(skuId?: number) {
    const readVersion = version;
    refresh = { state: "pending", skuId };
    reconciliation("pending");
    void read().then((snapshot) => {
      if (readVersion !== version) return;
      apply(snapshot, skuId);
      refresh = null;
      reconciliation("idle");
    }).catch(() => {
      if (readVersion !== version) return;
      refresh = { state: "failed", skuId };
      reconciliation("failed");
    });
  }

  async function run(skuId: number, line: PendingLine) {
    let refreshLine = false;
    try {
      while (true) {
        const requested = line.desired;
        let snapshot: CustomerCart;
        try {
          snapshot = await write(skuId, requested);
        } catch (error) {
          if (line.desired !== requested) continue;
          refreshLine = fail(skuId, error);
          break;
        }
        if (requested === null) removed(skuId);
        // The server serializes writes, but arrival order can differ from
        // commit order. During overlap only this request's SKU is authoritative.
        apply(snapshot, overlapping ? skuId : undefined);
        if (line.desired === requested) break;
      }
    } finally {
      lines.delete(skuId);
      if (!lines.size && (overlapping || refreshLine)) {
        const refreshSku = overlapping ? undefined : skuId;
        overlapping = false;
        // Sale pricing can depend on the combined quantity across variants.
        // Reconcile after overlap, or refresh only the line after a conflict.
        reconcile(refreshSku);
      }
      publishPending();
      if (!lines.size) {
        resolveSettled?.();
        resolveSettled = undefined;
      }
    }
  }

  return {
    desired: (skuId: number) => lines.get(skuId)?.desired,
    hasPending: () => lines.size > 0,
    whenIdle: () => settled,
    invalidateSnapshot() {
      version += 1;
      refresh = null;
      reconciliation("idle");
    },
    retryReconciliation() {
      if (refresh?.state === "failed" && !lines.size) reconcile(refresh.skuId);
    },
    request(skuId: number, desired: Quantity, confirmed: number) {
      const line = lines.get(skuId);
      if (line) {
        if (line.desired === null || desired === null) return;
        line.desired = desired;
        publishPending();
        return;
      }
      if (desired === confirmed) return;
      version += 1;
      overlapping ||= lines.size > 0 || refresh !== null;
      if (!lines.size) settled = new Promise<void>((resolve) => { resolveSettled = resolve; });
      const next = { desired };
      lines.set(skuId, next);
      publishPending();
      void run(skuId, next);
    },
  };
}
