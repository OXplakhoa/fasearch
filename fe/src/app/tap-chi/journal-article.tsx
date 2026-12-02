"use client";

import Image from "next/image";
import Link from "next/link";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { THREAD_PATH, seasonLabel } from "@/app/bo-suu-tap/season";
import { ProductCard } from "@/app/nam/catalog-listing";
import { StorefrontShell } from "@/components/storefront/storefront-shell";
import { Icon } from "@/components/ui/icon";
import {
  formatJournalDate,
  type JournalArticle,
  type JournalOutfitBlock,
} from "@/content/journal/articles";
import { useT } from "@/i18n/provider";
import { collectionDescription, collectionName, fetchCollection, type CollectionDetail } from "@/lib/collections";
import { fetchCatalogProduct, type CatalogProduct } from "@/lib/customer-catalog";
import { useHomeMotion } from "@/lib/home-motion";
import {
  parseJournalMarkdown,
  type InlineNode,
  type MarkdownBlock,
} from "@/lib/journal-markdown";
import "@/components/customer-catalog/catalog.css";
import "./journal.css";

function renderInline(nodes: InlineNode[], keyPrefix: string) {
  return nodes.map((node, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (node.type === "text") return <Fragment key={key}>{node.text}</Fragment>;
    if (node.type === "strong") return <strong key={key}>{renderInline(node.children, key)}</strong>;
    if (node.type === "em") return <em key={key}>{renderInline(node.children, key)}</em>;
    if (node.external) {
      return (
        <a key={key} href={node.href} target="_blank" rel="noopener noreferrer" className="jnProseLink">
          {node.label}
        </a>
      );
    }
    return (
      <Link key={key} href={node.href} className="jnProseLink">
        {node.label}
      </Link>
    );
  });
}

function renderBlocks(blocks: MarkdownBlock[], keyPrefix: string) {
  return blocks.map((block, idx) => {
    const key = `${keyPrefix}-b-${idx}`;
    if (block.type === "p") {
      return <p key={key}>{renderInline(block.children, key)}</p>;
    }
    if (block.type === "h3") {
      return (
        <h3 key={key} id={block.id} className="jnProseH3">
          {renderInline(block.children, key)}
        </h3>
      );
    }
    if (block.type === "blockquote") {
      return <blockquote key={key}>{renderInline(block.children, key)}</blockquote>;
    }
    if (block.type === "ul") {
      return (
        <ul key={key}>
          {block.items.map((item, itemIdx) => (
            <li key={`${key}-li-${itemIdx}`}>{renderInline(item, `${key}-li-${itemIdx}`)}</li>
          ))}
        </ul>
      );
    }
    return (
      <ol key={key}>
        {block.items.map((item, itemIdx) => (
          <li key={`${key}-ol-${itemIdx}`}>{renderInline(item, `${key}-ol-${itemIdx}`)}</li>
        ))}
      </ol>
    );
  });
}

