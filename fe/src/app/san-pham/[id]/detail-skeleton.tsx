"use client";

import Link from "next/link";
import { BackIcon } from "@/components/customer-catalog/catalog-icons";
import { useT } from "@/i18n/provider";
import "@/components/customer-catalog/catalog.css";
import "./detail-skeleton.css";

export function DetailBackLink() {
  const t = useT();
  return <Link className="cat-text-button cat-back" href="/nam"><BackIcon /> {t("nav.products")}</Link>;
}

export function DetailSkeleton() {
  const t = useT();
  return (
    <>
      <span className="pdRouteSkeletonStatus" role="status">{t("Đang tải sản phẩm…")}</span>
      <div className="cat-detail-layout pdRouteSkeleton" aria-busy="true">
        <div className="cat-detail-figure" aria-hidden="true">
          <div className="cat-detail-image-button">
            <div className="cat-detail-image pdRouteSkeletonBlock" />
          </div>
        </div>
        <div className="cat-detail-info" aria-hidden="true">
          <div className="pdRouteSkeletonBlock pdRouteSkeletonBrand" />
          <div className="pdRouteSkeletonBlock pdRouteSkeletonTitle" />
          <div className="pdRouteSkeletonBlock pdRouteSkeletonPrice" />
          <div className="cat-option-options pdRouteSkeletonOptions">
            {[0, 1, 2, 3].map((i) => <span className="pdRouteSkeletonBlock" key={i} />)}
          </div>
          <div className="cat-buy-row">
            <span className="pdRouteSkeletonBlock pdRouteSkeletonQty" />
            <span className="pdRouteSkeletonBlock pdRouteSkeletonAction" />
          </div>
        </div>
      </div>
    </>
  );
}
