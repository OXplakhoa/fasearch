import type { ReviewEligibility } from "./review-client.ts";

export type OrderLineReviewView =
  | { kind: "loading" }
  | { kind: "hidden" }
  | { kind: "eligible"; href: string }
  | { kind: "reviewed"; rating: number; href: string };

/**
 * Returns the item indices in an order that should render an OrderLineReview entry:
 * only for COMPLETED orders, and at most once per distinct positive productId (first variant wins).
 */
export function reviewEntryLineIndices(
  orderStatus: string,
  items: ReadonlyArray<{ productId?: number | null }>,
): Set<number> {
  const indices = new Set<number>();
  if (orderStatus !== "COMPLETED") return indices;
  const seen = new Set<number>();
  items.forEach((item, index) => {
    const pid = item.productId;
    if (typeof pid === "number" && Number.isInteger(pid) && pid > 0 && !seen.has(pid)) {
      seen.add(pid);
      indices.add(index);
    }
  });
  return indices;
}

/** Maps /reviews/products/{id}/me eligibility state to the order-line CTA view state. */
export function resolveOrderLineReviewView(
  productId: number,
  state: ReviewEligibility | null | undefined,
): OrderLineReviewView {
  if (state === undefined) return { kind: "loading" };
  if (!state) return { kind: "hidden" };
  if (state.alreadyReviewed && state.myReview) {
    return {
      kind: "reviewed",
      rating: state.myReview.rating,
      href: `/san-pham/${productId}?review=edit#danh-gia`,
    };
  }
  if (!state.canReview) return { kind: "hidden" };
  return { kind: "eligible", href: `/san-pham/${productId}?review=1#danh-gia` };
}
