"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, type CSSProperties } from "react";
import { CatalogPhoto } from "@/components/ui/catalog-photo";
import { StorefrontShell } from "@/components/storefront/storefront-shell";
import { useT } from "@/i18n/provider";
import { CatalogError } from "@/lib/customer-catalog";
import { collectionDescription, collectionName, fetchCollection, type CollectionDetail } from "@/lib/collections";
import { useHomeMotion } from "@/lib/home-motion";
import { ProductCard } from "../nam/catalog-listing";
import { selectDetailHeroMedia, type CollectionLook } from "./collection-looks";
import { SeasonalAmbient } from "./seasonal-ambient";
import { SeasonScene } from "./seasonal-scenes";
import { PageGutterAmbient } from "./page-gutter-ambient";
import { THREAD_PATH, seasonMeta } from "./season";
import "@/components/customer-catalog/catalog.css";
import "./collections.css";

type State =
  | { status: "loading" }
  | { status: "missing" }
  | { status: "error" }
  | { status: "ready"; data: CollectionDetail };

// Organic non-uniform stagger (ms) for the first viewport row/cards. The first row
// waits for the hero's viewfinder lock (HERO_LEAD_MS) so the page reads as one gesture.
const HERO_LEAD_MS = 300;
const STAGGER_MS = [0, 45, 85, 120, 150, 175, 195, 210].map((ms) => ms + HERO_LEAD_MS);

function SafeImg({
  src,
  className,
  sizes,
  loading,
  fetchPriority,
}: {
  src: string;
  className: string;
  sizes: string;
  loading?: "eager" | "lazy";
  fetchPriority?: "high" | "auto" | "low";
}) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <CatalogPhoto
      className={className}
      src={src}
      alt=""
      sizes={sizes}
      loading={loading}
      fetchPriority={fetchPriority}
      onError={() => setFailed(true)}
    />
  );
}

function SafeLookHeroImage({ look, sizes }: { look: CollectionLook; sizes: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <Image
      className="colHeroImg"
      src={look.src}
      alt=""
      fill
      sizes={sizes}
      quality={85}
      loading="eager"
      fetchPriority="high"
      style={
        {
          "--look-pos": look.heroObjectPosition,
          "--look-pos-m": look.heroObjectPositionMobile,
        } as CSSProperties
      }
      onError={() => setFailed(true)}
    />
  );
}

