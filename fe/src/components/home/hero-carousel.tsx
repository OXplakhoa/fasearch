"use client";
import { useT } from "@/i18n/provider";
import type { TranslationKey } from "@/i18n/translate";
import type { HeroSlideId, HomeFeedProduct } from "@/lib/home-feed";

import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type MouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Icon } from "@/components/ui/icon";
import { CatalogPhoto } from "@/components/ui/catalog-photo";
import { buildAiHandoffHref, saveAiHandoff } from "@/lib/ai-handoff";
import { pdpImageIntent } from "@/lib/catalog-image";
import { pickHeroOffer, type HeroOffer } from "@/lib/hero-offer";
import { fetchPublicOffers } from "@/lib/offers-client";
import photoSlide from "../../../public/home/slide-a.webp";
import welcomeSlide from "../../../public/home/slide-b.webp";
import newSlide from "../../../public/home/slide-c.webp";
import seasonSlide from "../../../public/home/slide-d.webp";
import "./hero-carousel.css";

/**
 * Banner carousel đầu Home. Ảnh nền là ảnh dựng (không chữ/logo), chữ là HTML
 * trên ảnh + scrim theo tông từng chủ đề cho tương phản ở cả hai theme.
 * - Tự chạy 6s; dừng khi hover/focus bên trong, tab ẩn, ngoài khung nhìn,
 *   người dùng bấm Tạm dừng, giảm chuyển động hoặc "Tắt chuyển động".
 * - Mũi tên + chấm bấm được bằng bàn phím; ←/→ khi focus trong carousel; vuốt trên cảm ứng.
 * - Khung tỉ lệ cố định; ảnh đầu có ưu tiên tải cao (LCP).
 */

type Slide = {
  id: HeroSlideId;
  kicker: TranslationKey;
  title: TranslationKey;
  lede: TranslationKey;
  cta: TranslationKey;
  href: string;
  image: StaticImageData;
  alt: TranslationKey;
  /** object-position desktop / mobile để người mẫu luôn nằm trong khung. */
  pos: string;
  posMobile: string;
};

const SLIDES: Slide[] = [
  {
    id: "photo",
    kicker: "Tìm bằng AI",
    title: "Tìm đồ bằng ảnh",
    lede: "Chụp hoặc tải ảnh, FaSearch tìm món tương tự trong cửa hàng.",
    cta: "Tìm bằng AI",
    href: "/tim-kiem-ai",
    image: photoSlide,
    alt: "Người mẫu mặc blazer đen và quần jeans giơ điện thoại chụp áo khoác denim trên giá treo",
    pos: "68% 0%",
    posMobile: "89% 4%",
  },
  {
    id: "welcome",
    // Copy without a code until live offers confirm one is running (see pickHeroOffer).
    kicker: "Ưu đãi",
    title: "Ưu đãi & voucher",
    lede: "Tích điểm, dùng khi thanh toán.",
    cta: "Xem ưu đãi",
    href: "/uu-dai",
    image: welcomeSlide,
    alt: "Người mẫu mặc sơ mi xanh nhạt cầm hộp quà buộc ruy băng xanh chanh bên cửa sổ nắng",
    pos: "68% 2%",
    posMobile: "82% 4%",
  },
  {
    id: "new",
    kicker: "Mới cập nhật",
    title: "Hàng mới về",
    lede: "Những món vừa lên kệ, đủ mọi danh mục.",
    cta: "Xem hàng mới",
    href: "/hang-moi",
    image: newSlide,
    alt: "Người mẫu mặc áo len xanh tím nhạt và quần jeans ống rộng đang bước đi",
    pos: "70% 0%",
    posMobile: "86% 4%",
  },
  {
    id: "season",
    kicker: "Mùa mới",
    title: "Bộ sưu tập Thu Đông",
    lede: "Áo khoác, hoodie và lớp giữ ấm cho mùa lạnh.",
    cta: "Khám phá",
    href: "/bo-suu-tap/thu-dong-2026",
    image: seasonSlide,
    alt: "Hai người mẫu mặc áo măng tô màu lạc đà và áo khoác bomber xanh rêu trên phố thu",
    pos: "70% 8%",
    posMobile: "87% 6%",
  },
];

const INTERVAL_MS = 6000;

/** Chuyển ảnh slide sang JPEG data URL (≤1200px) để bàn giao sang `/tim-kiem-ai`. */
async function slideImageToJpegDataUrl(src: string, maxSide = 1200): Promise<string> {
  const img = new window.Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("slide-load-failed"));
    img.src = src;
  });
  const longest = Math.max(img.naturalWidth, img.naturalHeight);
  const scale = longest > maxSide ? maxSide / longest : 1;
  const width = Math.max(1, Math.round(img.naturalWidth * scale));
  const height = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas-unavailable");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, width, height);
  const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
  if (!dataUrl.startsWith("data:image/jpeg;base64,")) throw new Error("encode-failed");
  return dataUrl;
}

