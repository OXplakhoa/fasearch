"use client";
import { sourceT } from "@/i18n/translate";
import { useT } from "@/i18n/provider";
import { useSaleExpiry } from "@/components/promo/use-sale-boundaries";
import type { Translator } from "@/i18n/translate";

import { applyListingRestore, rememberListing, takeListingRestore } from "@/lib/listing-scroll";
import Link from "next/link";
import { SaleBadge, SalePrice, SaleStock } from "@/components/promo/sale-price";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { StorefrontShell } from "@/components/storefront/storefront-shell";
import { FavoriteHeart } from "@/components/storefront/favorite-heart";
import { BackIcon, ChevronDownIcon, ForwardIcon } from "@/components/customer-catalog/catalog-icons";
import { useHomeMotion } from "@/lib/home-motion";
import { parseJumpInput, visibleRange } from "@/lib/pagination";
import { optionFingerprint } from "@/lib/study-helpers";
import { KEYWORD_DEBOUNCE_MS, shouldDebounceKeyword, visibleWithActive } from "@/lib/catalog-live";
import { SlideOptions } from "@/components/customer-catalog/slide-options";
import { PriceRange, type PriceBounds, type PriceExtent } from "@/components/customer-catalog/price-range";
import { CatalogPhoto } from "@/components/ui/catalog-photo";
import { pdpImageIntent } from "@/lib/catalog-image";
import {
  CatalogFilterSkeleton,
  CatalogListingHeading,
  CatalogListingSkeleton,
  CatalogLoadingStatus,
  CatalogProductSkeleton,
  type ListingVariant,
} from "@/components/customer-catalog/catalog-listing-skeleton";
import {
  CATALOG_PAGE_SIZE as PAGE_SIZE,
  localizedCategoryName,
  CatalogError,
  fetchCatalogCategories,
  fetchCatalogProducts,
  formatVnd,
  type CatalogCategory,
  type CatalogPage,
  type CatalogProduct,
  fetchCatalogBrands,
  type CatalogBrand,
} from "@/lib/customer-catalog";
import { fetchAttributeFacets, parseAttrTokens, toggleAttrToken, type AttributeFacet } from "@/lib/catalog-enrichment";
import "@/components/customer-catalog/catalog.css";

type Filters = {
  brand: string;
  categoryId: string;
  keyword: string;
  minPrice: string;
  maxPrice: string;
  sort: string;
  /** Catalog attribute filters as `code:value` tokens. */
  attrs: string[];
};

const EMPTY_FILTERS: Filters = { brand: "", categoryId: "", keyword: "", minPrice: "", maxPrice: "", sort: "id,desc", attrs: [] };
const BRAND_VISIBLE_COUNT = 8;
// R5/DESIGN: tập danh mục có thể vượt 11 sau sửa taxonomy — 20 radio sẽ đẩy
// giá/tên/hãng xuống dưới. Cùng mẫu disclosure gọn như hãng: luồng trang
// thường, nút mở rộng rõ ràng, không khay cuộn lồng.

/** Nhãn hãng theo slug canonical: giữ bản sắc MLB Korea, tách bạch
    tham chiếu rỗng "MLB League" — không bao giờ hai nhãn "MLB" trần. */
export function brandLabel(slug: string, name: string): string {
  if (slug === "mlb-korea" && !/korea/i.test(name)) return "MLB Korea";
  if (slug === "mlb" && name.trim().toLowerCase() === "mlb") return "MLB League";
  return name;
}

/** Đọc bộ lọc từ URL — giữ tương thích query cũ (categoryId/brand/keyword/giá/sort/page). */
function filtersFromParams(p: { get: (k: string) => string | null; getAll: (k: string) => string[] }): Filters {
  const num = (k: string) => {
    const raw = p.get(k);
    return raw !== null && raw !== "" && Number.isFinite(Number(raw)) ? raw : "";
  };
  const sort = p.get("sort");
  return {
    brand: /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(p.get("brand") ?? "") ? (p.get("brand") as string) : "",
    categoryId: /^\d+$/.test(p.get("categoryId") ?? "") ? (p.get("categoryId") as string) : "",
    keyword: (p.get("keyword") ?? "").slice(0, 200),
    minPrice: num("minPrice"),
    maxPrice: num("maxPrice"),
    sort: sort === "price,asc" || sort === "price,desc" || sort === "productName,asc" || sort === "productName,desc" ? sort : "id,desc",
    attrs: parseAttrTokens(p.getAll("attr")),
  };
}

const LISTING_IMAGE_SIZES = "(max-width: 480px) calc((100vw - 49px) / 2), (max-width: 760px) calc((100vw - 60px) / 2), (max-width: 900px) calc((91vw - 269px) / 2), (max-width: 1100px) calc((91vw - 288px) / 3), (max-width: 1480px) calc((91vw - 342px) / 3), 333px";

function CatalogImage({ src, alt, sizes, priority }: { src: string | null; alt: string; sizes: string; priority: boolean }) {
  const t = useT();
  const [failed, setFailed] = useState<string>();
  if (!src || failed === src) {
    return (
      <span className="cat-image-fail" role="img" aria-label={t("Không tải được ảnh: {0}", [alt])}>
        {t("Không tải được ảnh sản phẩm")}</span>
    );
  }
  return (
    <CatalogPhoto
      src={src}
      alt={alt}
      sizes={sizes}
      minWidth={160}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : undefined}
      onError={() => setFailed(src)}
    />
  );
}