export function CollectionDetailView({ slug }: { slug: string }) {
  const t = useT();
  const { enabled: motionOn } = useHomeMotion();
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchCollection(slug, controller.signal)
      .then((data) => setState({ status: "ready", data }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setState(error instanceof CatalogError && error.status === 404 ? { status: "missing" } : { status: "error" });
      });
    return () => controller.abort();
  }, [slug, attempt]);

  const data = state.status === "ready" ? state.data : null;
  const meta = data ? seasonMeta(data.collection.season) : null;
  const description = data ? collectionDescription(t.lang, data.collection) : null;
  const heroMedia = data
    ? selectDetailHeroMedia(
        data.collection.slug,
        data.collection.heroImageUrl,
        data.collection.previewImages,
        data.products.map((p) => p.imageUrl),
      )
    : null;
  const hasHero = Boolean(heroMedia?.look || heroMedia?.heroFallback);

  return (
    <StorefrontShell active="/bo-suu-tap" themed palette="customer" header="customer">
      <div
        className="colPage catPage"
        data-season={meta?.key ?? "default"}
        data-media-mode={meta?.mediaMode ?? "studio"}
        data-motion={motionOn ? "on" : "off"}
      >
        <PageGutterAmbient season={meta?.key ?? "default"} />
        <div className="colWrap">
          <nav className="colCrumb" aria-label={t("Bộ sưu tập")}>
            <Link href="/bo-suu-tap">
              <span className="colArrowBack" aria-hidden="true">←</span>
              <span>{t("Tất cả bộ sưu tập")}</span>
            </Link>
          </nav>

          {state.status === "missing" ? (
            <p className="colState" role="alert">{t("Không tìm thấy bộ sưu tập.")}</p>
          ) : state.status === "error" ? (
            <div className="colState" role="alert">
              <strong>{t("Không tải được bộ sưu tập.")}</strong>
              <button
                type="button"
                className="colBtn"
                onClick={() => {
                  setState({ status: "loading" });
                  setAttempt((n) => n + 1);
                }}
              >
                {t("Thử lại")}
              </button>
            </div>
          ) : state.status === "loading" ? (
            <div aria-busy="true">
              <div className="colHero colSkel" aria-hidden="true" />
            </div>
          ) : data ? (
            <>
              <section
                className="colHero"
                data-season={meta?.key ?? "default"}
                data-media-mode={meta?.mediaMode ?? "studio"}
                data-has-media={hasHero ? "true" : "false"}
                aria-labelledby="col-title"
              >
                {meta ? <SeasonScene season={meta.key} /> : null}
                {meta ? <SeasonalAmbient season={meta.key} variant="hero" /> : null}

                <svg className="colHeroThread" viewBox="0 0 520 170" aria-hidden="true" focusable="false">
                  <path d={THREAD_PATH} pathLength={100} />
                </svg>

                <span className="colHeroCorner" aria-hidden="true">
                  <svg viewBox="0 0 120 120" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
                    <path d="M110 24V110H48" />
                    <path d="M48 110H22" strokeDasharray="6 5" />
                  </svg>
                </span>

                <div className="colHeroText">
                  {meta ? (
                    <p className="colHeroKicker">
                      <span className="colIssue">{meta.issue}</span>
                      <span className="colKickerSep" aria-hidden="true">/</span>
                      <span>{t(meta.label)}</span>
                    </p>
                  ) : null}
                  <h1 id="col-title">{collectionName(t.lang, data.collection)}</h1>
                  {description ? <p className="colHeroLede">{description}</p> : null}
                  <div className="colHeroFoot">
                    <span className="colHeroRule" aria-hidden="true" />
                    <p className="colHeroCount">{t("{0} sản phẩm", [Math.max(data.collection.productCount, data.products.length)])}</p>
                  </div>
                </div>

                {heroMedia && hasHero ? (
                  <div className="colHeroStage" aria-hidden="true">
                    <div className="colHeroFrame">
                      <figure className="colHeroPlate colHeroPlateMain" data-look={heroMedia.look ? "true" : undefined}>
                        {heroMedia.look ? (
                          <SafeLookHeroImage look={heroMedia.look} sizes="(max-width: 760px) 214px, 304px" />
                        ) : heroMedia.heroFallback ? (
                          <SafeImg src={heroMedia.heroFallback} className="colHeroImg" sizes="(max-width: 760px) 214px, 304px" loading="eager" fetchPriority="high" />
                        ) : null}
                      </figure>
                      <span className="colHeroFinder">
                        <span data-c="tl" />
                        <span data-c="tr" />
                        <span data-c="bl" />
                        <span data-c="br" />
                      </span>
                    </div>
                    {heroMedia.secondary ? (
                      <figure
                        className="colHeroPlate colHeroPlateSub"
                        style={heroMedia.look ? ({ "--col-sub-scale": heroMedia.look.subPlateScale } as CSSProperties) : undefined}
                      >
                        <SafeImg src={heroMedia.secondary} className="colHeroImg" sizes="(max-width: 760px) 98px, 142px" />
                      </figure>
                    ) : null}
                  </div>
                ) : null}
              </section>

              {data.products.length === 0 ? (
                <p className="colState">{t("Bộ sưu tập này chưa có sản phẩm.")}</p>
              ) : (
                <div className="cat-product-grid colProducts">
                  {data.products.map((product, index) => (
                    <div
                      key={product.id}
                      className={index < STAGGER_MS.length ? "colProductSlot colProductEnter" : "colProductSlot colProductScroll"}
                      style={
                        index < STAGGER_MS.length
                          ? ({ "--slot-delay": `${STAGGER_MS[index]}ms` } as React.CSSProperties)
                          : undefined
                      }
                    >
                      <ProductCard product={product} imageSizes="(max-width: 480px) calc((100vw - 49px) / 2), (max-width: 760px) 46vw, 285px" />
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>
    </StorefrontShell>
  );
}
