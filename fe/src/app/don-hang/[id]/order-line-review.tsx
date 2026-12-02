"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useT } from "@/i18n/provider";
import { fetchMyReviewState, type ReviewEligibility } from "@/lib/review-client";
import { resolveOrderLineReviewView } from "@/lib/order-line-review";
import { Stars } from "@/app/san-pham/[id]/stars";
import "./order-review.css";

/** Review entry for one delivered order line; opens the PDP review form directly. */
export function OrderLineReview({ productId, productName }: { productId: number; productName?: string | null }) {
  const t = useT();
  const [state, setState] = useState<ReviewEligibility | null | undefined>(undefined);
  const name = productName?.trim() || "";

  useEffect(() => {
    const controller = new AbortController();
    fetchMyReviewState(productId, controller.signal)
      .then((value) => { if (!controller.signal.aborted) setState(value); })
      .catch(() => { if (!controller.signal.aborted) setState(null); });
    return () => controller.abort();
  }, [productId]);

  const view = resolveOrderLineReviewView(productId, state);
  if (view.kind === "loading") return <span className="olr olr-pending" aria-hidden="true" />;
  if (view.kind === "hidden") return null;
  if (view.kind === "reviewed") {
    return (
      <span className="olr olr-done">
        <span className="olr-badge">{t("Đã đánh giá")}</span>
        <Stars value={view.rating} size={14} label={t("{0} trên 5 sao", [view.rating])} />
        <Link className="olr-link" href={view.href} aria-label={name ? t("Sửa đánh giá {0}", [name]) : undefined}>{t("Sửa")}</Link>
      </span>
    );
  }
  return <Link className="olr olr-cta" href={view.href} aria-label={name ? t("Đánh giá {0}", [name]) : undefined}>{t("Đánh giá")}</Link>;
}