export function ProductCard({ product, showSaleStock = false, priority = false, imageSizes = LISTING_IMAGE_SIZES }: {
  product: CatalogProduct;
  showSaleStock?: boolean;
  priority?: boolean;
  imageSizes?: string;
}) {
  const t = useT();
  const expired = useSaleExpiry(product.sale?.endsAt);
  const sale = expired ? null : product.sale ?? null;
  const href = `/san-pham/${product.id}`;
  const imageIntent = pdpImageIntent(product.imageUrl, href);
  return (
    <article className={`cat-product-card${sale?.soldOut ? " is-soldout" : ""}`} data-product-id={product.id}>
      <div className="cat-product-photo-wrap">
        <Link className="cat-product-photo" href={href} aria-label={t("Xem {0}", [product.name])} {...imageIntent}>
          <CatalogImage src={product.imageUrl} alt={product.name} sizes={imageSizes} priority={priority} />
        </Link>
        {sale ? <span className="cat-sale-badge"><SaleBadge sale={sale} /></span> : null}
        <FavoriteHeart productId={product.id} productName={product.name} className="cat-favorite" size={18} />
      </div>
      <div className="cat-product-info">
        {product.brandName ? <span className="cat-product-brand">{product.brandName}</span> : null}
        <h3>
          <Link className="cat-product-name" href={href} title={product.name} {...imageIntent}>
            {product.name}
          </Link>
        </h3>
        <span className="cat-product-price"><SalePrice price={product.price} sale={sale} /></span>
        {showSaleStock && sale ? <SaleStock sale={sale} /> : null}
        <p className="cat-product-meta">
          {[localizedCategoryName(t.lang, product.categoryName, product.categoryNameEn), product.material, product.style].filter(Boolean).join(" · ") || t("Thông tin danh mục")}
        </p>
      </div>
    </article>
  );
}