function OutfitBlockSection({
  block,
  index,
  productsMap,
  loading,
}: {
  block: JournalOutfitBlock;
  index: number;
  productsMap: Map<number, CatalogProduct>;
  loading: boolean;
}) {
  const t = useT();
  const resolved = block.productIds
    .map((id) => productsMap.get(id))
    .filter((item): item is CatalogProduct => Boolean(item));

  if (!loading && resolved.length === 0) return null;

  const cols = loading
    ? Math.min(4, Math.max(2, block.productIds.length))
    : Math.min(4, Math.max(2, resolved.length));
  const num = String(index + 1).padStart(2, "0");

  return (
    <aside className="jnOutfit catPage" aria-label={block.title[t.lang]}>
      <div className="jnOutfitHead">
        <p className="jnOutfitKicker">
          <span className="jnOutfitKickerDot" aria-hidden="true" />
          <span>{t("Phối đồ · {0}", [num])}</span>
        </p>
        <h3 className="jnOutfitTitle">{block.title[t.lang]}</h3>
        <p className="jnOutfitNote">{block.stylingNote[t.lang]}</p>
      </div>

      {loading ? (
        <div
          className="jnOutfitGrid"
          style={{ "--jn-cols": cols } as React.CSSProperties}
          aria-label={t("Đang tải sản phẩm trong set…")}
          aria-busy="true"
        >
          {block.productIds.map((id) => (
            <div key={id} className="jnOutfitSkelCard" aria-hidden="true">
              <span className="jnOutfitSkelImg" />
              <span className="jnOutfitSkelLine" />
              <span className="jnOutfitSkelLine jnOutfitSkelShort" />
            </div>
          ))}
        </div>
      ) : (
        <div className="jnOutfitGrid" style={{ "--jn-cols": cols } as React.CSSProperties}>
          {resolved.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      )}
    </aside>
  );
}

function CopyArticleLinkButton() {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  async function onCopy() {
    if (typeof window === "undefined") return;
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="jnShareBtn"
        data-copied={copied ? "true" : "false"}
        onClick={onCopy}
        aria-label={t("Sao chép liên kết")}
      >
        <span className="jnShareSlot">
          <span className="jnShareLabel jnShareIdle" aria-hidden={copied ? true : undefined}>
            <Icon name="arrowUpRight" size={14} />
            {t("Sao chép liên kết")}
          </span>
          <span className="jnShareLabel jnShareDone" aria-hidden={copied ? undefined : true}>
            <Icon name="check" size={14} />
            {t("Đã chép liên kết")}
          </span>
        </span>
      </button>
      <span className="jnSrOnly" role="status">
        {copied ? t("Đã chép liên kết") : ""}
      </span>
    </>
  );
}

export function JournalArticleView({
  article,
  related,
}: {
  article: JournalArticle;
  related: JournalArticle[];
}) {
  const t = useT();
  const { enabled: motionOn } = useHomeMotion();
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const articleBodyRef = useRef<HTMLDivElement | null>(null);

  const doc = useMemo(() => parseJournalMarkdown(article.body[t.lang]), [article.body, t.lang]);
  const [observedHeading, setObservedHeading] = useState<string>("");
  const activeHeading = doc.headings.some((h) => h.id === observedHeading)
    ? observedHeading
    : (doc.headings[0]?.id ?? "");

  const [productsState, setProductsState] = useState<{
    slug: string;
    map: Map<number, CatalogProduct>;
  } | null>(null);
  const [collectionState, setCollectionState] = useState<{
    slug: string;
    detail: CollectionDetail | null;
  } | null>(null);

  const uniqueProductIds = useMemo(
    () => Array.from(new Set(article.outfitBlocks.flatMap((b) => b.productIds))),
    [article.outfitBlocks],
  );
  const productsLoading = uniqueProductIds.length > 0 && productsState?.slug !== article.slug;
  const productsMap = useMemo(
    () => (productsState?.slug === article.slug ? productsState.map : new Map<number, CatalogProduct>()),
    [productsState, article.slug],
  );
  const collectionDetail =
    article.collectionSlug && collectionState?.slug === article.collectionSlug
      ? collectionState.detail
      : null;

  // Reading progress bar (writes straight to DOM transform, zero React re-renders per frame).
  useEffect(() => {
    let rafId = 0;
    const update = () => {
      rafId = 0;
      const bar = progressBarRef.current;
      const body = articleBodyRef.current;
      if (!bar || !body) return;
      const rect = body.getBoundingClientRect();
      const total = Math.max(1, body.offsetHeight - window.innerHeight * 0.45);
      const passed = Math.min(total, Math.max(0, -rect.top + window.innerHeight * 0.25));
      const ratio = Math.min(1, Math.max(0, passed / total));
      bar.style.transform = `scaleX(${ratio.toFixed(4)})`;
    };
    const onScroll = () => {
      if (!rafId) rafId = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [article.slug]);

  // Active H2 tracker for sticky desktop TOC.
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined" || doc.headings.length === 0) return;

    const elements = doc.headings
      .map((h) => document.getElementById(h.id))
      .filter((el): el is HTMLElement => Boolean(el));
    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target?.id) {
          setObservedHeading(visible[0].target.id);
        }
      },
      { rootMargin: "-110px 0px -65% 0px", threshold: [0, 1] },
    );
    for (const el of elements) observer.observe(el);
    return () => observer.disconnect();
  }, [doc]);

  // Hydrate Shop the Look product cards from live catalog BFF.
  useEffect(() => {
    if (uniqueProductIds.length === 0) return;
    const controller = new AbortController();
    Promise.allSettled(uniqueProductIds.map((id) => fetchCatalogProduct(String(id), controller.signal))).then(
      (results) => {
        if (controller.signal.aborted) return;
        const map = new Map<number, CatalogProduct>();
        for (const res of results) {
          if (res.status === "fulfilled") {
            map.set(res.value.id, res.value);
          }
        }
        setProductsState({ slug: article.slug, map });
      },
    );
    return () => controller.abort();
  }, [article.slug, uniqueProductIds]);

  // Hydrate optional seasonal collection banner.
  useEffect(() => {
    const slug = article.collectionSlug;
    if (!slug) return;
    const controller = new AbortController();
    fetchCollection(slug, controller.signal)
      .then((detail) => {
        if (!controller.signal.aborted) setCollectionState({ slug, detail });
      })
      .catch(() => {
        if (!controller.signal.aborted) setCollectionState({ slug, detail: null });
      });
    return () => controller.abort();
  }, [article.collectionSlug]);

  // Pre-compute cumulative outfit indices so every outfit block has sequential numbering without mutating during render.
  const indexedOutfits = useMemo(
    () => article.outfitBlocks.map((block, index) => ({ block, index })),
    [article.outfitBlocks],
  );
  const sectionCount = doc.sections.length;
  const trailingOutfits = indexedOutfits.filter(
    ({ block }) => block.afterSectionIndex < 0 || block.afterSectionIndex >= sectionCount,
  );

  const bannerThumbs = collectionDetail
    ? [
        collectionDetail.collection.heroImageUrl,
        ...collectionDetail.collection.previewImages,
        ...collectionDetail.products.map((p) => p.imageUrl),
      ]
        .filter((u): u is string => Boolean(u))
        .filter((u, i, arr) => arr.indexOf(u) === i)
        .slice(0, 3)
    : [];

  const seasonKeyLabel = collectionDetail ? seasonLabel(collectionDetail.collection.season) : null;

  return (
    <StorefrontShell active="/tap-chi" themed palette="customer" header="customer">
      <div className="jnPage" data-motion={motionOn ? "on" : "off"}>
        <div className="jnProgressTrack" aria-hidden="true">
          <div className="jnProgressFill" ref={progressBarRef} />
        </div>

        <article className="jnArticleWrap">
          <nav className="jnBreadcrumb" aria-label={t("Đường dẫn")}>
            <Link href="/">{t("Trang chủ")}</Link>
            <span aria-hidden="true">/</span>
            <Link href="/tap-chi">{t("Tạp chí")}</Link>
            <span aria-hidden="true">/</span>
            <Link href={`/tap-chi?category=${article.category}`}>
              {article.categoryName[t.lang]}
            </Link>
          </nav>

          <header className="jnArticleHead jnEnter" style={{ "--jn-delay": "0ms" } as React.CSSProperties}>
            <div className="jnArticleMetaTop">
              <span className="jnCatBadge">{article.categoryName[t.lang]}</span>
              <span>{t("{0} phút đọc", [article.readingMinutes])}</span>
            </div>
            <h1 className="jnArticleTitle">{article.title[t.lang]}</h1>
            <p className="jnArticleDek">{article.dek[t.lang]}</p>
            <div className="jnArticleByline">
              <div className="jnBylineInfo">
                <span>{t("Tạp chí FaSearch")}</span>
                <span aria-hidden="true">·</span>
                <time dateTime={article.publishedAt}>
                  {formatJournalDate(article.publishedAt, t.lang)}
                </time>
              </div>
              <CopyArticleLinkButton />
            </div>
          </header>

          <figure className="jnHeroCover jnEnter" style={{ "--jn-delay": "60ms" } as React.CSSProperties}>
            <Image
              src={article.coverImage}
              alt={article.coverAlt[t.lang]}
              width={1376}
              height={768}
              sizes="(max-width: 1140px) calc(100vw - 32px), 1044px"
              priority
            />
          </figure>

          <div className="jnArticleGrid" ref={articleBodyRef}>
            <div className="jnProseCol">
              {doc.headings.length > 0 ? (
                <details className="jnTocMobile">
                  <summary>
                    <span>{t("Mục lục")}</span>
                    <Icon name="chevronDown" size={16} />
                  </summary>
                  <ul className="jnTocList">
                    {doc.headings.map((h, i) => (
                      <li key={h.id}>
                        <a href={`#${h.id}`} className="jnTocLink">
                          <span className="jnTocNum">{String(i + 1).padStart(2, "0")}</span>
                          <span>{h.text}</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}

              <div className="jnProse">
                {renderBlocks(doc.leadBlocks, "lead")}

                {doc.sections.map((section, secIdx) => {
                  const sectionOutfits = indexedOutfits.filter(
                    ({ block }) => block.afterSectionIndex === secIdx,
                  );
                  return (
                    <section key={section.id} className="jnProseSection" aria-labelledby={section.id}>
                      <h2 id={section.id} className="jnProseH2">
                        <span className="jnH2Num">{String(secIdx + 1).padStart(2, "0")}</span>
                        <span>{section.heading}</span>
                      </h2>
                      {renderBlocks(section.blocks, `sec-${secIdx}`)}
                      {sectionOutfits.map(({ block, index }) => (
                        <OutfitBlockSection
                          key={`${section.id}-outfit-${index}`}
                          block={block}
                          index={index}
                          productsMap={productsMap}
                          loading={productsLoading}
                        />
                      ))}
                    </section>
                  );
                })}

                {trailingOutfits.map(({ block, index }) => (
                  <OutfitBlockSection
                    key={`trailing-outfit-${index}`}
                    block={block}
                    index={index}
                    productsMap={productsMap}
                    loading={productsLoading}
                  />
                ))}
              </div>
            </div>

            {doc.headings.length > 0 ? (
              <aside className="jnTocAside" aria-label={t("Mục lục")}>
                <p className="jnTocLabel">{t("Mục lục")}</p>
                <ul className="jnTocList">
                  {doc.headings.map((h, i) => (
                    <li key={h.id}>
                      <a
                        href={`#${h.id}`}
                        className="jnTocLink"
                        aria-current={activeHeading === h.id ? "location" : undefined}
                      >
                        <span className="jnTocNum">{String(i + 1).padStart(2, "0")}</span>
                        <span>{h.text}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </aside>
            ) : null}
          </div>

          {article.collectionSlug ? (
            <section className="jnCollectionBanner" aria-labelledby="jn-col-banner-title">
              <svg className="jnBannerThread" viewBox="0 0 520 170" aria-hidden="true" focusable="false">
                <path d={THREAD_PATH} />
              </svg>
              <div className="jnBannerCopy">
                <p className="jnBannerKicker">
                  {seasonKeyLabel ? `${t("Bộ sưu tập theo mùa")} · ${t(seasonKeyLabel)}` : t("Bộ sưu tập trong bài")}
                </p>
                <h2 className="jnBannerTitle" id="jn-col-banner-title">
                  {collectionDetail
                    ? collectionName(t.lang, collectionDetail.collection)
                    : article.collectionSlug === "thu-dong-2026"
                      ? t("Thu Đông")
                      : t("Bộ sưu tập")}
                </h2>
                {collectionDetail && collectionDescription(t.lang, collectionDetail.collection) ? (
                  <p className="jnBannerDesc">
                    {collectionDescription(t.lang, collectionDetail.collection)}
                  </p>
                ) : null}
                <Link className="jnBannerCta" href={`/bo-suu-tap/${article.collectionSlug}`}>
                  {t("Khám phá bộ sưu tập")}
                  <Icon name="arrowRight" size={16} />
                </Link>
              </div>
              {bannerThumbs.length > 0 ? (
                <div className="jnBannerThumbs" aria-hidden="true">
                  {bannerThumbs.map((src) => (
                    <span key={src} className="jnBannerThumb">
                      {/* eslint-disable-next-line @next/next/no-img-element -- ảnh catalog qua BFF cùng origin */}
                      <img src={src} alt="" loading="lazy" decoding="async" />
                    </span>
                  ))}
                </div>
              ) : null}
            </section>
          ) : null}

          {related.length > 0 ? (
            <section className="jnRelated" aria-labelledby="jn-related-title">
              <div className="jnRelatedHead">
                <h2 id="jn-related-title">{t("Bài viết liên quan")}</h2>
                <Link href="/tap-chi" className="jnBackLink">
                  {t("Xem tất cả bài viết")}
                  <Icon name="arrowRight" size={15} />
                </Link>
              </div>
              <div className="jnRelatedGrid">
                {related.map((item) => (
                  <Link key={item.slug} href={`/tap-chi/${item.slug}`} className="jnCard">
                    <div className="jnCardMedia">
                      <Image
                        src={item.coverImage}
                        alt={item.coverAlt[t.lang]}
                        width={1376}
                        height={768}
                        sizes="(max-width: 760px) calc(100vw - 32px), 340px"
                        className="jnCardImg"
                      />
                    </div>
                    <div className="jnCardBody">
                      <div className="jnMetaRow">
                        <span className="jnCatBadge">{item.categoryName[t.lang]}</span>
                        <span>{t("{0} phút đọc", [item.readingMinutes])}</span>
                      </div>
                      <h3 className="jnCardTitle">{item.title[t.lang]}</h3>
                      <p className="jnCardDek">{item.dek[t.lang]}</p>
                      <div className="jnCardFoot">
                        <span>{formatJournalDate(item.publishedAt, t.lang)}</span>
                        <span className="jnCardFootCue">
                          {t("Đọc bài viết")}
                          <Icon name="arrowRight" size={14} />
                        </span>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          ) : null}
        </article>
      </div>
    </StorefrontShell>
  );
}
