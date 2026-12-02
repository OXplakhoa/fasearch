"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useT } from "@/i18n/provider";
import { probeLogoKind, type LogoKind } from "@/lib/logo-alpha";
import {
  brandMonogram,
  loadBrandsWithCounts,
  peekCachedBrands,
  selectTopMenuBrands,
  type MenuBrand,
} from "./brand-menu-data";

type LoadState =
  | { status: "loading"; items: MenuBrand[] }
  | { status: "error"; items: MenuBrand[] }
  | { status: "ready"; items: MenuBrand[] };

function useBrandsMenuData(active: boolean) {
  const [state, setState] = useState<LoadState>(() => {
    const cached = peekCachedBrands();
    return cached ? { status: "ready", items: cached } : { status: "loading", items: [] };
  });
  const [attempt, setAttempt] = useState(0);
  const [logoKinds, setLogoKinds] = useState<Record<string, LogoKind>>({});

  useEffect(() => {
    if (state.status === "ready" && attempt === 0) return;
    if (!active && attempt === 0) return;

    const cached = peekCachedBrands();
    if (cached && attempt === 0) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- sync cached brands immediately when menu opens
      setState({ status: "ready", items: cached });
      return;
    }

    const controller = new AbortController();
    setState((prev) => (prev.status === "ready" ? prev : { status: "loading", items: prev.items }));
    loadBrandsWithCounts(controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) {
          setState({ status: "ready", items });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setState((prev) => (prev.items.length > 0 ? { status: "ready", items: prev.items } : { status: "error", items: [] }));
        }
      });
    return () => controller.abort();
  }, [active, attempt, state.status]);

  useEffect(() => {
    if (state.status !== "ready") return;
    let cancelled = false;
    const top = selectTopMenuBrands(state.items, 16).items;
    for (const brand of top) {
      const src = brand.logoUrl ?? brand.localLogoUrl;
      if (!src || logoKinds[brand.slug]) continue;
      void probeLogoKind(src).then((kind) => {
        if (!cancelled) {
          setLogoKinds((prev) => (prev[brand.slug] ? prev : { ...prev, [brand.slug]: kind }));
        }
      });
    }
    return () => {
      cancelled = true;
    };
  }, [state, logoKinds]);

  const retry = useCallback(() => {
    setAttempt((n) => n + 1);
  }, []);

  return { state, logoKinds, retry };
}

function BrandEmblem({
  brand,
  kind,
  failed,
  onFail,
}: {
  brand: MenuBrand;
  kind?: LogoKind;
  failed: boolean;
  onFail: (slug: string) => void;
}) {
  const src = !failed ? (brand.logoUrl ?? brand.localLogoUrl) : null;
  if (!src) {
    return (
      <span className="chBrandEmblem chBrandEmblemMono" aria-hidden="true">
        <span>{brandMonogram(brand.label)}</span>
      </span>
    );
  }
  if (kind === "alpha") {
    return (
      <span className="chBrandEmblem" aria-hidden="true">
        <span
          className="chBrandMask"
          style={{ ["--brand-logo" as string]: `url("${src}")` }}
        />
      </span>
    );
  }
  return (
    <span className="chBrandEmblem" aria-hidden="true">
      <span className="chBrandPlate">
        {/* eslint-disable-next-line @next/next/no-img-element -- catalog/local brand mark */}
        <img
          src={src}
          alt=""
          loading="eager"
          decoding="async"
          className="chBrandImg"
          onError={() => onFail(brand.slug)}
        />
      </span>
    </span>
  );
}