function FilterFields({
  prefix,
  filters,
  brands,
  onBrand,
  facets,
  onAttr,
  categories,
  categoriesLoading,
  categoriesError,
  onRetryCategories,
  onCategory,
  keyword,
  onKeyword,
  onKeywordCompose,
  onKeywordEnter,
  extent,
  extentStatus,
  onPrice,
  onReset,
  onNarrow,
  error,
}: {
  prefix: string;
  filters: Filters;
  keyword: string;
  onKeyword: (value: string) => void;
  onKeywordCompose: (composing: boolean, value?: string) => void;
  onKeywordEnter: () => void;
  extent: PriceExtent | null;
  extentStatus: "loading" | "ready" | "empty";
  onPrice: (next: PriceBounds) => void;
  categories: CatalogCategory[];
  categoriesLoading: boolean;
  categoriesError: string;
  onRetryCategories: () => void;
  onCategory: (value: string) => void;
  brands: CatalogBrand[];
  onBrand: (value: string) => void;
  facets: AttributeFacet[];
  onAttr: (token: string) => void;
  onReset: () => void;
  onNarrow?: () => void;
  error: string;
}) {
  const t = useT();
  const [brandQuery, setBrandQuery] = useState("");
  // R5: chỉ hiển thị tập con hữu ích + nút mở rộng rõ ràng — không khay cuộn lồng.
  const [showAllBrands, setShowAllBrands] = useState(false);
  const [showAllCats, setShowCats] = useState(false);
  // Hàng đang chọn luôn hiển thị, kể cả khi nằm ngoài tập rút gọn.
  const catRows = visibleWithActive(categories, BRAND_VISIBLE_COUNT, (c) => String(c.id) === filters.categoryId, showAllCats);
  const q = brandQuery.trim().toLowerCase();
  // Thu hẹp danh sách hãng ngay trong máy (không gọi mạng, không debounce).
  const brandMatches = brands.filter((brand) => !q || brandLabel(brand.slug, brand.name).toLowerCase().includes(q));
  const brandRows = visibleWithActive(brandMatches, BRAND_VISIBLE_COUNT, (b) => b.slug === filters.brand, !!q || showAllBrands);
  return (
    <>
      <h2>{t("Bộ lọc")}</h2>
      <fieldset className="cat-filter-group">
        <legend>{t("Danh mục")}</legend>
        <SlideOptions
          label={t("Danh mục")}
          activeKey={filters.categoryId || "all"}
          fingerprint={optionFingerprint(["all", ...catRows.map((c) => c.id)])}
        >
          <label className="cat-filter-option" data-active={filters.categoryId === ""}>
            <input type="radio" name={`${prefix}-cat`} checked={filters.categoryId === ""} onChange={() => onCategory("")} />
            <span>{t("Tất cả")}</span>
          </label>
          {catRows.map((category) => (
            <label className="cat-filter-option" key={category.id} data-active={filters.categoryId === String(category.id)}>
              <input
                type="radio"
                name={`${prefix}-cat`}
                checked={filters.categoryId === String(category.id)}
                onChange={() => onCategory(String(category.id))}
              />
              <span>{localizedCategoryName(t.lang, category.name, category.categoryNameEn)}</span>
            </label>
          ))}
        </SlideOptions>
        {!showAllCats && categories.length > catRows.length ? (
          <button
            className="cat-text-button cat-brand-more"
            type="button"
            aria-expanded={showAllCats}
            onClick={() => setShowCats(true)}
          >
            {t("Xem thêm")}{" "}{categories.length - catRows.length} {t.count("danh mục", categories.length - catRows.length)}</button>
        ) : null}
        {categoriesLoading ? <p className="cat-filter-note" role="status">{t("Đang tải danh mục…")}</p> : null}
        {!categoriesLoading && categoriesError ? (
          <p className="cat-filter-note" role="alert">
            {t.text(categoriesError)}{" "}
            <button className="cat-text-button" type="button" onClick={onRetryCategories}>{t("Thử lại danh mục")}</button>
          </p>
        ) : null}
      </fieldset>
      <fieldset className="cat-filter-group">
        <legend>{t("Khoảng giá")}</legend>
        <PriceRange
          extent={extent}
          status={extentStatus}
          value={{ lo: filters.minPrice ? Number(filters.minPrice) : null, hi: filters.maxPrice ? Number(filters.maxPrice) : null }}
          onCommit={onPrice}
          idPrefix={`${prefix}-price`}
        />
      </fieldset>
      <div className="cat-field cat-keyword-field">
        <label htmlFor={`${prefix}-keyword`}>{t("Tìm theo tên")}</label>
        <input
          id={`${prefix}-keyword`}
          className="cat-input"
          type="search"
          autoComplete="off"
          value={keyword}
          maxLength={200}
          onChange={(e) => onKeyword(e.target.value)}
          onCompositionStart={() => onKeywordCompose(true)}
          onCompositionEnd={(e) => onKeywordCompose(false, e.currentTarget.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); onKeywordEnter(); onNarrow?.(); } }}
        />
      </div>
      {brands.length > 0 ? (
        <details className="cat-filter-group cat-brand-group" open={filters.brand !== ""}>
          <summary>
            {t("Thương hiệu")}{filters.brand ? ` · ${brandLabel(filters.brand, brands.find((b) => b.slug === filters.brand)?.name ?? filters.brand)}` : ` · ${brands.length}`}
          </summary>
          <div className="cat-brand-body">
            <label className="cat-brand-search">
              <span className="cat-visually-hidden">{t("Tìm thương hiệu")}</span>
              <input
                className="cat-input"
                type="search"
                placeholder={t("Tìm thương hiệu…")}
                value={brandQuery}
                onChange={(event) => setBrandQuery(event.target.value)}
              />
            </label>
            <SlideOptions
              label={t("Thương hiệu")}
              className="cat-brand-list"
              activeKey={filters.brand || "all"}
              fingerprint={optionFingerprint(["all", ...brandRows.map((b) => b.slug)])}
            >
              <label className="cat-filter-option" data-active={filters.brand === ""}>
                <input type="radio" name={`${prefix}-brand`} checked={filters.brand === ""} onChange={() => onBrand("")} />
                <span>{t("Tất cả")}</span>
              </label>
              {brandRows.map((brand) => (
                <label className="cat-filter-option" key={brand.slug} data-active={filters.brand === brand.slug}>
                  <input
                    type="radio"
                    name={`${prefix}-brand`}
                    checked={filters.brand === brand.slug}
                    onChange={() => onBrand(brand.slug)}
                  />
                  <span>{brandLabel(brand.slug, brand.name)}</span>
                </label>
              ))}
            </SlideOptions>
            {!q && brandMatches.length > BRAND_VISIBLE_COUNT ? (
              <button
                className="cat-text-button cat-brand-more"
                type="button"
                aria-expanded={showAllBrands}
                onClick={() => setShowAllBrands((v) => !v)}
              >
                {showAllBrands ? t("Thu gọn") : t("Xem thêm {0} hãng", [brandMatches.length - brandRows.length])}
              </button>
            ) : null}
            {q && brandMatches.length === 0 ? (
              <p className="cat-filter-note" role="status">{t("Không có hãng nào khớp “")}{brandQuery.trim()}”.</p>
            ) : null}
          </div>
        </details>
      ) : null}
      {facets.map((facet) => {
        const picked = facet.values.filter((v) => filters.attrs.includes(`${facet.attributeCode}:${v.valueCode}`)).length;
        return (
          <details className="cat-filter-group" key={facet.attributeCode} open={picked > 0}>
            <summary>{facet.attributeLabel}{picked ? ` · ${picked}` : ""}</summary>
            <div className="cat-brand-body">
              {facet.values.map((v) => {
                const token = `${facet.attributeCode}:${v.valueCode}`;
                const on = filters.attrs.includes(token);
                return (
                  <label className="cat-filter-option" key={token} data-active={on}>
                    <input type="checkbox" name={`${prefix}-${facet.attributeCode}`} checked={on} onChange={() => onAttr(token)} />
                    <span>{v.valueLabel} <span className="cat-filter-count">{v.count}</span></span>
                  </label>
                );
              })}
            </div>
          </details>
        );
      })}
      {error ? <p className="cat-filter-note" role="alert">{t.text(error)}</p> : null}
      <button className="cat-text-button cat-filter-reset" type="button" onClick={() => { onReset(); onNarrow?.(); }}>
        {t("Xóa bộ lọc")}</button>
    </>
  );
}

function jumpErrorText(code: string, totalPages: number, t: Translator): string {
  if (code === "empty") return t("Vui lòng nhập số trang.");
  if (code === "nan") return t("Chỉ nhập số nguyên dương, ví dụ 27.");
  return t("Nhập số trang từ 1 đến {0}.", [totalPages]);
}

/**
 * Phân trang (giữ nét cũ Direction A, không trùng lặp): ‹ · SỐ TRANG LỚN trong khung góc
 * (chính là ô nhập) · "/ tổng" · vạch tiến độ mảnh · ›. Click/focus để gõ số trang,
 * Enter đi tới (kiểm tra 1…tổng, không clamp ngầm), Esc hoàn lại. 1-based ở UI, 0-based ở API.
 */
