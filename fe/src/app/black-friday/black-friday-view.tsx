"use client";

import { CatalogPhoto } from "@/components/ui/catalog-photo";
import { pdpImageIntent } from "@/lib/catalog-image";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { StorefrontShell } from "@/components/storefront/storefront-shell";
import { BfCountdown } from "@/components/promo/bf-countdown";
import { useSaleCampaignStatus } from "@/components/promo/use-black-friday";
import { useSaleRemaining } from "@/components/promo/use-sale-countdown";
import { PixelBubble, BfLiveGuard, PixelCloud, PixelMoon, PixelProgress, PixelRunner, PixelScene, PixelSpark, PixelStars, PixelWordmark, bfPixelFont } from "@/components/promo/bf-pixel";
import { useT } from "@/i18n/provider";
import { CatalogError, formatVnd, type CatalogProduct } from "@/lib/customer-catalog";
import { useHomeMotion } from "@/lib/home-motion";
import {
  LAST_BLACK_FRIDAY_SLUG,
  SALE_PAGE_SIZE,
  fetchSaleCampaign,
  fetchSaleProducts,
  formatSaleRange,
  getCurrentSaleCampaigns,
  saleCategoryName,
  saleDescription,
  saleName,
  selectBlackFriday,
  type SaleCampaign,
  type SaleProductPage,
} from "@/lib/sale-campaign";
import { ProductCard } from "../nam/catalog-listing";
import "@/components/customer-catalog/catalog.css";
import "@/components/promo/bf-night.css";
import "./black-friday.css";

type Grid = { category: number | null; items: CatalogProduct[]; page: number; isLast: boolean; total: number };
type State =
  | { status: "loading" }
  | { status: "missing" }
  | { status: "error" }
  | { status: "ready"; campaign: SaleCampaign; grid: Grid | null; hero: CatalogProduct[] };

const STAGGER_MS = [0, 40, 80, 115, 145, 170] as const;

function toGrid(category: number | null, result: SaleProductPage): Grid {
  return { category, items: result.items, page: result.page, isLast: result.isLast, total: result.totalElements };
}

function HeroPlate({ product, index }: { product: CatalogProduct; index: number }) {
  const [failed, setFailed] = useState(false);
  if (!product.imageUrl || failed) return null;
  const sale = product.sale && !product.sale.soldOut ? product.sale : null;
  return (
    <Link
      href={`/san-pham/${product.id}`}
      className={`bfInv bfInv--${index}`}
      aria-label={`${product.name} — ${formatVnd(sale?.salePrice ?? product.price)}`}
      {...pdpImageIntent(product.imageUrl, `/san-pham/${product.id}`)}
    >
      <span className="bfInvNo" aria-hidden="true">{`0${index + 1}`}</span>
      <span className="bfInvMedia">
        <CatalogPhoto src={product.imageUrl} alt="" sizes="(max-width: 760px) 27vw, 160px" maxWidth={480} loading={index === 0 ? "eager" : "lazy"} fetchPriority={index === 0 ? "high" : undefined} onError={() => setFailed(true)} />
        {sale ? <span className="bfInvOff">−{sale.percent}%</span> : null}
      </span>
      <span className="bfInvTag">
        <strong>{formatVnd(sale?.salePrice ?? product.price)}</strong>
        {sale ? <s>{formatVnd(product.price)}</s> : null}
      </span>
    </Link>
  );
}