export function HeroCarousel({
  motionEnabled,
  looks,
}: {
  motionEnabled: boolean;
  looks: Record<HeroSlideId, HomeFeedProduct[]>;
}) {
  const t = useT();
  const router = useRouter();
  const [index, setIndex] = useState(0);
  const [shown, setShown] = useState<readonly number[]>([0]);
  const [userPaused, setUserPaused] = useState(false);
  const [hover, setHover] = useState(false);
  const [focusWithin, setFocusWithin] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [inView, setInView] = useState(true);
  const [failed, setFailed] = useState<Record<string, boolean>>({});
  const [offer, setOffer] = useState<HeroOffer | null>(null);

  // The voucher on the hero comes only from live public offers; none running → no code.
  useEffect(() => {
    const controller = new AbortController();
    fetchPublicOffers(controller.signal)
      .then((result) => setOffer(pickHeroOffer(result.offers)))
      .catch(() => { if (!controller.signal.aborted) setOffer(null); });
    return () => controller.abort();
  }, []);
  const [handoffSlide, setHandoffSlide] = useState<HeroSlideId | null>(null);
  const rootRef = useRef<HTMLElement | null>(null);
  const swipe = useRef<{ x: number; y: number; id: number } | null>(null);
  const count = SLIDES.length;

  const autoplay = motionEnabled && !userPaused && !hover && !focusWithin && !hidden && inView;

  const go = useCallback((next: number) => {
    const slide = ((next % count) + count) % count;
    setShown((previous) => previous.includes(slide) ? previous : [...previous, slide]);
    setIndex(slide);
  }, [count]);

  useEffect(() => {
    const onVisibility = () => setHidden(document.visibilityState === "hidden");
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  useEffect(() => {
    const node = rootRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => setInView(entries.some((e) => e.isIntersecting)), { threshold: 0.2 });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // Một timer cho mỗi slide: đổi slide (tay hay tự) thì đếm lại từ đầu.
  useEffect(() => {
    if (!autoplay) return;
    const id = window.setTimeout(() => go(index + 1), INTERVAL_MS);
    return () => window.clearTimeout(id);
  }, [autoplay, index, go]);

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.pointerType === "mouse") return;
    swipe.current = { x: event.clientX, y: event.clientY, id: event.pointerId };
  }
  function onPointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    const start = swipe.current;
    swipe.current = null;
    if (!start || start.id !== event.pointerId) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.3) go(index + (dx < 0 ? 1 : -1));
  }

  async function handleSlideAiHandoff(event: MouseEvent<HTMLAnchorElement>, slide: Slide) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    if (handoffSlide) return;
    setHandoffSlide(slide.id);
    try {
      const dataUrl = await slideImageToJpegDataUrl(slide.image.src);
      const saved = saveAiHandoff(typeof window !== "undefined" ? window.sessionStorage : null, {
        mode: "image",
        image: dataUrl,
        fileName: `fasearch-${slide.id}.jpg`,
      });
      router.push(saved ? buildAiHandoffHref({ mode: "image" }) : "/tim-kiem-ai");
    } catch {
      router.push("/tim-kiem-ai");
    } finally {
      setHandoffSlide(null);
    }
  }

  return (
    <section
      className="hmCarousel"
      aria-roledescription={t("băng chuyền")}
      aria-label={t("Nổi bật tại FaSearch")}
      ref={rootRef}
      data-motion={motionEnabled ? "on" : "off"}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocusCapture={() => setFocusWithin(true)}
      onBlurCapture={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocusWithin(false); }}
      onKeyDown={(event) => {
        if (event.key === "ArrowRight") { event.preventDefault(); go(index + 1); }
        if (event.key === "ArrowLeft") { event.preventDefault(); go(index - 1); }
      }}
    >
      <div className="hmCarouselFrame">
      <div
        className="hmCarouselViewport"
        aria-live={autoplay ? "off" : "polite"}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => { swipe.current = null; }}
      >
        {SLIDES.map((slide, i) => {
          const active = i === index;
          const slideOffer = slide.id === "welcome" ? offer : null;
          return (
            <div
              key={slide.id}
              className="hmSlide"
              data-slide={slide.id}
              data-active={active ? "true" : "false"}
              role="group"
              aria-roledescription={t("trang chiếu")}
              aria-label={t("{0} trên {1}", [i + 1, count])}
              aria-hidden={active ? undefined : true}
              inert={!active}
              style={{ "--hm-pos": slide.pos, "--hm-pos-m": slide.posMobile } as React.CSSProperties}
            >
              {shown.includes(i) && !failed[slide.id] ? (
                <Image
                  className="hmSlideImg"
                  src={slide.image}
                  alt={t(slide.alt)}
                  fill
                  unoptimized
                  loading={i === 0 ? "eager" : "lazy"}
                  fetchPriority={i === 0 ? "high" : undefined}
                  onError={() => setFailed((prev) => ({ ...prev, [slide.id]: true }))}
                />
              ) : null}
              <span className="hmSlideScrim" aria-hidden="true" />
              {slide.id === "photo" ? (
                // Góc ngắm khóa vào chiếc áo denim người mẫu đang chụp (signature entrance).
                <span className="hmFinder" aria-hidden="true"><span className="hmFinderScan" /></span>
              ) : null}
              <div className="hmSlideInner">
                <div className="hmSlideCopy">
                  <p className="hmSlideKicker">{t(slideOffer ? "Ưu đãi đang mở" : slide.kicker)}</p>
                  {i === 0 ? (
                    <h1 className="hmSlideTitle" id="hm-hero-title">{t(slide.title)}</h1>
                  ) : (
                    <h2 className="hmSlideTitle">{slideOffer ? t(slideOffer.title.key, slideOffer.title.values) : t(slide.title)}</h2>
                  )}
                  <p className="hmSlideLede">{t(slideOffer ? "Nhập mã khi thanh toán." : slide.lede)}</p>
                  {slideOffer ? (
                    <p className="hmSlideCode">
                      <span>{t("Mã")}</span>
                      <strong>{slideOffer.code}</strong>
                    </p>
                  ) : null}
                  <Link className="hmSlideCta" href={slide.href}>
                    {t(slide.cta)} <Icon name="arrowRight" size={16} />
                  </Link>
                  <div className="hmLookRow">
                    <div className="hmLookHead">
                      <p className="hmLookLabel">
                        <span className="hmLookScanIcon" aria-hidden="true">
                          <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" focusable="false">
                            <path d="M2.5 5.5V3.5a1 1 0 0 1 1-1h2M10.5 2.5h2a1 1 0 0 1 1 1v2M13.5 10.5v2a1 1 0 0 1-1 1h-2M5.5 13.5h-2a1 1 0 0 1-1-1v-2" />
                            <path d="M8 5.2v5.6M5.2 8h5.6" />
                          </svg>
                        </span>
                        <span>{t("Tìm thấy tương tự")}</span>
                      </p>
                      <Link
                        className="hmLookAiLink"
                        href="/tim-kiem-ai"
                        data-busy={handoffSlide === slide.id ? "true" : undefined}
                        onClick={(event) => void handleSlideAiHandoff(event, slide)}
                      >
                        {t("Tìm tương tự bằng AI →")}
                      </Link>
                    </div>
                    {(looks[slide.id] ?? []).length > 0 ? (
                      <ul className="hmLookChips">
                        {(looks[slide.id] ?? []).map((item) => {
                          const name = t.lang === "en" ? item.nameEn || item.name : item.name;
                          return (
                            <li key={item.id}>
                              <Link className="hmLookChip" href={`/san-pham/${item.id}`} title={name} {...pdpImageIntent(item.imageUrl, `/san-pham/${item.id}`)}>
                                {item.imageUrl ? (
                                  <span className="hmLookThumb" aria-hidden="true">
                                    {shown.includes(i) ? <CatalogPhoto src={item.imageUrl} alt="" sizes="28px" maxWidth={128} /> : null}
                                  </span>
                                ) : null}
                                <span className="hmLookName">{name}</span>
                                <Icon name="arrowUpRight" size={13} />
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    ) : null}
                  </div>
                </div>
              </div>
              <span className="hmMotif hmSlideMotif" aria-hidden="true">
                <svg viewBox="0 0 160 160" focusable="false" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M148 32V148H64" />
                  <path d="M64 148H32" strokeDasharray="7 6" />
                </svg>
              </span>
            </div>
          );
        })}
      </div>

      <div className="hmCarouselBar">
        <button className="hmCarouselArrow" type="button" onClick={() => go(index - 1)} aria-label={t("Slide trước")}>
          <Icon name="arrowRight" size={17} />
        </button>
        <div className="hmCarouselDots" role="group" aria-label={t("Chọn slide")}>
          {SLIDES.map((slide, i) => (
            <button
              key={slide.id}
              type="button"
              className="hmCarouselDot"
              aria-label={t("Slide {0}: {1}", [i + 1, t(slide.title)])}
              aria-current={i === index ? "true" : undefined}
              onClick={() => go(i)}
            >
              <span className="hmCarouselDotFill" data-run={i === index && autoplay ? "true" : "false"} key={`${index}-${autoplay ? 1 : 0}`} />
            </button>
          ))}
        </div>
        <button className="hmCarouselArrow hmCarouselNext" type="button" onClick={() => go(index + 1)} aria-label={t("Slide tiếp")}>
          <Icon name="arrowRight" size={17} />
        </button>
        {motionEnabled ? (
          <button
            className="hmCarouselPause"
            type="button"
            aria-pressed={userPaused}
            onClick={() => setUserPaused((v) => !v)}
          >
            {userPaused ? t("Tiếp tục") : t("Tạm dừng")}
          </button>
        ) : null}
      </div>
      </div>
    </section>
  );
}
