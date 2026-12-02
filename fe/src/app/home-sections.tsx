"use client";
import { AI_COMBINED_ENABLED } from "@/lib/ai-full";
import { useT } from "@/i18n/provider";
import type { TranslationKey } from "@/i18n/translate";

import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { formatJournalDate, getLatestArticles } from "@/content/journal/articles";
import { Icon, type UiIcon } from "@/components/ui/icon";
import { CatalogPhoto } from "@/components/ui/catalog-photo";
import { ProductCard } from "@/components/storefront/product-card";
import { PriceTag } from "@/components/storefront/price-tag";
import { localizedCategoryName } from "@/lib/customer-catalog";
import { pdpImageIntent } from "@/lib/catalog-image";
import knitPhoto from "../../public/home/material-knit.webp";
import fleecePhoto from "../../public/home/material-fleece.webp";
import leatherPhoto from "../../public/home/material-leather.webp";
import {
  HOME_DEMO_SNAPSHOT,
  HOME_HERO_LOOK_SNAPSHOT,
  HOME_PHOTO_SNAPSHOT,
  parseHomeFeed,
  type HomeFeed,
  type HomeFeedProduct,
} from "@/lib/home-feed";
import {
  DEMO_HOLD_MS,
  HOME_DEMO,
  HOME_DEMO_STEPS,
  INITIAL_DEMO_STAGE,
  demoStepIndex,
  nextDemoStage,
  resolveShownDemoStage,
  type DemoStage,
  type HomeDemoStep,
} from "./home-data";
import "./home.css";
import "@/components/storefront/listing.css";
import { BrandStrip } from "@/components/home/brand-strip";
import { HeroCarousel } from "@/components/home/hero-carousel";
import { HomeAiSection } from "@/components/home/home-ai-section";
import { BlackFridayTeaser } from "@/components/promo/black-friday-teaser";
import { useBlackFridayProducts } from "@/components/promo/use-black-friday";
import { useStorefrontSale } from "@/components/promo/storefront-sale-provider";
import { MaterialShowcase } from "@/components/home/material-showcase";
import { CollectionCard } from "@/app/bo-suu-tap/collection-card";
import { THREAD_PATH } from "@/app/bo-suu-tap/season";
import { HOME_MATERIAL_SHOWCASES, type MaterialShowcaseId } from "@/lib/home-feed";
import { useHomeMotion } from "@/lib/home-motion";

// CONTROL-CANVAS-03 — B2 “draped thread” lấy nguyên văn từ 6fdbcee
// (assets/draped-thread-b2.svg, THREADLINE_PATHS.b2) + union bounds của fitter.
const HOME_THREAD_PATH_B2 =
  "M108,332 C240,350 390,260 500,220 C610,180 728,230 714,292 C700,354 570,347 522,318 C474,289 475,223 486,178";
const HOME_THREAD_BOUNDS = { left: 108, top: 155, right: 728, bottom: 363 } as const;

/**
 * Canvas B2 tĩnh, Home-only: port `positionThreadline()` của bản đã duyệt.
 * Đặt trong khe giữa banner và khối danh mục, nửa phải; ẩn khi thiếu chỗ —
 * không thêm padding để ép hiển thị, không motion.
 */
function HomeCanvasB2() {
  const layerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const layer = layerRef.current;
    const home = layer?.closest<HTMLElement>(".hmHome");
    if (!layer || !home) return;

    let queued = false;

    const position = () => {
      if (!layer.isConnected) return;
      layer.dataset.fit = "none";
      layer.dataset.reason = "off";

      const homeRect = home.getBoundingClientRect();
      const at = (selector: string) => {
        const el = home.querySelector<HTMLElement>(selector);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { top: r.top - homeRect.top, bottom: r.bottom - homeRect.top, left: r.left - homeRect.left, right: r.right - homeRect.left, width: r.width };
      };

      const banner = at(".hmAi") ?? at(".bfTeaser") ?? at(".hmCarouselViewport");
      const next = at(".hmCats .hmSecHead");
      if (!banner || !next) {
        layer.dataset.reason = "landmarks-missing";
        return;
      }

      const top = banner.bottom + 6;
      const bottom = next.top + 6;
      // Mobile: khe hẹp hơn nên cho sợi chỉ trải rộng hơn sang phải.
      const narrow = banner.width < 700;
      const left = banner.left + banner.width * (narrow ? 0.3 : 0.42);
      const right = banner.right - banner.width * (narrow ? 0.02 : 0.16);
      const center = left + (right - left) * 0.5;

      const inkWidth = HOME_THREAD_BOUNDS.right - HOME_THREAD_BOUNDS.left;
      const inkHeight = HOME_THREAD_BOUNDS.bottom - HOME_THREAD_BOUNDS.top;
      const scale = Math.min(360 / 800, (bottom - top) / inkHeight, (right - left) / inkWidth);
      if (!Number.isFinite(scale) || scale * 800 < 168) {
        layer.dataset.reason = "insufficient-space";
        return;
      }

      const paintLeft = Math.min(Math.max(center - (inkWidth * scale) / 2, left), right - inkWidth * scale);
      layer.style.setProperty("--hm-thread-left", `${(paintLeft - HOME_THREAD_BOUNDS.left * scale).toFixed(2)}px`);
      layer.style.setProperty("--hm-thread-top", `${(top + (bottom - top - inkHeight * scale) / 2 - HOME_THREAD_BOUNDS.top * scale).toFixed(2)}px`);
      layer.style.setProperty("--hm-thread-width", `${(800 * scale).toFixed(2)}px`);
      layer.style.setProperty("--hm-thread-height", `${(500 * scale).toFixed(2)}px`);
      layer.dataset.fit = "visible";
      layer.dataset.reason = "after-hero";
    };

    const queue = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        position();
      });
    };

    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(queue);
    observer?.observe(home);
    queue();
    window.addEventListener("resize", queue);
    document.fonts?.ready.then(queue).catch(() => {});

    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", queue);
    };
  }, []);

  return (
    <div className="hmCanvas" aria-hidden="true" data-fit="none" data-reason="off" ref={layerRef}>
      <svg className="hmThreadline" viewBox="0 0 800 500" preserveAspectRatio="xMidYMid meet" focusable="false" aria-hidden="true">
        <path
          d={HOME_THREAD_PATH_B2}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </div>
  );
}

