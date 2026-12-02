"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { CollectionCard } from "@/app/bo-suu-tap/collection-card";
import { THREAD_PATH } from "@/app/bo-suu-tap/season";
import { StorefrontShell } from "@/components/storefront/storefront-shell";
import { Icon } from "@/components/ui/icon";
import {
  formatJournalDate,
  getJournalArticles,
  getJournalCategories,
  type JournalArticle,
  type JournalCategorySlug,
} from "@/content/journal/articles";
import { useT } from "@/i18n/provider";
import { fetchCollections, type Collection } from "@/lib/collections";
import { useHomeMotion } from "@/lib/home-motion";
import "./journal.css";

const STAGGER_MS = [0, 55, 100, 135] as const;

function JournalStoryCard({
  article,
  index,
  sizes,
}: {
  article: JournalArticle;
  index: number;
  sizes: string;
}) {
  const t = useT();
  const delay = STAGGER_MS[index % STAGGER_MS.length] ?? 0;

  return (
    <Link
      href={`/tap-chi/${article.slug}`}
      className="jnCard jnEnter"
      style={{ "--jn-delay": `${delay}ms` } as React.CSSProperties}
    >
      <div className="jnCardMedia">
        <Image
          src={article.coverImage}
          alt={article.coverAlt[t.lang]}
          width={1376}
          height={768}
          sizes={sizes}
          className="jnCardImg"
        />
      </div>
      <div className="jnCardBody">
        <div className="jnMetaRow">
          <span className="jnCatBadge">{article.categoryName[t.lang]}</span>
          <span>{t("{0} phút đọc", [article.readingMinutes])}</span>
        </div>
        <h2 className="jnCardTitle">{article.title[t.lang]}</h2>
        <p className="jnCardDek">{article.dek[t.lang]}</p>
        <div className="jnCardFoot">
          <span>{formatJournalDate(article.publishedAt, t.lang)}</span>
          <span className="jnCardFootCue">
            {t("Đọc bài viết")}
            <Icon name="arrowRight" size={14} />
          </span>
        </div>
      </div>
    </Link>
  );
}