function Pagination({
  page,
  totalPages,
  loading,
  onGoto,
}: {
  page: number;
  totalPages: number;
  loading: boolean;
  onGoto: (page0: number) => void;
}) {
  const t = useT();
  function goto(page0: number) {
    // Trang hiện tại: không fetch trùng, không đẩy history thừa.
    if (page0 === page) return;
    onGoto(page0);
  }
  return (
    <nav className="cat-pagination" aria-label={t("Phân trang sản phẩm")}>
      <button
        className="cat-page-btn"
        type="button"
        aria-label={t("Trang trước")}
        disabled={page <= 0 || loading}
        onClick={() => goto(Math.max(0, page - 1))}
      >
        <BackIcon />
      </button>
      {/* key theo trang ⇒ ô nhập luôn bắt đầu từ trang thật hiện tại sau mọi điều hướng. */}
      <PageJump key={`${page}-${totalPages}`} page={page} totalPages={totalPages} loading={loading} onGoto={goto} />
      <button
        className="cat-page-btn"
        type="button"
        aria-label={t("Trang sau")}
        disabled={page + 1 >= totalPages || loading}
        onClick={() => goto(page + 1)}
      >
        <ForwardIcon />
      </button>
    </nav>
  );
}

function PageJump({ page, totalPages, loading, onGoto }: { page: number; totalPages: number; loading: boolean; onGoto: (page0: number) => void }) {
  const t = useT();
  const current = String(page + 1);
  const [jump, setJump] = useState(current);
  const [jumpError, setJumpError] = useState<string | null>(null);
  const errorId = "listing-jump-error";
  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (loading) return;
    const parsed = parseJumpInput(jump, totalPages);
    if (parsed.error) {
      setJumpError(jumpErrorText(parsed.error, totalPages, t));
      return;
    }
    setJumpError(null);
    onGoto((parsed.page as number) - 1);
  }
  return (
    <form className="cat-page-jump" onSubmit={submit}>
      <span className="cat-page-cur">
        <input
          id="listing-jump"
          className="cat-page-cur-input"
          inputMode="numeric"
          autoComplete="off"
          aria-label={t("Trang hiện tại, nhập số trang")}
          value={jump}
          maxLength={10}
          size={Math.max(2, jump.length)}
          aria-describedby={jumpError ? errorId : "listing-jump-hint"}
          aria-invalid={jumpError ? true : undefined}
          onChange={(e) => { setJump(e.target.value); setJumpError(null); }}
          onFocus={(e) => e.currentTarget.select()}
          onBlur={() => { setJump(current); setJumpError(null); }}
          onKeyDown={(e) => { if (e.key === "Escape") { setJump(current); setJumpError(null); e.currentTarget.select(); } }}
        />
        <span className="cat-corner" aria-hidden="true" />
      </span>
      <span className="cat-jump-total" aria-hidden="true">/ {totalPages}</span>
      <span
        className="cat-page-pos"
        role="progressbar"
        aria-label={t("Vị trí trang")}
        aria-valuemin={1}
        aria-valuemax={totalPages}
        aria-valuenow={page + 1}
      >
        <i style={{ width: `${Math.min(100, Math.max(0, ((page + 1) / Math.max(1, totalPages)) * 100))}%` }} />
      </span>
      <span className="cat-visually-hidden" id="listing-jump-hint">{t("trên tổng")}{" "}{totalPages} {" "}{t.count("trang. Nhấn Enter để đi tới trang đã nhập, Esc để hoàn lại.", totalPages)}</span>
      {jumpError ? <p className="cat-jump-error" role="alert" id={errorId}>{t.text(jumpError)}</p> : null}
    </form>
  );
}

const SORT_OPTIONS = [
  { v: "id,desc", label: "Mặc định" },
  { v: "price,asc", label: "Giá thấp đến cao" },
  { v: "price,desc", label: "Giá cao đến thấp" },
  { v: "productName,asc", label: "Tên A–Z" },
  { v: "productName,desc", label: "Tên Z–A" },
];

/**
 * Sắp xếp: custom dropdown cùng ngôn ngữ thị giác với danh mục
 * (khung góc bracket cho mục active, chữ sans). Không còn select native
 * nên không còn ring box indigo dày. Button + listbox, phím mũi tên,
 * Enter/Escape, click ngoài đóng, focus-visible mảnh chỉ cho bàn phím.
 */
