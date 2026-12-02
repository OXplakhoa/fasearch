import type { ReactNode } from "react";
import { useT } from "@/i18n/provider";
import { CATALOG_PAGE_SIZE } from "@/lib/customer-catalog";
import { SLOW_LOAD_MS } from "@/lib/catalog-live";
import "./catalog-listing-skeleton.css";

export type ListingVariant = {
  shell: string;
  title: string;
  links?: Array<{ label: string; href: string; categoryId?: number }>;
  note?: string;
  brandLinks?: boolean;
};

export function CatalogListingHeading({ variant, pending, links }: { variant: ListingVariant; pending?: boolean; links?: ReactNode }) {
  const t = useT();
  const stacked = variant.note || variant.links?.length || variant.brandLinks;
  return (
    <div className={`cat-head cat-head-compact${stacked ? " cat-head-stacked" : ""}`}>
      <h1><span className={pending ? "cat-scan-heading" : undefined}>{t.text(variant.title)}</span></h1>
      {variant.note ? <p className="cat-head-note">{t.text(variant.note)}</p> : null}
      {stacked && links ? <p className="cat-head-links">{links}</p> : null}
    </div>
  );
}

export function CatalogLoadingStatus() {
  const t = useT();
  return <span className="cat-visually-hidden" role="status">{t("Đang tải sản phẩm…")}</span>;
}

export function CatalogFilterSkeleton() {
  return (
    <div className="cat-scan-sidebar" aria-hidden="true">
      <span className="cat-scan-block cat-scan-filter-title" />
      <span className="cat-scan-block cat-scan-filter-label" />
      <div className="cat-scan-options">
        {[58, 94, 72, 113, 87, 105, 77, 96, 68].map((width) => (
          <span key={width} className="cat-scan-option">
            <span className="cat-scan-radio" />
            <span className="cat-scan-block" style={{ width }} />
          </span>
        ))}
      </div>
      <span className="cat-scan-block cat-scan-filter-label" />
      <div className="cat-scan-range" />
    </div>
  );
}

export function CatalogProductSkeleton({ appliedFilters }: { appliedFilters?: ReactNode }) {
  return (
    <div className="cat-scan-products" aria-hidden="true">
      <div className="cat-filter-mobile">
        <div className="cat-scan-mobile-filter"><span className="cat-scan-block" /></div>
      </div>
      <div className="cat-listing-tools">
        <span className="cat-scan-block cat-scan-result" />
        <span className="cat-sort-trigger cat-scan-sort"><span className="cat-scan-block" /></span>
      </div>
      {appliedFilters}
      <div className="cat-product-grid">
        {Array.from({ length: CATALOG_PAGE_SIZE }, (_, index) => (
          <div className="cat-product-card cat-scan-card" key={index}>
            <div className="cat-product-photo cat-scan-photo">
              <div className="cat-scan-frame">
                <span className="cat-scan-sweep" style={{ animationDelay: `${SLOW_LOAD_MS + Math.min(index, 5) * 45}ms` }} />
              </div>
            </div>
            <div className="cat-product-info">
              <div className="cat-product-brand cat-scan-brand"><span className="cat-scan-block" /></div>
              <div className="cat-product-name cat-scan-name"><span className="cat-scan-block" /><span className="cat-scan-block" /></div>
              <div className="cat-product-price cat-scan-price"><span className="cat-scan-block" /></div>
              <div className="cat-product-meta cat-scan-meta"><span className="cat-scan-block" /></div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function CatalogListingSkeleton({ variant, links }: { variant: ListingVariant; links?: ReactNode }) {
  return (
    <>
      <CatalogLoadingStatus />
      <div aria-busy="true">
        <CatalogListingHeading variant={variant} pending links={links} />
        <div className="cat-listing-layout">
          <div className="cat-filter-panel cat-filter-desktop"><CatalogFilterSkeleton /></div>
          <div className="cat-listing-products"><CatalogProductSkeleton /></div>
        </div>
      </div>
    </>
  );
}