export function JournalListView({ initialCategory = "all" }: { initialCategory?: JournalCategorySlug | "all" }) {
  const t = useT();
  const { enabled: motionOn } = useHomeMotion();
  const [activeCategory, setActiveCategory] = useState<JournalCategorySlug | "all">(initialCategory);
  const [collections, setCollections] = useState<Collection[]>([]);

  const articles = getJournalArticles();
  const categories = getJournalCategories();

  useEffect(() => {
    const controller = new AbortController();
    fetchCollections(controller.signal)
      .then((items) => {
        if (controller.signal.aborted) return;
        const preferred = ["thu-dong-2026", "tet-2027"];
        const sorted = [...items].sort((a, b) => {
          const ia = preferred.indexOf(a.slug);
          const ib = preferred.indexOf(b.slug);
          if (ia !== -1 && ib !== -1) return ia - ib;
          if (ia !== -1) return -1;
          if (ib !== -1) return 1;
          return 0;
        });
        setCollections(sorted.slice(0, 2));
      })
      .catch(() => {
        // Optional mid-page shelf: fail silently without visual noise.
      });
    return () => controller.abort();
  }, []);

  function selectCategory(next: JournalCategorySlug | "all") {
    setActiveCategory(next);
    if (typeof window !== "undefined") {
      const url = next === "all" ? "/tap-chi" : `/tap-chi?category=${encodeURIComponent(next)}`;
      window.history.replaceState(null, "", url);
    }
  }

  const filtered =
    activeCategory === "all" ? articles : articles.filter((a) => a.category === activeCategory);

  const lead = activeCategory === "all" ? filtered[0] : null;
  const pair = activeCategory === "all" ? filtered.slice(1, 3) : [];
  const trio = activeCategory === "all" ? filtered.slice(3) : [];

  return (
    <StorefrontShell active="/tap-chi" themed palette="customer" header="customer">
      <div className="jnPage" data-motion={motionOn ? "on" : "off"}>
        <div className="jnWrap">
          <header className="jnMasthead">
            <svg className="jnThread" viewBox="0 0 520 170" aria-hidden="true" focusable="false">
              <path d={THREAD_PATH} pathLength={100} />
            </svg>
            <p className="jnKicker">{t("Tạp chí FaSearch")}</p>
            <h1>{t("Tạp chí phong cách.")}</h1>
            <p className="jnSubtitle">{t("Phối đồ thực tế, chất liệu và nhịp mặc đẹp mỗi ngày.")}</p>
          </header>

          <div className="jnFilters" role="group" aria-label={t("Lọc theo chuyên mục")}>
            <button
              type="button"
              className="jnFilterChip"
              aria-pressed={activeCategory === "all"}
              onClick={() => selectCategory("all")}
            >
              {activeCategory === "all" ? <span className="jnChipDot" aria-hidden="true" /> : null}
              <span>{t("Tất cả")}</span>
              <span className="jnChipCount">{articles.length}</span>
            </button>
            {categories.map((cat) => {
              const selected = activeCategory === cat.slug;
              return (
                <button
                  key={cat.slug}
                  type="button"
                  className="jnFilterChip"
                  aria-pressed={selected}
                  onClick={() => selectCategory(cat.slug)}
                >
                  {selected ? <span className="jnChipDot" aria-hidden="true" /> : null}
                  <span>{cat.name[t.lang]}</span>
                  <span className="jnChipCount">{cat.count}</span>
                </button>
              );
            })}
          </div>

          {filtered.length === 0 ? (
            <p className="jnEmpty">{t("Không có bài viết nào trong chuyên mục này.")}</p>
          ) : activeCategory === "all" ? (
            <>
              {lead ? (
                <Link
                  href={`/tap-chi/${lead.slug}`}
                  className="jnLead jnEnter"
                  style={{ "--jn-delay": "0ms" } as React.CSSProperties}
                >
                  <div className="jnLeadMedia">
                    <Image
                      src={lead.coverImage}
                      alt={lead.coverAlt[t.lang]}
                      width={1376}
                      height={768}
                      sizes="(max-width: 1060px) calc(100vw - 32px), 680px"
                      priority
                      className="jnLeadImg"
                    />
                  </div>
                  <div className="jnLeadBody">
                    <div className="jnMetaRow">
                      <span className="jnFeaturedTag">{t("Nổi bật")}</span>
                      <span className="jnCatBadge">{lead.categoryName[t.lang]}</span>
                      <span>{t("{0} phút đọc", [lead.readingMinutes])}</span>
                    </div>
                    <h2 className="jnLeadTitle">{lead.title[t.lang]}</h2>
                    <p className="jnLeadDek">{lead.dek[t.lang]}</p>
                    <span className="jnReadCue">
                      {t("Đọc bài viết")}
                      <Icon name="arrowRight" size={16} />
                    </span>
                  </div>
                </Link>
              ) : null}

              {pair.length > 0 ? (
                <div className="jnPairGrid">
                  {pair.map((article, idx) => (
                    <JournalStoryCard
                      key={article.slug}
                      article={article}
                      index={idx + 1}
                      sizes="(max-width: 760px) calc(100vw - 32px), 580px"
                    />
                  ))}
                </div>
              ) : null}

              {collections.length > 0 ? (
                <section className="jnSeasonBand" aria-labelledby="jn-season-title">
                  <div className="jnSeasonHead">
                    <div>
                      <p className="jnKicker">{t("Bộ sưu tập theo mùa")}</p>
                      <h2 id="jn-season-title">{t("Sắc thái bốn mùa.")}</h2>
                    </div>
                    <Link href="/bo-suu-tap" className="jnSeasonLink">
                      {t("Xem tất cả →")}
                    </Link>
                  </div>
                  <ul className="jnSeasonGrid">
                    {collections.map((c, idx) => (
                      <CollectionCard key={c.id} c={c} index={idx} className="jnSeasonItem" />
                    ))}
                  </ul>
                </section>
              ) : null}

              {trio.length > 0 ? (
                <div className="jnTrioGrid">
                  {trio.map((article, idx) => (
                    <JournalStoryCard
                      key={article.slug}
                      article={article}
                      index={idx}
                      sizes="(max-width: 760px) calc(100vw - 32px), (max-width: 1060px) 46vw, 390px"
                    />
                  ))}
                </div>
              ) : null}
            </>
          ) : (
            <div className="jnFilteredGrid">
              {filtered.map((article, idx) => (
                <JournalStoryCard
                  key={article.slug}
                  article={article}
                  index={idx}
                  sizes="(max-width: 760px) calc(100vw - 32px), (max-width: 1060px) 46vw, 390px"
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </StorefrontShell>
  );
}