function SortDropdown({ value, onChange }: { value: string; onChange: (next: string) => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const optRefs = useRef<Array<HTMLLIElement | null>>([]);
  const { enabled: motionOK } = useHomeMotion();
  const activeIdx = Math.max(0, SORT_OPTIONS.findIndex((o) => o.v === value));
  const active = SORT_OPTIONS[activeIdx];

  function pick(next: string) {
    setOpen(false);
    if (next !== value) onChange(next);
    else btnRef.current?.focus();
  }

  useEffect(() => {
    if (!open) return;
    optRefs.current[activeIdx]?.focus();
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open, activeIdx]);

  function onTriggerKey(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setOpen(true);
    }
  }

  function onOptKey(e: React.KeyboardEvent, idx: number) {
    if (e.key === "ArrowDown") { e.preventDefault(); optRefs.current[(idx + 1) % SORT_OPTIONS.length]?.focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); optRefs.current[(idx - 1 + SORT_OPTIONS.length) % SORT_OPTIONS.length]?.focus(); }
    else if (e.key === "Home") { e.preventDefault(); optRefs.current[0]?.focus(); }
    else if (e.key === "End") { e.preventDefault(); optRefs.current[SORT_OPTIONS.length - 1]?.focus(); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(SORT_OPTIONS[idx].v); btnRef.current?.focus(); }
    else if (e.key === "Escape") { e.preventDefault(); setOpen(false); btnRef.current?.focus(); }
    else if (e.key === "Tab") { setOpen(false); }
  }

  return (
    <div className="cat-sort" ref={rootRef} data-motion={motionOK ? "on" : "off"}>
      <button
        ref={btnRef}
        id="listing-sort"
        type="button"
        className="cat-sort-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={t("Sắp xếp sản phẩm, hiện tại: {0}", [active.label])}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={onTriggerKey}
      >
        <span className="cat-sort-label">{t("Sắp xếp:")}{" "}{t.text(active.label)}</span>
        <span className="cat-sort-chevron" aria-hidden="true" data-open={open}>
          <ChevronDownIcon />
        </span>
      </button>
      {open ? (
        <ul className="cat-sort-menu" role="listbox" aria-label={t("Sắp xếp sản phẩm")}>
          {SORT_OPTIONS.map((o, i) => (
            <li
              key={o.v}
              id={`listing-sort-opt-${o.v}`}
              ref={(el) => { optRefs.current[i] = el; }}
              role="option"
              tabIndex={-1}
              aria-selected={o.v === value}
              data-active={o.v === value}
              className="cat-sort-opt"
              onClick={() => { pick(o.v); btnRef.current?.focus(); }}
              onKeyDown={(e) => onOptKey(e, i)}
            >
              {o.v === value ? <span className="cat-corner" aria-hidden="true" /> : null}
              <span>{t.text(o.label)}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export type { ListingVariant } from "@/components/customer-catalog/catalog-listing-skeleton";

/** URL ?page= is untrusted: only a non-negative integer up to 10000 (same bound as the API route), else page 0. */
export function parsePage(raw: string | null): number {
  return raw && /^\d{1,5}$/.test(raw) ? Math.min(10000, Number(raw)) : 0;
}

const DEFAULT_VARIANT: ListingVariant = { shell: "/san-pham", title: "nav.products" };

function brandShortcuts(pathname: string, brands: CatalogBrand[]) {
  return brands.slice(0, 10).map((brand) => (
    <Link key={brand.slug} href={`${pathname}?brand=${brand.slug}`} className="cat-text-button">{brandLabel(brand.slug, brand.name)}</Link>
  ));
}

export function CatalogListing({ variant = DEFAULT_VARIANT, initialBrands = null }: { variant?: ListingVariant; initialBrands?: CatalogBrand[] | null } = {}) {
  const pathname = usePathname();
  const links = variant.brandLinks && initialBrands?.length ? brandShortcuts(pathname, initialBrands) : undefined;
  return (
    <StorefrontShell active={variant.shell} themed palette="customer" header="customer">
      <div className="catPage">
        <div className="cat-content cat-catalog-content">
          <Suspense fallback={<CatalogListingSkeleton variant={variant} links={links} />}>
            <CatalogListingContent variant={variant} initialBrands={initialBrands} />
          </Suspense>
        </div>
      </div>
    </StorefrontShell>
  );
}

function CatalogListingContent({ variant, initialBrands }: { variant: ListingVariant; initialBrands: CatalogBrand[] | null }) {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const listingUrl = pathname + "?" + params.toString();
  const listingRef = useRef<HTMLElement>(null);
  const [categoryAttempt, setCategoryAttempt] = useState(0);
  const [categorySettled, setCategorySettled] = useState<{ attempt: number; list?: CatalogCategory[]; error?: string }>({ attempt: -1 });
  const categories = categorySettled.attempt === categoryAttempt ? categorySettled.list ?? [] : [];
  const categoriesLoading = categorySettled.attempt !== categoryAttempt;
  const categoryError = categorySettled.attempt === categoryAttempt ? categorySettled.error ?? "" : "";
  const [loadedBrands, setLoadedBrands] = useState(initialBrands);
  const brands = loadedBrands ?? [];
  // R5: bộ lọc là một phần của URL — Back/Forward và chia sẻ link giữ nguyên
  // kết quả server. Khởi tạo lười từ query hiện tại, đồng bộ khi params đổi.
  const [filters, setFilters] = useState<Filters>(() => filtersFromParams(params));
  // Từ khóa đang gõ (chưa commit). Giá không có draft ở đây: PriceRange tự giữ
  // draft tương tác và chỉ commit sau thao tác của người dùng.
  const [keywordDraft, setKeywordDraft] = useState(() => (params.get("keyword") ?? "").slice(0, 200));
  const composingRef = useRef(false);
  const typingSession = useRef(false);
  const [composeEpoch, setComposeEpoch] = useState(0);
  const filtersRef = useRef(filters);
  useEffect(() => { filtersRef.current = filters; });
  const [filterError, setFilterError] = useState("");
  const [page, setPage] = useState(() => parsePage(params.get("page")));
  const [retry, setRetry] = useState(0);
  const mobileFilterRef = useRef<HTMLDetailsElement>(null);
  const reqId = useRef(0);
  const queryKey = JSON.stringify({ filters, page, retry });
  const [settled, setSettled] = useState<{ key: string; data?: CatalogPage; error?: string }>({ key: "" });
  const loading = settled.key !== queryKey;
  const data = settled.key === queryKey ? settled.data ?? null : null;
  const error = settled.key === queryKey ? settled.error ?? "" : "";
  // Giữ kết quả cũ trong lúc refetch (không chớp lưới, không đổi chiều cao).
  const [last, setLast] = useState<{ data: CatalogPage; page: number } | null>(null);
  if (data && data !== last?.data) setLast({ data, page });
  const display = data ?? last?.data ?? null;
  // Trang đã tạo ra `display` (khác `page` đích trong lúc đổi trang chậm): readout + ô trang bám theo cái đang thấy.
  const displayPage = data ? page : last?.page ?? page;
  const initialLoading = (loading && !display) || Boolean(variant.brandLinks && loadedBrands === null);
  // Khoảng giá thật của tập đang xem (bỏ qua bộ lọc giá) — chỉ đọc, giữ giá trị cũ khi đang tải.
  const [extentState, setExtentState] = useState<{ key: string; value: PriceExtent | null }>({ key: "", value: null });
  const [keptExtent, setKeptExtent] = useState<PriceExtent | null>(null);
  const extentKey = `${filters.brand}|${filters.categoryId}|${filters.keyword}`;
  // Điều hướng trang bằng control (khác đổi bộ lọc): khi dữ liệu mới về xong
  // mới cuộn + focus trạng thái — thông báo trang cho AT, không giật khi gõ jump.
  const pagedByNav = useRef(false);
  const statusRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (initialBrands) return;
    const controller = new AbortController();
    // Thương hiệu là metadata thật; danh sách rỗng thì ẩn bộ lọc thay vì bịa.
    fetchCatalogBrands(controller.signal)
      .catch(() => [])
      .then((list) => { if (!controller.signal.aborted) setLoadedBrands(list); });
    return () => controller.abort();
  }, [initialBrands]);

  useEffect(() => {
    const controller = new AbortController();
    fetchCatalogCategories(controller.signal)
      .then((list) => {
        if (controller.signal.aborted) return;
        setCategorySettled({ attempt: categoryAttempt, list });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setCategorySettled({
          attempt: categoryAttempt,
          error: err instanceof CatalogError ? sourceT.error(err) : sourceT("Mạng đang chập chờn. Thử lại nhé."),
        });
      });
    return () => controller.abort();
  }, [categoryAttempt]);

  useEffect(() => {
    const controller = new AbortController();
    const my = ++reqId.current;
    fetchCatalogProducts(
      {
        brand: filters.brand || undefined,
        categoryId: filters.categoryId ? Number(filters.categoryId) : null,
        keyword: filters.keyword,
        minPrice: filters.minPrice ? Number(filters.minPrice) : null,
        maxPrice: filters.maxPrice ? Number(filters.maxPrice) : null,
        page,
        size: PAGE_SIZE,
        sort: filters.sort,
        attrs: filters.attrs,
      },
      controller.signal,
    )
      .then((result) => {
        if (reqId.current !== my) return;
        setSettled({ key: queryKey, data: result });
      })
      .catch((err) => {
        if (controller.signal.aborted || reqId.current !== my) return;
        setSettled({
          key: queryKey,
          error: err instanceof CatalogError ? sourceT.error(err) : sourceT("Mạng đang chập chờn. Thử lại nhé."),
        });
      });
    return () => controller.abort();
  }, [filters, page, retry, queryKey]);

  const [facets, setFacets] = useState<AttributeFacet[]>([]);
  useEffect(() => {
    const c = new AbortController();
    fetchAttributeFacets({ categoryId: filters.categoryId ? Number(filters.categoryId) : null, brand: filters.brand || undefined, keyword: filters.keyword }, c.signal)
      .then((list) => { if (!c.signal.aborted) setFacets(list); });
    return () => c.abort();
    // extentKey gom đúng brand/danh mục/từ khóa ảnh hưởng tới các giá trị còn hàng.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [extentKey]);

  useEffect(() => {
    const c = new AbortController();
    const base = {
      brand: filters.brand || undefined,
      categoryId: filters.categoryId ? Number(filters.categoryId) : null,
      keyword: filters.keyword,
      page: 0,
      size: 1,
    };
    Promise.all([
      fetchCatalogProducts({ ...base, sort: "price,asc" }, c.signal),
      fetchCatalogProducts({ ...base, sort: "price,desc" }, c.signal),
    ])
      .then(([lo, hi]) => {
        if (c.signal.aborted) return;
        const value = lo.items.length && hi.items.length ? { min: lo.items[0].price, max: hi.items[0].price } : null;
        setExtentState({ key: extentKey, value });
        if (value) setKeptExtent(value);
      })
      .catch(() => { if (!c.signal.aborted) setExtentState({ key: extentKey, value: null }); });
    return () => c.abort();
    // extentKey gom đúng các bộ lọc ảnh hưởng thang giá.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [extentKey]);

  function onKeywordCompose(composing: boolean, value?: string) {
    composingRef.current = composing;
    if (!composing) {
      if (value !== undefined) setKeywordDraft(value);
      setComposeEpoch((n) => n + 1);
    }
  }

  function onKeywordEnter() {
    const typed = keywordDraft.trim();
    if (typed !== filtersRef.current.keyword) commit({ ...filtersRef.current, keyword: typed }, 0);
  }

  function queryString(next: Filters, nextPage: number): string {
    const q = new URLSearchParams();
    if (next.brand) q.set("brand", next.brand);
    if (next.categoryId) q.set("categoryId", next.categoryId);
    if (next.keyword) q.set("keyword", next.keyword);
    if (next.minPrice) q.set("minPrice", next.minPrice);
    if (next.maxPrice) q.set("maxPrice", next.maxPrice);
    for (const token of next.attrs) q.append("attr", token);
    if (next.sort !== EMPTY_FILTERS.sort) q.set("sort", next.sort);
    if (nextPage > 0) q.set("page", String(nextPage));
    const qs = q.toString();
    return qs ? `${pathname}?${qs}` : pathname;
  }

  function replaceUrl(next: Filters, nextPage: number) {
    // P2: chi SUA LOI TU DONG moi replace — thay the entry URL hong/het han,
    // khong day them entry de Back khong bao gio ket vong lap.
    router.replace(queryString(next, nextPage), { scroll: false });
  }

  function pushUrl(next: Filters, nextPage: number) {
    // R5: push (explicit user actions) de Back/Forward buoc qua tung trang thai.
    router.push(queryString(next, nextPage), { scroll: false });
  }

  function commit(next: Filters, nextPage = 0) {
    typingSession.current = false;
    setFilters(next);
    setPage(nextPage);
    pushUrl(next, nextPage);
  }

  // P2: sua loi TU DONG (late/out-of-range) dung replace — thay the entry hong,
  // khong day them entry. Moi dieu huong ro rang cua user giu nguyen push.
  function commitReplace(next: Filters, nextPage = 0) {
    setFilters(next);
    setPage(nextPage);
    replaceUrl(next, nextPage);
  }

  function commitReplaceKeyword(cur: Filters, typed: string) {
    // Đổi truy vấn ⇒ về trang 1. Lần commit đầu của một phiên gõ = push (Back về
    // trạng thái trước khi gõ); các lần tinh chỉnh sau = replace (không spam history).
    const first = !typingSession.current;
    if (first) commit({ ...cur, keyword: typed }, 0);
    else commitReplace({ ...cur, keyword: typed }, 0);
    typingSession.current = true;
  }

  // Tìm theo tên: debounce, không commit giữa lúc đang gõ IME, replace (không spam history).
  // compositionend tăng composeEpoch ⇒ đúng một lần hẹn cho chuỗi cuối.
  useEffect(() => {
    const typed = keywordDraft.trim();
    if (!shouldDebounceKeyword(typed, filters.keyword, composingRef.current)) return;
    const id = window.setTimeout(() => {
      const cur = filtersRef.current;
      if (typed !== cur.keyword) commitReplaceKeyword(cur, typed);
    }, KEYWORD_DEBOUNCE_MS);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keywordDraft, composeEpoch, filters.keyword]);

  function gotoPage(nextPage: number) {
    pagedByNav.current = true;
    commit(filters, nextPage);
  }

  // Trang thật đổi xong (không phải đang tải) sau một lần bấm phân trang:
  // đưa đầu kết quả vào tầm nhìn dưới sticky header, focus trạng thái để AT
  // đọc trang mới. Đổi bộ lọc/sort (page reset) không cướp focus.
  const range = display ? visibleRange(displayPage, PAGE_SIZE, display.totalElements) : null;
  useEffect(() => {
    if (pagedByNav.current && !loading && data && data.items.length > 0) {
      pagedByNav.current = false;
      const el = statusRef.current;
      if (el) {
        el.scrollIntoView({ block: "start", behavior: "auto" });
        el.focus({ preventScroll: true });
      }
    }
  }, [page, loading, data]);

  // Listen as soon as the listing returns, including while its data is loading.
  useEffect(() => {
    let cancel: (() => void) | undefined;
    const frame = requestAnimationFrame(() => {
      const scope = listingRef.current;
      const saved = takeListingRestore();
      if (scope && saved) cancel = applyListingRestore(saved, scope);
    });
    return () => {
      cancelAnimationFrame(frame);
      cancel?.();
    };
  }, [listingUrl]);

  const restoreReady = !initialLoading && !loading && !error
    && parsePage(params.get("page")) === page
    && JSON.stringify(filtersFromParams(params)) === JSON.stringify(filters);

  // Late page + bộ lọc thu hẹp (kể cả Back tới URL cũ): server trả rỗng mà
  // vẫn còn trang hợp lệ ⇒ về trang đầu một cách dự đoán được, không kẹt.
  useEffect(() => {
    if (!loading && data && data.items.length === 0 && page > 0 && data.totalPages > 0) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Recover from an out-of-range page reported by the catalogue API.
      commitReplace(filters, 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, data]);

  // Nút Back/Forward của trình duyệt: params đổi ⇒ state theo sau (một nguồn thật).
  useEffect(() => {
    const from = filtersFromParams(params);
    const fromPage = parsePage(params.get("page"));
    const want = JSON.stringify({ ...from, page: fromPage });
    const cur = JSON.stringify({ ...filters, page });
    if (want !== cur) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- đồng bộ params điều hướng ngoài (Back/link) vào state bộ lọc
      setFilters(from);
      setKeywordDraft(from.keyword);
      typingSession.current = false;
      setPage(fromPage);
    }
    // Chỉ đồng bộ theo params ngoài (Back/link); state nội bộ không trigger lại.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  function commitPrice(next: PriceBounds) {
    setFilterError("");
    commit({ ...filters, minPrice: next.lo === null ? "" : String(next.lo), maxPrice: next.hi === null ? "" : String(next.hi) });
  }

  function reset() {
    setKeywordDraft("");
    setFilterError("");
    commit(EMPTY_FILTERS);
  }

  const selectedCategory = categories.find((c) => String(c.id) === filters.categoryId);
  const appliedChips = [
    filters.brand ? { key: "brand", label: brandLabel(filters.brand, brands.find((b) => b.slug === filters.brand)?.name ?? filters.brand) } : null,
    filters.categoryId ? { key: "category", label: selectedCategory ? localizedCategoryName(t.lang, selectedCategory.name, selectedCategory.categoryNameEn) : t("Danh mục") } : null,
    filters.keyword ? { key: "keyword", label: `“${filters.keyword}”` } : null,
    filters.minPrice ? { key: "min", label: t("Từ {0}", [formatVnd(Number(filters.minPrice))]) } : null,
    filters.maxPrice ? { key: "max", label: `${t("Đến")} ${formatVnd(Number(filters.maxPrice))}` } : null,
    ...filters.attrs.map((token) => {
      const [code, value] = token.split(":");
      const label = facets.find((f) => f.attributeCode === code)?.values.find((v) => v.valueCode === value)?.valueLabel ?? value;
      return { key: `attr:${token}`, label };
    }),
  ].filter(Boolean) as Array<{ key: string; label: string }>;
  const appliedFilters = appliedChips.length ? (
    <div className="cat-applied-row">
      {appliedChips.map((chip) => (
        <button
          className="cat-chip"
          type="button"
          key={chip.key}
          disabled={initialLoading}
          onClick={() => {
            if (chip.key === "brand") commit({ ...filters, brand: "" });
            else if (chip.key === "category") commit({ ...filters, categoryId: "" });
            else if (chip.key === "keyword") {
              setKeywordDraft("");
              commit({ ...filters, keyword: "" });
            } else if (chip.key.startsWith("attr:")) commit({ ...filters, attrs: filters.attrs.filter((a) => `attr:${a}` !== chip.key) });
            else if (chip.key === "min") commit({ ...filters, minPrice: "" });
            else commit({ ...filters, maxPrice: "" });
          }}
        >
          {chip.label} {t("×")}
        </button>
      ))}
    </div>
  ) : null;

  const filterProps = {
    filters,
    brands,
    onBrand: (brand: string) => commit({ ...filters, brand }),
    facets,
    onAttr: (token: string) => commit({ ...filters, attrs: toggleAttrToken(filters.attrs, token) }),
    keyword: keywordDraft,
    onKeyword: setKeywordDraft,
    onKeywordCompose,
    onKeywordEnter,
    // Đang tải: giữ thang cũ (không chớp); lần đầu: trạng thái loading có chỗ dành sẵn.
    extent: extentState.key === extentKey ? extentState.value : keptExtent,
    extentStatus: (extentState.key !== extentKey ? (keptExtent ? "ready" : "loading") : extentState.value ? "ready" : "empty") as "loading" | "ready" | "empty",
    onPrice: commitPrice,
    categories,
    categoriesLoading,
    categoriesError: categoryError,
    onRetryCategories: () => setCategoryAttempt((n) => n + 1),
    onCategory: (categoryId: string) => commit({ ...filters, categoryId }),
    onReset: reset,
    error: filterError,
  };

  const links = [
    ...(variant.links ?? []).map((link) => {
      const category = categories.find((c) => c.id === link.categoryId);
      const label = link.categoryId === undefined ? t.text(link.label)
        : localizedCategoryName(t.lang, category?.name ?? link.label, category?.categoryNameEn ?? null);
      return <Link key={link.href} href={link.href} className="cat-text-button">{label}</Link>;
    }),
    ...(variant.brandLinks ? brandShortcuts(pathname, brands) : []),
  ];
  return (
    <>
      <CatalogListingHeading variant={variant} pending={initialLoading} links={links.length > 0 ? links : undefined} />
      {initialLoading ? <CatalogLoadingStatus /> : null}
      <div className="cat-listing-layout">
        <aside className="cat-filter-panel cat-filter-desktop" aria-label={t("Bộ lọc")}>
          {initialLoading ? <CatalogFilterSkeleton /> : <FilterFields prefix="desktop" {...filterProps} />}
        </aside>
        <section ref={listingRef} className="cat-listing-products" aria-label={t("Danh sách sản phẩm")} aria-busy={initialLoading || loading} data-restore-ready={restoreReady}>
          {initialLoading ? <CatalogProductSkeleton appliedFilters={appliedFilters} /> : <>
            <details
              className="cat-filter-mobile"
              ref={mobileFilterRef}
              onKeyDown={(e) => { if (e.key === "Escape") e.currentTarget.removeAttribute("open"); }}
            >
              <summary>
                {appliedChips.length ? (
                  <>
                    <span aria-hidden="true">{t("Bộ lọc")}</span>
                    <span className="cat-filter-count" aria-hidden="true">{appliedChips.length}</span>
                    <span className="cat-visually-hidden">{t("Bộ lọc, {0} đang áp dụng", [appliedChips.length])}</span>
                  </>
                ) : t("Bộ lọc")}
              </summary>
              <div className="cat-mobile-filter-body">
                <FilterFields
                  prefix="mobile"
                  {...filterProps}
                  onNarrow={() => mobileFilterRef.current?.removeAttribute("open")}
                />
              </div>
            </details>
            <div className="cat-listing-tools">
              <span className="cat-result-count" role="status" tabIndex={-1} ref={statusRef}>
                {display ? `${range ? t("{0}–{1} trên {2} sản phẩm", [range.from, range.to, display.totalElements]) : t("{0} sản phẩm", [display.totalElements])}${loading ? t(" · Đang cập nhật…") : ""}` : null}
              </span>
              <div className="cat-sort-control">
                <SortDropdown value={filters.sort} onChange={(sort) => commit({ ...filters, sort })} />
              </div>
            </div>
            {appliedFilters}
            {error ? (
              <div className="cat-status cat-error" role="alert">
                {t.text(error)}{" "}
                <button className="cat-text-button" type="button" onClick={() => setRetry((n) => n + 1)}>{t("Thử lại")}</button>
              </div>
            ) : !display ? null : display.items.length === 0 && !loading ? (
              <div className="cat-empty">
                <h2>{t("Không có sản phẩm")}</h2>
                <p>{t("Thử bỏ bớt bộ lọc hoặc chọn danh mục khác.")}</p>
                <button className="cat-text-button" type="button" onClick={reset}>{t("Xóa bộ lọc")}</button>
              </div>
            ) : (
              <div
                className="cat-results"
                data-refetching={loading}
                onClickCapture={(e) => {
                  if (loading || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                  const link = (e.target as Element).closest<HTMLAnchorElement>('a[href^="/san-pham/"]');
                  const id = Number(link?.getAttribute("href")?.split("/")[2]);
                  if (Number.isFinite(id) && id > 0) rememberListing(id);
                }}
              >
                <div className="cat-product-grid">
                  {display.items.map((product, index) => <ProductCard product={product} key={product.id} priority={index === 0} />)}
                </div>
                {display.totalPages > 1 ? (
                  <Pagination page={displayPage} totalPages={display.totalPages} loading={loading} onGoto={gotoPage} />
                ) : null}
              </div>
            )}
          </>}
        </section>
      </div>
    </>
  );
}