export function BlackFridayView() {
  const t = useT();
  const { enabled: motionOn } = useHomeMotion();
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [busyKey, setBusyKey] = useState<number | "more" | null>(null);
  const [gridError, setGridError] = useState(false);
  const request = useRef(0);
  const retry = useRef<{ kind: "category"; category: number | null } | { kind: "more" }>({ kind: "more" });
  const ready = state.status === "ready" ? state : null;
  const campaign = ready?.campaign ?? null;
  const campaignStatus = useSaleCampaignStatus(campaign);
  const liveSlug = campaignStatus === "LIVE" ? campaign?.slug : null;

  useEffect(() => {
    const controller = new AbortController();
    getCurrentSaleCampaigns().catch(() => [])
      .then((campaigns) => fetchSaleCampaign(selectBlackFriday(campaigns, true)?.slug ?? LAST_BLACK_FRIDAY_SLUG, controller.signal))
      .then((campaign) => {
        if (!controller.signal.aborted) setState({ status: "ready", campaign, grid: null, hero: [] });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setState(error instanceof CatalogError && error.status === 404 ? { status: "missing" } : { status: "error" });
      });
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => {
    if (!liveSlug) return;
    const controller = new AbortController();
    void fetchSaleProducts(liveSlug, { page: 0, size: SALE_PAGE_SIZE }, controller.signal)
      .then((first) => {
        if (controller.signal.aborted) return;
        setState((current) => current.status === "ready" && current.campaign.slug === liveSlug
          ? { ...current, grid: toGrid(null, first), hero: first.items.filter((p) => p.imageUrl).slice(0, 3) }
          : current);
      }).catch(() => {
        if (!controller.signal.aborted) setGridError(true);
      });
    return () => controller.abort();
  }, [liveSlug]);

  const pickCategory = useCallback(async (category: number | null) => {
    if (!liveSlug || state.status !== "ready" || !state.grid || state.grid.category === category) return;
    const mine = ++request.current;
    retry.current = { kind: "category", category };
    setBusyKey(category ?? 0);
    setGridError(false);
    try {
      const result = await fetchSaleProducts(liveSlug, { categoryId: category, page: 0, size: SALE_PAGE_SIZE });
      if (request.current !== mine) return;
      setState((current) => (current.status === "ready" ? { ...current, grid: toGrid(category, result) } : current));
    } catch {
      if (request.current === mine) setGridError(true);
    } finally {
      if (request.current === mine) setBusyKey(null);
    }
  }, [state, liveSlug]);

  const loadMore = useCallback(async () => {
    if (!liveSlug || state.status !== "ready" || !state.grid || state.grid.isLast) return;
    const mine = ++request.current;
    retry.current = { kind: "more" };
    const { category, page } = state.grid;
    setBusyKey("more");
    setGridError(false);
    try {
      const result = await fetchSaleProducts(liveSlug, { categoryId: category, page: page + 1, size: SALE_PAGE_SIZE });
      if (request.current !== mine) return;
      setState((current) => current.status === "ready" && current.grid && current.grid.category === category
        ? { ...current, grid: { ...current.grid, items: [...current.grid.items, ...result.items], page: result.page, isLast: result.isLast } }
        : current);
    } catch {
      if (request.current === mine) setGridError(true);
    } finally {
      if (request.current === mine) setBusyKey(null);
    }
  }, [state, liveSlug]);

  const upcoming = campaignStatus === "UPCOMING";
  const ended = campaignStatus === "ENDED";
  const grid = ready?.grid ?? null;
  const range = campaign ? formatSaleRange(t.locale, campaign.startsAt, campaign.endsAt) : "";
  const span = campaign ? Date.parse(campaign.endsAt) - Date.parse(campaign.startsAt) : 0;
  const progress = useSaleRemaining<number | null>(
    liveSlug && campaign ? campaign.endsAt : null,
    campaign?.clockOffsetMs ?? 0,
    (ms) => (span > 0 ? Math.round(Math.min(1, Math.max(0, 1 - Math.max(0, Math.floor(ms / 1000)) * 1000 / span)) * 200) / 200 : null),
    null,
  );

  function retryPage() {
    setGridError(false);
    setState({ status: "loading" });
    setAttempt((n) => n + 1);
  }

  return (
    <StorefrontShell active="/black-friday" themed palette="customer" header="customer">
      <div className={`catPage bfPage ${bfPixelFont.variable}`} data-motion={motionOn ? "on" : "off"}>
        <div className="bfWrap">
          {state.status === "missing" ? (
            <p className="bfState" role="alert">{t("Chiến dịch này hiện không có.")}</p>
          ) : state.status === "error" ? (
            <div className="bfState" role="alert">
              <strong>{t("Không tải được chiến dịch.")}</strong>
              <button type="button" className="bfBtn" onClick={retryPage}>{t("Thử lại")}</button>
            </div>
          ) : state.status === "loading" || (liveSlug && !grid && !gridError) ? (
            <div aria-busy="true"><div className="bfHero bfNight bfSkel" aria-hidden="true" /></div>
          ) : ready && campaign ? (
            <>
              <section
                className={`bfHero bfNight ${bfPixelFont.variable}`}
                aria-labelledby="bf-title"
                aria-description={ended ? undefined : saleDescription(t.lang, campaign) ?? undefined}
                data-state={campaignStatus ?? undefined}
              >
                <span className="bfHud bfHud--tl" aria-hidden="true" />
                <span className="bfHud bfHud--br" aria-hidden="true" />
                <BfLiveGuard />
                <PixelStars />
                <PixelMoon className="bfSkyMoon" />
                <PixelCloud className="bfSkyCloud bfSkyCloud--a" />
                <PixelCloud className="bfSkyCloud bfSkyCloud--b" />
                <PixelSpark className="bfHeroSpark bfHeroSpark--a" />
                <PixelSpark className="bfHeroSpark bfHeroSpark--b bfSpark--w" />
                <PixelSpark className="bfHeroSpark bfHeroSpark--c" />
                <PixelScene className="bfHeroScene" />
                {!ended ? <div className="bfRunLane" aria-hidden="true"><PixelRunner /></div> : null}
                <div className="bfHeroText">
                  {ended ? null : (
                    <p className="bfKicker">
                      <span className="bfKickerPlay" aria-hidden="true" />
                      <span>{upcoming ? t("Sắp diễn ra") : t("Ưu đãi có hạn")}</span>
                      {progress !== null ? <><PixelProgress value={progress} /><span className="bfKickerPct">{Math.round(progress * 100)}%</span></> : null}
                    </p>
                  )}
                  <h1 id="bf-title" className="bfTitle">
                    <span className="bfLockup">
                      <PixelWordmark />
                      {campaign.maxPercent > 0 && !ended ? <PixelBubble text={`-${campaign.maxPercent}%`} /> : null}
                    </span>
                  </h1>
                  {!ended ? <div className="bfChips">
                    {campaign.maxPercent > 0 ? <span className="bfChip">{t("Giảm tới {0}%", [campaign.maxPercent])}</span> : null}
                    <span className="bfChip bfChip--line bfRange">{range}</span>
                  </div> : null}
                  {ended ? (
                    <p className="bfEnded">{t("Chiến dịch đã kết thúc.")}</p>
                  ) : (
                    <div className="bfClock">
                      <p className="bfClockLabel">{upcoming ? t("Bắt đầu sau") : t("Kết thúc sau")}</p>
                      <BfCountdown target={upcoming ? campaign.startsAt : campaign.endsAt} clockOffsetMs={campaign.clockOffsetMs} />
                    </div>
                  )}
                  <div className="bfHeroActions">
                    {liveSlug && grid
                      ? <a className="bfPixBtn" href="#bf-grid">{t("Mua ngay")}<span aria-hidden="true">→</span></a>
                      : <Link className="bfPixBtn" href="/san-pham">{t("Xem sản phẩm")}<span aria-hidden="true">→</span></Link>}
                    {liveSlug ? <Link className="bfPixLink" href="/uu-dai">{t("Mã giảm giá")}</Link> : null}
                  </div>
                </div>
                {liveSlug && ready.hero.length > 0 ? (
                  <div className="bfStage" aria-label={t("Ưu đãi nổi bật")}>
                    {ready.hero.map((product, index) => <HeroPlate key={product.id} product={product} index={index} />)}
                  </div>
                ) : null}
              </section>

              {liveSlug && !grid && gridError ? (
                <p className="bfState" role="alert">
                  {t("Không tải được thêm sản phẩm.")}
                  <button type="button" className="bfBtn" onClick={retryPage}>{t("Thử lại")}</button>
                </p>
              ) : null}
              {liveSlug && grid ? <section id="bf-grid" className="bfShop" aria-label={saleName(t.lang, campaign)}>
                <div className="bfTabs" role="group" aria-label={t("Lọc theo danh mục")}>
                  <button
                    type="button"
                    className="bfTab"
                    aria-pressed={grid.category === null}
                    disabled={busyKey !== null && busyKey !== "more"}
                    onClick={() => void pickCategory(null)}
                  >
                    {t("Tất cả")}<span>{campaign.productCount}</span>
                  </button>
                  {campaign.categories.map((category) => (
                    <button
                      key={category.id}
                      type="button"
                      className="bfTab"
                      aria-pressed={grid.category === category.id}
                      disabled={busyKey !== null && busyKey !== "more"}
                      onClick={() => void pickCategory(category.id)}
                    >
                      {saleCategoryName(t.lang, category)}<span>{category.count}</span>
                    </button>
                  ))}
                </div>

                <div className="bfGridMeta" aria-live="polite">
                  {busyKey !== null && busyKey !== "more" ? t("Đang tải…") : t("{0} sản phẩm", [grid.total])}
                </div>

                {grid.items.length === 0 && busyKey === null ? (
                  <p className="bfState">{t("Chưa có sản phẩm trong mục này.")}</p>
                ) : (
                  <div className={`cat-product-grid bfGrid${busyKey !== null && busyKey !== "more" ? " is-busy" : ""}`}>
                    {grid.items.map((product, index) => (
                      <div
                        key={product.id}
                        className={index < STAGGER_MS.length ? "bfSlot bfSlotEnter" : "bfSlot"}
                        style={index < STAGGER_MS.length ? ({ "--slot-delay": `${STAGGER_MS[index]}ms` } as React.CSSProperties) : undefined}
                      >
                        <ProductCard product={product} showSaleStock />
                      </div>
                    ))}
                  </div>
                )}

                {gridError ? (
                  <p className="bfState" role="alert">
                    {t("Không tải được thêm sản phẩm.")}
                    <button type="button" className="bfBtn" onClick={() => void (retry.current.kind === "more" ? loadMore() : pickCategory(retry.current.category))}>{t("Thử lại")}</button>
                  </p>
                ) : null}
                {!grid.isLast ? (
                  <div className="bfMore">
                    <button type="button" className="bfBtn" disabled={busyKey !== null} onClick={() => void loadMore()}>
                      {busyKey === "more" ? t("Đang tải…") : t("Xem thêm")}
                    </button>
                  </div>
                ) : null}
              </section> : null}
            </>
          ) : null}
        </div>
      </div>
    </StorefrontShell>
  );
}