/** Ảnh sản phẩm thật, khung tỉ lệ cố định; lỗi tải → khung trống trung tính (không icon vỡ). */
function ProductThumb({ src, alt, className, sizes, maxWidth }: { src: string | null; alt: string; className: string; sizes: string; maxWidth: number }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className={className}>
      {src && !failed ? (
        <CatalogPhoto src={src} alt={alt} sizes={sizes} maxWidth={maxWidth} onError={() => setFailed(true)} />
      ) : null}
    </span>
  );
}

/** Rail sản phẩm: cuộn ngang có snap; nút mũi tên trên desktop. */
function ProductRail({
  id,
  kicker,
  title,
  link,
  products,
  status,
  onRetry,
}: {
  id: string;
  kicker: string;
  title: string;
  link: { href: string; label: string };
  products: HomeFeedProduct[];
  status: "loading" | "error" | "ready";
  onRetry: () => void;
}) {
  const t = useT();
  const trackRef = useRef<HTMLUListElement | null>(null);
  const [edge, setEdge] = useState<{ start: boolean; end: boolean }>({ start: true, end: false });

  const measure = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    setEdge({ start: el.scrollLeft <= 4, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 });
  }, []);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const frame = requestAnimationFrame(measure);
    el.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, [measure, products.length]);

  function page(direction: 1 | -1) {
    const el = trackRef.current;
    if (!el) return;
    const reduce = document.documentElement.dataset.motion === "off" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: direction * el.clientWidth * 0.9, behavior: reduce ? "auto" : "smooth" });
  }

  const titleId = `hm-${id}-title`;
  return (
    <section className="hmRail" aria-labelledby={titleId}>
      <div className="hmSecHead">
        <div>
          <p className="hmKicker">{kicker}</p>
          <h2 className="hmSectionTitle" id={titleId}>{title}</h2>
        </div>
        <div className="hmRailTools">
          <Link className="hmSecLink" href={link.href}>{link.label}</Link>
          {status === "ready" && products.length > 0 ? (
            <span className="hmRailArrows">
              <button type="button" className="hmRailArrow hmRailPrev" onClick={() => page(-1)} disabled={edge.start} aria-label={t("Xem các sản phẩm trước")}>
                <Icon name="arrowRight" size={16} />
              </button>
              <button type="button" className="hmRailArrow" onClick={() => page(1)} disabled={edge.end} aria-label={t("Xem thêm sản phẩm")}>
                <Icon name="arrowRight" size={16} />
              </button>
            </span>
          ) : null}
        </div>
      </div>

      {status === "error" ? (
        <div className="hmState hmStateError" role="alert">
          <strong>{t("Không tải được sản phẩm")}</strong>
          <span>{t("Không tải được sản phẩm. Vui lòng thử lại.")}</span>
          <button className="hmCta hmCtaBrand hmRetry" type="button" onClick={onRetry}>{t("Thử lại")}</button>
        </div>
      ) : status === "loading" ? (
        <ul className="hmRailTrack" aria-hidden="true">
          {Array.from({ length: 6 }, (_, i) => (
            <li key={i} className="hmRailItem"><span className="hmRailSkel" /></li>
          ))}
        </ul>
      ) : products.length === 0 ? (
        <p className="hmState" role="status">
          <strong>{t("Danh mục đang trống")}</strong>
          {t("Sản phẩm mới sẽ sớm có mặt. Ghé lại sau nhé.")}
        </p>
      ) : (
        <ul className="hmRailTrack" ref={trackRef}>
          {products.map((p) => (
            <li key={p.id} className="hmRailItem">
              <ProductCard
                imageSizes="(max-width: 520px) calc((100vw - 46px) / 2.15), (max-width: 1040px) calc((100vw - 78px) / 3.2), 240px"
                product={{
                  id: p.id,
                  name: p.name,
                  price: p.price,
                  sale: p.sale,
                  image: p.imageUrl ?? undefined,
                  href: `/san-pham/${p.id}`,
                }}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const MATERIAL_SHOWCASE_META: Record<MaterialShowcaseId, {
  kicker: TranslationKey;
  title: TranslationKey;
  lede: TranslationKey;
  image: StaticImageData;
  imageAlt: TranslationKey;
  bleed: "full" | "contained";
  align: "left" | "right";
  objectPosition: string;
  objectPositionMobile: string;
  lookProductIds: readonly number[];
}> = {
  knitwear: {
    kicker: "Chất liệu · 01",
    title: "Đồ len & dệt kim",
    lede: "Cardigan và áo dệt kim mềm mịn, giữ ấm nhẹ cho ngày se lạnh.",
    image: knitPhoto,
    imageAlt: "Hai người mẫu mặc áo cardigan len kem và be trên nền xanh hải quân",
    bleed: "full",
    align: "left",
    objectPosition: "72% 5%",
    objectPositionMobile: "68% 2%",
    lookProductIds: [197, 2608],
  },
  fleece: {
    kicker: "Chất liệu · 02",
    title: "Đồ nỉ",
    lede: "Hoodie và áo nỉ chần bông phom rộng, thoải mái cho mọi chuyển động.",
    image: fleecePhoto,
    imageAlt: "Hai người mẫu mặc áo khoác nỉ lông cừu và bộ nỉ xám phom rộng",
    bleed: "contained",
    align: "right",
    objectPosition: "28% 8%",
    objectPositionMobile: "16% 6%",
    lookProductIds: [2274, 2194, 2195],
  },
  leather: {
    kicker: "Chất liệu · 03",
    title: "Đồ da",
    lede: "Áo khoác, túi và giày da sắc nét, bền dáng theo năm tháng.",
    image: leatherPhoto,
    imageAlt: "Người mẫu mặc áo khoác da đen mờ, túi đeo chéo da và giày da trắng nâu",
    bleed: "full",
    align: "left",
    objectPosition: "74% 24%",
    objectPositionMobile: "73% 8%",
    lookProductIds: [2278, 538, 3096],
  },
};

const TRUST: Array<{ icon: UiIcon; title: TranslationKey; note: TranslationKey; href?: string }> = [
  { icon: "search", title: "Mô tả hoặc chọn ảnh", note: "Tìm bằng chữ hoặc ảnh." },
  { icon: "check", title: "Thanh toán khi nhận hàng", note: "Trả tiền mặt cho người giao khi đơn tới." },
  { icon: "box", title: "Cập nhật tồn kho liên tục", note: "Biết ngay món nào còn hàng." },
  { icon: "truck", title: "Phí vận chuyển rõ ràng", note: "Thấy phí giao trước khi đặt." },
  { icon: "ticket", title: "Tiết kiệm hơn với voucher", note: "Nhập mã khi thanh toán để được giảm.", href: "/uu-dai" },
  { icon: "spark", title: "Điểm thưởng cho mỗi đơn", note: "Tích điểm, dùng khi thanh toán.", href: "/tai-khoan/diem-thuong" },
];

export function HomeSections() {
  const t = useT();
  const campaign = useStorefrontSale();
  const campaignProducts = useBlackFridayProducts(campaign);
  const [feed, setFeed] = useState<HomeFeed | null>(null);
  const [feedError, setFeedError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const { enabled: motionOn } = useHomeMotion();

  // Demo: luôn khởi đầu tại bước 01 (Mô tả) để khớp thứ tự 01 → 02 → 03.
  const [stage, setStage] = useState<DemoStage>(INITIAL_DEMO_STAGE);
  const [manual, setManual] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const [focusPaused, setFocusPaused] = useState(false);
  const [demoInView, setDemoInView] = useState(false);
  const [docHidden, setDocHidden] = useState(false);
  const [typed, setTyped] = useState(0);
  const [attention, setAttention] = useState(0);
  const demoRef = useRef<HTMLElement | null>(null);
  const homeRef = useRef<HTMLDivElement | null>(null);
  const stepRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/catalog/home", { cache: "no-store", signal: controller.signal, headers: { accept: "application/json" } })
      .then(async (response) => {
        const payload = (await response.json().catch(() => null)) as { success?: boolean; result?: unknown } | null;
        const parsed = response.ok && payload?.success ? parseHomeFeed(payload.result) : null;
        if (controller.signal.aborted) return;
        if (parsed) setFeed(parsed);
        else setFeedError(true);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFeedError(true);
      });
    return () => controller.abort();
  }, [reloadKey]);

  const retry = useCallback(() => {
    setFeed(null);
    setFeedError(false);
    setReloadKey((k) => k + 1);
  }, []);

  useEffect(() => {
    const onVisibility = () => setDocHidden(document.visibilityState === "hidden");
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  useEffect(() => {
    const node = demoRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      setDemoInView(entries.some((entry) => entry.isIntersecting && entry.intersectionRatio >= 0.3));
    }, { threshold: [0, 0.3] });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // Hero entrance (giữ chuỗi 650ms của bản đã duyệt) — áp cho slide đầu của banner.
  useEffect(() => {
    const root = homeRef.current?.querySelector<HTMLElement>(".hmCarousel");
    if (!root || !motionOn) return;
    const parts: Array<[string, Keyframe[], number, number]> = [
      [".hmSlide[data-active='true'] .hmSlideCopy", [{ opacity: 0.55, transform: "translate3d(0,10px,0)" }, { opacity: 1, transform: "translate3d(0,0,0)" }], 1000, 0],
      [".hmSlide[data-active='true'] .hmSlideTitle", [{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0 0 0)" }], 900, 140],
      [".hmSlide[data-active='true'] .hmSlideLede", [{ opacity: 0.72, transform: "translate3d(0,5px,0)" }, { opacity: 1, transform: "translate3d(0,0,0)" }], 600, 260],
      [".hmSlide[data-active='true'] .hmSlideCta", [{ opacity: 0.9, transform: "translate3d(0,4px,0)" }, { opacity: 1, transform: "translate3d(0,0,0)" }], 420, 380],
      [".hmCarouselViewport", [{ clipPath: "inset(0 0 100% 0)" }, { clipPath: "inset(0 0 0 0)" }], 1100, 0],
    ];
    const animations: Animation[] = [];
    for (const [selector, frames, duration, delay] of parts) {
      const el = root.querySelector(selector);
      if (el) animations.push(el.animate(frames, { duration, delay, easing: "cubic-bezier(0.23,1,0.32,1)", fill: "backwards" }));
    }
    const finish = () => animations.forEach((a) => a.finish());
    root.addEventListener("focusin", finish, { once: true });
    const settle = window.setTimeout(finish, 1240);
    return () => {
      window.clearTimeout(settle);
      root.removeEventListener("focusin", finish);
      animations.forEach((a) => a.cancel());
    };
  }, [motionOn]);

  const queryText = t.text(HOME_DEMO.query);
  const autoPaused = userPaused || focusPaused || docHidden || !demoInView || !motionOn;

  // Vòng tự chạy lặp; dừng khi chọn tay, tạm dừng, ẩn tab, ngoài khung nhìn, giảm/tắt chuyển động.
  useEffect(() => {
    if (manual || autoPaused || stage === "typing") return;
    const hold = DEMO_HOLD_MS[stage];
    const next = nextDemoStage(stage);
    if (hold === undefined || !next) return;
    const id = window.setTimeout(() => {
      if (next === "typing") setTyped(0);
      if (next === "result") setAttention((n) => n + 1);
      setStage(next);
    }, hold);
    return () => window.clearTimeout(id);
  }, [stage, manual, autoPaused]);

  // Gõ chữ 55ms/ký tự rồi giữ 400ms trước khi sang bước kế.
  useEffect(() => {
    if (stage !== "typing" || manual || autoPaused) return;
    if (typed >= queryText.length) {
      const done = window.setTimeout(() => setStage("tags"), 400);
      return () => window.clearTimeout(done);
    }
    const tick = window.setTimeout(() => setTyped((n) => Math.min(queryText.length, n + 1)), 55);
    return () => window.clearTimeout(tick);
  }, [stage, typed, manual, autoPaused, queryText]);

  // Tắt/giảm chuyển động: giữ tĩnh ở bước 01 (hoặc bước người dùng vừa chọn).
  const shownStage: DemoStage = resolveShownDemoStage(stage, motionOn, manual);

  function selectStep(next: HomeDemoStep) {
    setManual(true);
    setUserPaused(false);
    setStage(next === "describe" ? "describe" : next === "suggest" ? "suggest" : "complete");
    stepRefs.current[next]?.focus();
  }

  const replay = () => {
    setManual(false);
    setUserPaused(false);
    setFocusPaused(false);
    setTyped(0);
    setStage(motionOn ? "typing" : "describe");
  };

  const demo = feed ? feed.demo : HOME_DEMO_SNAPSHOT;
  const photos = feed ? feed.photos : HOME_PHOTO_SNAPSHOT;
  const stepIndex = demoStepIndex(shownStage);
  const showTags = shownStage !== "intro" && shownStage !== "typing" && shownStage !== "describe";
  const showResult = (shownStage === "result" || shownStage === "complete") && demo.main !== null;
  const dimSuggestions = shownStage === "intro" || shownStage === "typing" || shownStage === "describe";
  const pauseUnavailable = manual || !motionOn;
  const typedQuery = shownStage === "typing" ? queryText.slice(0, typed) : queryText;
  const tagLine = HOME_DEMO.tags.map((tag) => t.text(tag.value)).join(" · ");
  const statusText = shownStage === "typing"
    ? t("Đang nhập mô tả…")
    : shownStage === "processing"
      ? t("Đang tìm gợi ý…")
      : shownStage === "intro" || shownStage === "describe"
        ? t("Mô tả món đồ bạn muốn tìm.")
        : showResult
          ? t("Món phù hợp nhất trong cửa hàng.")
          : t("Đối chiếu mô tả với danh mục: {0}.", [tagLine]);

  const status: "loading" | "error" | "ready" = feed ? "ready" : feedError ? "error" : "loading";
  const categories = feed?.categories ?? [];
  const collections = feed?.collections ?? [];
  const showcaseHref = (id: MaterialShowcaseId) =>
    HOME_MATERIAL_SHOWCASES.find((s) => s.id === id)?.href ?? "/san-pham";
  const renderShowcase = (id: MaterialShowcaseId) => {
    const meta = MATERIAL_SHOWCASE_META[id];
    const items = feed?.showcases[id] ?? [];
    const byId = new Map(items.map((p) => [p.id, p]));
    const lookProducts = meta.lookProductIds.flatMap((pid) => {
      const match = byId.get(pid);
      return match ? [match] : [];
    });
    return (
      <MaterialShowcase
        id={id}
        kicker={meta.kicker}
        title={meta.title}
        lede={meta.lede}
        ctaLabel="Khám phá bộ sưu tập"
        href={showcaseHref(id)}
        image={meta.image}
        imageAlt={meta.imageAlt}
        bleed={meta.bleed}
        align={meta.align}
        objectPosition={meta.objectPosition}
        objectPositionMobile={meta.objectPositionMobile}
        lookProducts={lookProducts}
        products={items}
        status={status}
      />
    );
  };
  const totalLabel = feed?.total
    ? `${t("Xem tất cả")} ${feed.total} ${t.count("sản phẩm", feed.total)} →`
    : t("Xem tất cả sản phẩm →");

  return (
    <div
      className="hmHome"
      ref={homeRef}
      data-attention={attention > 0 && motionOn && !manual ? "on" : "off"}
      data-motion-on={motionOn ? "true" : "false"}
      data-campaign-pending={campaign === undefined || campaignProducts === null ? "true" : undefined}
    >
      <HomeCanvasB2 />
      <HeroCarousel motionEnabled={motionOn} looks={feed?.heroLooks ?? HOME_HERO_LOOK_SNAPSHOT} />

      {campaign && campaignProducts ? <BlackFridayTeaser campaign={campaign} products={campaignProducts} /> : null}

      <HomeAiSection photos={photos} />

      <section className="hmCats" aria-labelledby="hm-cats-title">
        <div className="hmSecHead">
          <h2 className="hmSectionTitle" id="hm-cats-title">{t("Danh mục nổi bật")}</h2>
          <Link className="hmSecLink" href="/san-pham">{t("Xem tất cả danh mục →")}</Link>
        </div>
        {status === "error" ? (
          <div className="hmState hmStateError" role="alert">
            <strong>{t("Không tải được danh mục.")}</strong>
            <button className="hmCta hmCtaBrand hmRetry" type="button" onClick={retry}>{t("Thử lại")}</button>
          </div>
        ) : (
          <ul className="hmCatGrid" aria-busy={status === "loading" ? true : undefined}>
            {status === "loading"
              ? Array.from({ length: 12 }, (_, i) => (
                <li key={i} aria-hidden="true"><span className="hmCatTile hmCatSkel"><span className="hmCatMedia" /><span className="hmCatName">&nbsp;</span></span></li>
              ))
              : (
                <>
                  {categories.map((c) => {
                    const label = localizedCategoryName(t.lang, c.name, c.categoryNameEn) ?? c.name;
                    return (
                      <li key={c.id}>
                        <Link className="hmCatTile" href={`/san-pham?categoryId=${c.id}`}>
                          <ProductThumb className="hmCatMedia" src={c.imageUrl} alt="" sizes="(max-width: 520px) 92px, (max-width: 1040px) 145px, 190px" maxWidth={640} />
                          <span className="hmCatName">{label}</span>
                          {c.productCount ? (
                            <span className="hmCatCount">{c.productCount} {t.count("sản phẩm", c.productCount)}</span>
                          ) : null}
                        </Link>
                      </li>
                    );
                  })}
                  <li>
                    <Link className="hmCatTile hmCatAll" href="/san-pham">
                      <span className="hmCatMedia hmCatAllIcon" aria-hidden="true"><Icon name="grid" size={26} /></span>
                      <span className="hmCatName">{t("Tất cả danh mục")}</span>
                      {feed?.total ? <span className="hmCatCount">{feed.total} {t.count("sản phẩm", feed.total)}</span> : null}
                    </Link>
                  </li>
                </>
              )}
          </ul>
        )}
      </section>

      {renderShowcase("knitwear")}

      <section className="hmCollections" aria-labelledby="hm-collections-title">
        <div className="hmSecHead hmCollectionsHead">
          <svg className="hmColThread" viewBox="0 0 520 170" aria-hidden="true" focusable="false">
            <path d={THREAD_PATH} />
          </svg>
          <div>
            <p className="hmKicker">{t("Bộ sưu tập theo mùa")}</p>
            <h2 className="hmSectionTitle" id="hm-collections-title">{t("Sắc thái bốn mùa.")}</h2>
          </div>
          <Link className="hmSecLink" href="/bo-suu-tap">{t("Xem tất cả →")}</Link>
        </div>
        {status === "error" ? (
          <div className="hmState hmStateError" role="alert">
            <strong>{t("Không tải được bộ sưu tập.")}</strong>
            <button className="hmCta hmCtaBrand hmRetry" type="button" onClick={retry}>{t("Thử lại")}</button>
          </div>
        ) : status === "loading" ? (
          <ul className="hmCollectionsGrid" aria-hidden="true">
            {[0, 1, 2, 3].map((i) => (
              <li key={i} className="hmCollectionItem"><span className="colCard colSkel" /></li>
            ))}
          </ul>
        ) : collections.length > 0 ? (
          <ul className="hmCollectionsGrid">
            {collections.slice(0, 4).map((c, index) => (
              <CollectionCard key={c.id} c={c} index={index} className="hmCollectionItem" />
            ))}
          </ul>
        ) : null}
      </section>

      <section
        className="hmDemo"
        aria-labelledby="hm-demo-title"
        aria-describedby="hm-demo-note"
        data-step={stepIndex === 2 ? "explore" : stepIndex === 1 ? "suggest" : "describe"}
        data-stage={shownStage}
        data-manual={manual ? "true" : "false"}
        data-paused={autoPaused ? "true" : "false"}
        ref={demoRef}
        onFocusCapture={() => setFocusPaused(true)}
        onBlurCapture={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocusPaused(false); }}
      >
        <header className="hmDemoHead">
          <div>
            <p className="hmKicker">{t("01 · Tìm bằng AI")}</p>
            <h2 className="hmSectionTitle" id="hm-demo-title">{t("Tìm món đồ hợp gu.")}</h2>
          </div>
          <div className="hmDemoTools">
            <p className="hmDemoNote" id="hm-demo-note">{t("Ví dụ minh họa")}</p>
            {motionOn ? (
              <>
                <button className="hmDemoReplay" type="button" onClick={replay}>{t("Xem lại")}</button>
                <button
                  className="hmDemoReplay"
                  type="button"
                  aria-pressed={!pauseUnavailable && userPaused}
                  aria-disabled={pauseUnavailable}
                  onClick={() => { if (!pauseUnavailable) setUserPaused((value) => !value); }}
                >
                  {manual ? t("Đã chọn bước") : userPaused ? t("Tiếp tục") : t("Tạm dừng")}
                </button>
              </>
            ) : null}
          </div>
        </header>

        <div className="hmDemoSteps" role="group" aria-label={t("Các bước của ví dụ minh họa")}>
          {HOME_DEMO_STEPS.map((s, i) => (
            <button
              key={s.id}
              ref={(el) => { stepRefs.current[s.id] = el; }}
              className="hmDemoStep"
              type="button"
              aria-pressed={stepIndex === i}
              onClick={() => selectStep(s.id)}
            >
              <span aria-hidden="true">{s.index}</span>
              {t.text(s.label)}
            </button>
          ))}
        </div>

        <div className="hmDemoLayout">
          <div className="hmDemoPrompt">
            <div className="hmDemoPromptTop">
              <span>{t("Bạn mô tả")}</span>
              <span className="hmDemoPromptMark" aria-hidden="true">Aa</span>
            </div>
            <div className="hmQuery">
              <span className="hmQueryIcon" aria-hidden="true">↳</span>
              <p className="hmQueryCopy">{typedQuery}<span className="hmQueryCaret" aria-hidden="true" /></p>
            </div>
            <dl className="hmTags" data-visible={showTags ? "true" : "false"} aria-hidden={showTags ? undefined : true}>
              {HOME_DEMO.tags.map((tag) => (
                <div key={tag.label}>
                  <dt>{t.text(tag.label)}</dt>
                  <dd>{t.text(tag.value)}</dd>
                </div>
              ))}
            </dl>
            <p className="hmDemoStatus" role="status">{statusText}</p>
            {photos.length > 0 ? (
              <div className="hmPhotoTry">
                <p className="hmMiniLabel" id="hm-photo-try">{t("Thử bằng ảnh")}</p>
                <ul className="hmPhotoChips" aria-labelledby="hm-photo-try">
                  {photos.map((p) => (
                    <li key={p.id}>
                      <Link className="hmPhotoChip" href={`/tim-kiem-ai?anh=${p.id}`} aria-label={t("Tìm bằng ảnh: {0}", [p.name])}>
                        <ProductThumb className="hmPhotoChipImg" src={p.imageUrl} alt="" sizes="34px" maxWidth={128} />
                        <span>{localizedCategoryName(t.lang, p.categoryName, p.categoryNameEn) ?? p.name}</span>
                        <Icon name="arrowUpRight" size={14} />
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>

          <div className="hmDemoOutcome">
            {shownStage === "processing" ? (
              <div className="hmProcessing" aria-hidden="true">
                <span className="hmSkeleton" />
                <span className="hmSkeletonLine" />
                <span className="hmSkeletonLine hmSkeletonShort" />
              </div>
            ) : showResult && demo.main ? (
              <div className="hmResult">
                <p className="hmMiniLabel">{t("Xem món đồ")}</p>
                <Link className="hmResultCard" href={`/san-pham/${demo.main.id}`} data-attention={attention} data-manual={manual ? "true" : "false"} {...pdpImageIntent(demo.main.imageUrl, `/san-pham/${demo.main.id}`)}>
                  <span className="hmResultMediaWrap">
                    <span className="hmResultMotion">
                      <ProductThumb className="hmResultMedia" src={demo.main.imageUrl} alt={demo.main.name} sizes="(max-width: 520px) 90px, 152px" maxWidth={480} />
                    </span>
                    <span className="hmResultHalo" aria-hidden="true" />
                  </span>
                  <span className="hmResultCopy">
                    <span className="hmResultOverline">{localizedCategoryName(t.lang, demo.main.categoryName, demo.main.categoryNameEn) ?? ""}{demo.main.brandName ? ` · ${demo.main.brandName}` : ""}</span>
                    <strong>{demo.main.name}</strong>
                    <span className="hmResultPrice"><PriceTag value={demo.main.price} /></span>
                    <span className="hmResultGo">{t("Xem chi tiết")} <Icon name="arrowRight" size={15} /></span>
                  </span>
                </Link>
                {demo.suggestions.length > 0 ? (
                  <div className="hmAlso">
                    <p className="hmMiniLabel">{t("Tương tự")}</p>
                    <ul className="hmAlsoList">
                      {demo.suggestions.map((p) => (
                        <li key={p.id}>
                          <Link href={`/san-pham/${p.id}`} className="hmAlsoItem" aria-label={p.name} {...pdpImageIntent(p.imageUrl, `/san-pham/${p.id}`)}>
                            <ProductThumb className="hmAlsoImg" src={p.imageUrl} alt="" sizes="92px" maxWidth={320} />
                            <span className="hmAlsoPrice"><PriceTag value={p.price} /></span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="hmSuggest" data-dim={dimSuggestions ? "true" : "false"}>
                <p className="hmMiniLabel">
                  {dimSuggestions ? t("Gợi ý từ mô tả của bạn") : t("{0} gợi ý", [demo.suggestions.length + (demo.main ? 1 : 0)])}
                </p>
                <ul className="hmSuggestList">
                  {[...(demo.main ? [demo.main] : []), ...demo.suggestions].map((p) => (
                    <li key={p.id}>
                      <Link href={`/san-pham/${p.id}`} className="hmSuggestItem" tabIndex={dimSuggestions ? -1 : undefined} {...pdpImageIntent(p.imageUrl, `/san-pham/${p.id}`)}>
                        <ProductThumb className="hmSuggestImg" src={p.imageUrl} alt="" sizes="(max-width: 520px) 75px, 112px" maxWidth={480} />
                        <span className="hmSuggestName">{p.name}</span>
                        <span className="hmSuggestPrice"><PriceTag value={p.price} /></span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <Link className="hmTry" href="/tim-kiem-ai">
              {t("Thử tìm kiếm")}{" "}<span aria-hidden="true">↗</span>
            </Link>
          </div>
        </div>
      </section>

      {renderShowcase("fleece")}

      <BrandStrip motionEnabled={motionOn} />

      <ProductRail
        id="new"
        kicker={t("02 · Hàng mới về")}
        title={t("Vừa lên kệ.")}
        link={{ href: "/hang-moi", label: t("Xem hàng mới →") }}
        products={feed?.newArrivals ?? []}
        status={status}
        onRetry={retry}
      />

      {renderShowcase("leather")}

      <ProductRail
        id="picks"
        kicker={t("03 · FaSearch chọn")}
        title={t("Chọn lọc từ mọi danh mục.")}
        link={{ href: "/san-pham", label: totalLabel }}
        products={feed?.picks ?? []}
        status={status}
        onRetry={retry}
      />

      <section className="hmJournal" aria-labelledby="hm-journal-title">
        <div className="hmSecHead hmJournalHead">
          <svg className="hmJournalThread" viewBox="0 0 520 170" aria-hidden="true" focusable="false">
            <path d={THREAD_PATH} />
          </svg>
          <div>
            <p className="hmKicker">{t("Tạp chí FaSearch")}</p>
            <h2 className="hmSectionTitle" id="hm-journal-title">{t("Góc phối đồ & phong cách.")}</h2>
          </div>
          <Link className="hmSecLink" href="/tap-chi">{t("Đọc tạp chí →")}</Link>
        </div>
        <ul className="hmJournalGrid">
          {getLatestArticles(3).map((article) => (
            <li key={article.slug} className="hmJournalItem">
              <Link className="hmJournalCard" href={`/tap-chi/${article.slug}`}>
                <span className="hmJournalMedia">
                  <Image
                    src={article.coverImage}
                    alt={article.coverAlt[t.lang]}
                    width={1376}
                    height={768}
                    sizes="(max-width: 760px) calc(100vw - 32px), 390px"
                  />
                </span>
                <span className="hmJournalBody">
                  <span className="hmJournalMeta">
                    <span className="hmJournalBadge">{article.categoryName[t.lang]}</span>
                    <span>{t("{0} phút đọc", [article.readingMinutes])}</span>
                  </span>
                  <strong className="hmJournalTitle">{article.title[t.lang]}</strong>
                  <span className="hmJournalDek">{article.dek[t.lang]}</span>
                  <span className="hmJournalFoot">
                    <span>{formatJournalDate(article.publishedAt, t.lang)}</span>
                    <span className="hmJournalRead">
                      {t("Đọc bài viết")} <Icon name="arrowRight" size={14} />
                    </span>
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="hmTrust" aria-label={t("Vì sao chọn FaSearch")}>
        <ul className="hmTrustList">
          {TRUST.map((item) => {
            const body = (
              <>
                <span className="hmTrustIco" aria-hidden="true"><Icon name={item.icon} size={18} /></span>
                <span className="hmTrustCopy"><b>{t(item.title)}</b><small>{t(item.note)}</small></span>
              </>
            );
            return (
              <li key={item.title}>
                {item.href ? <Link className="hmTrustItem" href={item.href}>{body}</Link> : <span className="hmTrustItem">{body}</span>}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="hmFaq" aria-labelledby="hm-faq-title">
        <div className="hmFaqHead">
          <p className="hmKicker">{t("04 · Hỏi đáp")}</p>
          <h2 className="hmSectionTitle" id="hm-faq-title">{t("Câu hỏi thường gặp")}</h2>
        </div>
        <div className="hmFaqList">
          {[
            { q: t("Tìm bằng ảnh khác gì tìm bằng chữ?"), a: AI_COMBINED_ENABLED ? t("Ảnh cho FaSearch thấy dáng, màu và kiểu bạn thích; chữ giúp bạn tinh chỉnh thêm. Kết hợp cả hai để ra kết quả sát nhất.") : t("Ảnh cho FaSearch thấy dáng, màu và kiểu bạn thích; chữ giúp bạn tinh chỉnh thêm.") },
            { q: t("Kết quả lấy từ đâu?"), a: t("Từ các sản phẩm đang bán tại FaSearch, kèm ảnh và giá hiện tại. Ảnh minh họa của AI chỉ để tham khảo, không phải sản phẩm đang bán.") },
            { q: t("Voucher và điểm dùng thế nào?"), a: t("Chọn ưu đãi ở trang voucher hoặc nhập mã tại bước thanh toán; điểm thưởng áp dụng theo tài khoản nếu đơn đủ điều kiện.") },
            { q: t("Theo dõi đơn ở đâu?"), a: t("Mục Đơn hàng trong tài khoản hiển thị trạng thái và chi tiết từng đơn của bạn.") },
          ].map((item) => (
            <details key={item.q} className="hmFaqItem">
              <summary>
                <span>{item.q}</span>
                <span className="hmFaqIcon" aria-hidden="true"><Icon name="plus" size={16} /></span>
              </summary>
              <p>{item.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="hmClose" aria-labelledby="hm-close-title">
        <div className="hmCloseCopy">
          <p className="hmKicker">{t("Sẵn sàng")}</p>
          <h2 id="hm-close-title">{t("Tìm món đồ bạn đang nghĩ tới.")}</h2>
          <p>{t("Một tấm ảnh hay vài dòng mô tả là đủ để bắt đầu.")}</p>
        </div>
        <div className="hmCloseActions">
          <Link className="hmCta hmCtaBrand" href="/tim-kiem-ai">{t("Tìm bằng AI")}{" "}<span aria-hidden="true">↗</span></Link>
          <Link className="hmCta hmCtaGhost" href="/san-pham">{t("Xem sản phẩm")}</Link>
        </div>
      </section>
    </div>
  );
}