export function BrandsMegaPanel({
  open,
  instant,
  onSelect,
  onPointerEnter,
  onPointerLeave,
}: {
  open: boolean;
  instant: boolean;
  onSelect: () => void;
  onPointerEnter: (event: React.PointerEvent<HTMLDivElement>) => void;
  onPointerLeave: (event: React.PointerEvent<HTMLDivElement>) => void;
}) {
  const t = useT();
  const { state, logoKinds, retry } = useBrandsMenuData(open);
  const [failedSlugs, setFailedSlugs] = useState<Record<string, boolean>>({});
  const markFailed = useCallback((slug: string) => {
    setFailedSlugs((prev) => (prev[slug] ? prev : { ...prev, [slug]: true }));
  }, []);

  if (!open) return null;

  const { items, activeCount, hasCounts } = selectTopMenuBrands(state.items, 16);

  return (
    <div
      id="ch-brands-panel"
      className="chMegaPanel"
      data-instant={instant ? "true" : "false"}
      role="region"
      aria-label={t("Thương hiệu nổi bật")}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
    >
      <div className="chMegaInner">
        <div className="chMegaHead">
          <span className="chMegaKicker">{t("Thương hiệu nổi bật")}</span>
          <Link className="chMegaHeadLink" href="/bo-suu-tap/thuong-hieu" onClick={onSelect}>
            <span>{t("Xem tất cả thương hiệu")}</span>
            <span aria-hidden="true">→</span>
          </Link>
        </div>

        {state.status === "error" ? (
          <div className="chMegaState" role="alert">
            <span>{t("Không tải được thương hiệu.")}</span>
            <div className="chMegaStateActions">
              <button type="button" className="chMegaRetry" onClick={retry}>
                {t("Thử lại")}
              </button>
              <Link className="chMegaHeadLink" href="/bo-suu-tap/thuong-hieu" onClick={onSelect}>
                {t("Xem tất cả thương hiệu")} →
              </Link>
            </div>
          </div>
        ) : state.status === "loading" ? (
          <ul className="chBrandGrid" aria-busy="true" aria-label={t("Đang tải…")}>
            {Array.from({ length: 16 }, (_, idx) => (
              <li key={idx} aria-hidden="true">
                <span className="chBrandTile chBrandTileSkel">
                  <span className="chBrandEmblem chSkelBox" />
                  <span className="chBrandInfo">
                    <span className="chSkelLine" />
                    <span className="chSkelLine chSkelShort" />
                  </span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <ul className="chBrandGrid">
            {items.map((brand) => (
              <li key={brand.slug}>
                <Link
                  className="chBrandTile"
                  href={`/san-pham?brand=${encodeURIComponent(brand.slug)}`}
                  title={brand.label}
                  onClick={onSelect}
                >
                  <BrandEmblem
                    brand={brand}
                    kind={logoKinds[brand.slug]}
                    failed={Boolean(failedSlugs[brand.slug])}
                    onFail={markFailed}
                  />
                  <span className="chBrandInfo">
                    <span className="chBrandName">{brand.label}</span>
                    {brand.productCount !== null ? (
                      <span className="chBrandCount">
                        {t("{0} sản phẩm", [brand.productCount])}
                      </span>
                    ) : null}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}

        <div className="chMegaFoot">
          <span className="chMegaSummary">
            {state.status === "ready" && hasCounts
              ? t("{0} thương hiệu đang có sản phẩm", [activeCount])
              : null}
          </span>
          <Link className="chMegaAllBtn" href="/bo-suu-tap/thuong-hieu" onClick={onSelect}>
            <span>{t("Xem tất cả thương hiệu")}</span>
            <span aria-hidden="true">→</span>
          </Link>
        </div>
      </div>
    </div>
  );
}

export function MobileBrandsAccordion({
  menuOpen,
  active,
  onNavigate,
}: {
  menuOpen: boolean;
  active?: string;
  onNavigate: () => void;
}) {
  const t = useT();
  const [expanded, setExpanded] = useState(false);
  const { state, logoKinds, retry } = useBrandsMenuData(menuOpen && expanded);
  const [failedSlugs, setFailedSlugs] = useState<Record<string, boolean>>({});
  const markFailed = useCallback((slug: string) => {
    setFailedSlugs((prev) => (prev[slug] ? prev : { ...prev, [slug]: true }));
  }, []);

  const isCurrent = active === "/#thuong-hieu" || active === "/thuong-hieu" || Boolean(active?.startsWith("/bo-suu-tap/thuong-hieu"));
  const { items } = selectTopMenuBrands(state.items, 12);

  return (
    <div className="chMobSection">
      <button
        type="button"
        className="chMobTrigger"
        aria-expanded={expanded}
        aria-controls="ch-mob-brands"
        data-current={isCurrent ? "page" : undefined}
        onClick={() => setExpanded((v) => !v)}
      >
        <span>{t("Thương hiệu")}</span>
        <svg
          className="chMobChevron"
          data-open={expanded ? "true" : "false"}
          aria-hidden="true"
          focusable="false"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m4 6 4 4 4-4" />
        </svg>
      </button>

      {expanded ? (
        <div id="ch-mob-brands" className="chMobSub">
          {state.status === "error" ? (
            <div className="chMobState" role="alert">
              <span>{t("Không tải được thương hiệu.")}</span>
              <button type="button" className="chMegaRetry" onClick={retry}>
                {t("Thử lại")}
              </button>
            </div>
          ) : state.status === "loading" ? (
            <div className="chMobBrandGrid" aria-busy="true">
              {Array.from({ length: 6 }, (_, i) => (
                <span key={i} className="chMobBrandCard chBrandTileSkel" aria-hidden="true">
                  <span className="chBrandEmblem chSkelBox" />
                  <span className="chSkelLine" />
                </span>
              ))}
            </div>
          ) : (
            <div className="chMobBrandGrid">
              {items.map((brand) => (
                <Link
                  key={brand.slug}
                  href={`/san-pham?brand=${encodeURIComponent(brand.slug)}`}
                  className="chMobBrandCard"
                  onClick={onNavigate}
                >
                  <BrandEmblem
                    brand={brand}
                    kind={logoKinds[brand.slug]}
                    failed={Boolean(failedSlugs[brand.slug])}
                    onFail={markFailed}
                  />
                  <span className="chMobBrandName">{brand.label}</span>
                  {brand.productCount !== null ? (
                    <span className="chMobBrandCount">{brand.productCount}</span>
                  ) : null}
                </Link>
              ))}
            </div>
          )}
          <Link className="chMobAllLink" href="/bo-suu-tap/thuong-hieu" onClick={onNavigate}>
            <span>{t("Xem tất cả thương hiệu")}</span>
            <span aria-hidden="true">→</span>
          </Link>
        </div>
      ) : null}
    </div>
  );
}
