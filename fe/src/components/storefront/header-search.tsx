"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useT } from "@/i18n/provider";
import { CatalogPhoto } from "@/components/ui/catalog-photo";
import { useSaleExpiry } from "@/components/promo/use-sale-boundaries";
import { pdpImageIntent } from "@/lib/catalog-image";
import {
  fetchCatalogProducts,
  formatVnd,
  type CatalogProduct,
} from "@/lib/customer-catalog";
import {
  buildAiSearchHref,
  buildProductSearchHref,
  LIVE_SUGGESTION_DEBOUNCE_MS,
  LIVE_SUGGESTION_LIMIT,
  LIVE_SUGGESTION_MIN_CHARS,
  MAX_SEARCH_QUERY_LENGTH,
  normalizeSearchQuery,
  pushRecentSearch,
  QUICK_SEARCH_LINKS,
  readRecentSearches,
  removeRecentSearch,
  shouldTriggerSearchShortcut,
  searchShortcutLabel,
  writeRecentSearches,
} from "./header-search-data";
import "./header-search.css";

function SuggestionPrice({ product }: { product: CatalogProduct }) {
  const expired = useSaleExpiry(product.sale?.endsAt);
  const sale = !expired && product.sale && !product.sale.soldOut ? product.sale : null;
  return (
    <span className="chSearchSuggestPrice">
      {sale ? (
        <>
          <span className="chSearchPriceNow chSearchPriceSale">{formatVnd(sale.salePrice)}</span>
          <span className="chSearchPriceOld">{formatVnd(product.price)}</span>
        </>
      ) : <span className="chSearchPriceNow">{formatVnd(product.price)}</span>}
    </span>
  );
}

function SearchIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="8.8" cy="8.8" r="5.6" />
      <path d="m13.1 13.1 4 4" />
    </svg>
  );
}

function CloseIcon({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
    >
      <path d="M5 5l10 10M15 5 5 15" />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg
      className="chSearchClockIcon"
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="8" cy="8" r="6" />
      <path d="M8 4.8V8l2.2 1.4" />
    </svg>
  );
}

function AiBadgeIcon() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M1 5V1h4M11 1h4v4M15 11v4h-4M5 15H1v-4" />
      <circle cx="8" cy="8" r="2.2" style={{ fill: "var(--st-citron)" }} stroke="#20211f" strokeWidth="1" />
    </svg>
  );
}

function safeLocalStorage(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

function SuggestionThumb({ src }: { src: string | null }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="chSearchThumb" aria-hidden="true">
      {src && !failed ? (
        <CatalogPhoto
          src={src}
          alt=""
          sizes="44px"
          maxWidth={160}
          onError={() => setFailed(true)}
        />
      ) : null}
    </span>
  );
}

type SuggestState =
  | { status: "idle"; query: string; items: CatalogProduct[]; total: number }
  | { status: "loading"; query: string; items: CatalogProduct[]; total: number }
  | { status: "ready"; query: string; items: CatalogProduct[]; total: number }
  | { status: "error"; query: string; items: CatalogProduct[]; total: number };

type NavChoice =
  | { kind: "product"; id: string; href: string; queryToSave: string }
  | { kind: "all"; id: string; href: string; queryToSave: string }
  | { kind: "recent"; id: string; term: string; href: string }
  | { kind: "category"; id: string; href: string }
  | { kind: "ai"; id: string; href: string };

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

const subscribeNoop = () => () => {};
function readShortcutLabel(): string {
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  return searchShortcutLabel(nav.userAgentData?.platform || nav.platform || nav.userAgent);
}

export function HeaderSearch({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (next: boolean) => void;
}) {
  const t = useT();
  const router = useRouter();
  const dialogId = useId();
  const inputId = `${dialogId}-input`;
  const titleId = `${dialogId}-title`;

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const onOpenChangeRef = useRef(onOpenChange);
  const wasOpenRef = useRef(false);
  const shouldRestoreFocusRef = useRef(true);
  const composingRef = useRef(false);
  const suggestReqRef = useRef(0);

  const [query, setQuery] = useState("");
  const [recent, setRecent] = useState<string[]>([]);
  const [instant, setInstant] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [suggest, setSuggest] = useState<SuggestState>({
    status: "idle",
    query: "",
    items: [],
    total: 0,
  });

  useEffect(() => {
    onOpenChangeRef.current = onOpenChange;
  });

  const closeSearch = useCallback((restoreFocus: boolean) => {
    shouldRestoreFocusRef.current = restoreFocus;
    onOpenChangeRef.current(false);
  }, []);

  const openSearch = useCallback((viaKeyboard: boolean) => {
    setInstant(viaKeyboard);
    setActiveIndex(-1);
    setRecent(readRecentSearches(safeLocalStorage()));
    shouldRestoreFocusRef.current = true;
    onOpenChangeRef.current(true);
  }, []);

  // Global Ctrl+K / ⌘K shortcut on desktop.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        !shouldTriggerSearchShortcut({
          key: event.key,
          ctrlKey: event.ctrlKey,
          metaKey: event.metaKey,
          altKey: event.altKey,
          shiftKey: event.shiftKey,
          isComposing: event.isComposing,
        })
      ) {
        return;
      }
      if (typeof window !== "undefined" && !window.matchMedia("(min-width: 761px)").matches) {
        return;
      }
      event.preventDefault();
      if (!open) openSearch(true);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, openSearch]);

  // "Ctrl K" on the server and non-Apple devices, "⌘K" on Apple platforms.
  const shortcutLabel = useSyncExternalStore(
    subscribeNoop,
    readShortcutLabel,
    () => "Ctrl K",
  );

  // Body scroll lock, autofocus, Escape & focus trap when open, focus restore on close.
  useEffect(() => {
    if (!open) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        if (shouldRestoreFocusRef.current) {
          triggerRef.current?.focus({ preventScroll: true });
        }
      }
      return;
    }

    wasOpenRef.current = true;
    // Sync recent searches each time the overlay opens.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- hydrate localStorage when overlay opens
    setRecent(readRecentSearches(safeLocalStorage()));

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const focusTimer = window.requestAnimationFrame(() => {
      inputRef.current?.focus({ preventScroll: true });
      inputRef.current?.select();
    });

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closeSearch(true);
        return;
      }
      if (event.key !== "Tab") return;
      const container = dialogRef.current;
      if (!container) return;
      const focusables = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (el) => el.offsetParent !== null || el === document.activeElement,
      );
      if (focusables.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const current = document.activeElement as HTMLElement | null;
      if (event.shiftKey) {
        if (!current || current === first || !container.contains(current)) {
          event.preventDefault();
          last.focus({ preventScroll: true });
        }
      } else if (!current || current === last || !container.contains(current)) {
        event.preventDefault();
        first.focus({ preventScroll: true });
      }
    };

    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.cancelAnimationFrame(focusTimer);
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open, closeSearch]);

  const trimmed = normalizeSearchQuery(query);
  const showSuggestionsMode = trimmed.length >= LIVE_SUGGESTION_MIN_CHARS;

  // Debounced live product suggestions via /api/catalog/products.
  useEffect(() => {
    if (!open || !showSuggestionsMode) {
      suggestReqRef.current += 1;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- clear stale suggestion state when query clears
      setSuggest((prev) =>
        prev.status === "idle" && prev.query === "" ? prev : { status: "idle", query: "", items: [], total: 0 },
      );
      return;
    }

    const reqId = ++suggestReqRef.current;
    const controller = new AbortController();
    setSuggest((prev) => ({
      status: "loading",
      query: trimmed,
      items: prev.query === trimmed ? prev.items : [],
      total: prev.query === trimmed ? prev.total : 0,
    }));

    const timer = window.setTimeout(() => {
      fetchCatalogProducts(
        { keyword: trimmed, page: 0, size: LIVE_SUGGESTION_LIMIT, sort: "id,desc" },
        controller.signal,
      )
        .then((page) => {
          if (controller.signal.aborted || suggestReqRef.current !== reqId) return;
          setSuggest({
            status: "ready",
            query: trimmed,
            items: page.items.slice(0, LIVE_SUGGESTION_LIMIT),
            total: page.totalElements,
          });
        })
        .catch(() => {
          if (controller.signal.aborted || suggestReqRef.current !== reqId) return;
          setSuggest({ status: "error", query: trimmed, items: [], total: 0 });
        });
    }, LIVE_SUGGESTION_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, showSuggestionsMode, trimmed]);

  const aiHref = buildAiSearchHref(trimmed);

  // Unified list of keyboard-selectable items for ArrowDown/ArrowUp/Enter navigation.
  const navChoices = useMemo<NavChoice[]>(() => {
    const list: NavChoice[] = [];
    if (showSuggestionsMode) {
      if (suggest.status === "ready") {
        for (const p of suggest.items) {
          list.push({
            kind: "product",
            id: `${dialogId}-opt-p-${p.id}`,
            href: `/san-pham/${p.id}`,
            queryToSave: trimmed,
          });
        }
      }
      list.push({
        kind: "all",
        id: `${dialogId}-opt-all`,
        href: buildProductSearchHref(trimmed),
        queryToSave: trimmed,
      });
    } else {
      recent.forEach((term, idx) => {
        list.push({
          kind: "recent",
          id: `${dialogId}-opt-recent-${idx}`,
          term,
          href: buildProductSearchHref(term),
        });
      });
      QUICK_SEARCH_LINKS.forEach((cat) => {
        list.push({
          kind: "category",
          id: `${dialogId}-opt-cat-${cat.id}`,
          href: cat.href,
        });
      });
    }
    list.push({ kind: "ai", id: `${dialogId}-opt-ai`, href: aiHref });
    return list;
  }, [showSuggestionsMode, suggest.status, suggest.items, trimmed, recent, dialogId, aiHref]);

  const effectiveActiveIndex = activeIndex >= 0 && activeIndex < navChoices.length ? activeIndex : -1;
  const activeChoice = effectiveActiveIndex >= 0 ? navChoices[effectiveActiveIndex] : null;

  useEffect(() => {
    if (!activeChoice) return;
    document.getElementById(activeChoice.id)?.scrollIntoView({ block: "nearest" });
  }, [activeChoice]);

  const saveRecentTerm = useCallback((term: string) => {
    const cleaned = normalizeSearchQuery(term);
    if (!cleaned) return;
    setRecent((prev) => {
      const next = pushRecentSearch(prev, cleaned);
      writeRecentSearches(next, safeLocalStorage());
      return next;
    });
  }, []);

  const handleRemoveRecent = useCallback((term: string) => {
    setRecent((prev) => {
      const next = removeRecentSearch(prev, term);
      writeRecentSearches(next, safeLocalStorage());
      return next;
    });
    setActiveIndex(-1);
  }, []);

  const handleClearAllRecent = useCallback(() => {
    setRecent([]);
    writeRecentSearches([], safeLocalStorage());
    setActiveIndex(-1);
    inputRef.current?.focus({ preventScroll: true });
  }, []);

  const navigateAndClose = useCallback(
    (href: string, termToSave?: string) => {
      if (termToSave) saveRecentTerm(termToSave);
      closeSearch(false);
      router.push(href);
    },
    [closeSearch, router, saveRecentTerm],
  );

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (composingRef.current) return;
    if (activeChoice) {
      if (activeChoice.kind === "product" || activeChoice.kind === "all") {
        navigateAndClose(activeChoice.href, activeChoice.queryToSave);
      } else if (activeChoice.kind === "recent") {
        navigateAndClose(activeChoice.href, activeChoice.term);
      } else {
        navigateAndClose(activeChoice.href);
      }
      return;
    }
    if (!trimmed) return;
    navigateAndClose(buildProductSearchHref(trimmed), trimmed);
  };

  const handleInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing || composingRef.current) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (navChoices.length === 0) return;
      setActiveIndex((prev) => (prev + 1 >= navChoices.length ? 0 : prev + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (navChoices.length === 0) return;
      setActiveIndex((prev) => (prev <= 0 ? navChoices.length - 1 : prev - 1));
    }
  };

  const portal =
    open && typeof document !== "undefined"
      ? createPortal(
          <div className="hmPalette chSearchPortal">
            <div
              className="chSearchBackdrop"
              data-instant={instant ? "true" : "false"}
              aria-hidden="true"
              onClick={() => closeSearch(true)}
            />
            <div
              ref={dialogRef}
              id="ch-search-dialog"
              className="chSearchPanel"
              data-instant={instant ? "true" : "false"}
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
            >
              <div className="chSearchAccent" aria-hidden="true" />
              <span id={titleId} className="sr-only" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap" }}>
                {t("Tìm kiếm sản phẩm")}
              </span>

              <form className="chSearchForm" role="search" onSubmit={handleSubmit}>
                <div className="chSearchFieldWrap">
                  <SearchIcon className="chSearchLeadIcon" />
                  <input
                    ref={inputRef}
                    id={inputId}
                    className="chSearchInput"
                    type="search"
                    enterKeyHint="search"
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    maxLength={MAX_SEARCH_QUERY_LENGTH}
                    value={query}
                    placeholder={t("Tìm áo, váy, giày, thương hiệu…")}
                    aria-label={t("Tìm kiếm sản phẩm")}
                    aria-activedescendant={activeChoice?.id}
                    onChange={(event) => {
                      setQuery(event.target.value);
                      setActiveIndex(-1);
                    }}
                    onCompositionStart={() => {
                      composingRef.current = true;
                    }}
                    onCompositionEnd={() => {
                      composingRef.current = false;
                    }}
                    onKeyDown={handleInputKeyDown}
                  />
                  {query.length > 0 ? (
                    <button
                      type="button"
                      className="chSearchClearBtn"
                      aria-label={t("Xóa từ khóa")}
                      onClick={() => {
                        setQuery("");
                        setActiveIndex(-1);
                        inputRef.current?.focus({ preventScroll: true });
                      }}
                    >
                      <CloseIcon size={16} />
                    </button>
                  ) : null}
                  {trimmed.length > 0 ? (
                    <button type="submit" className="chSearchSubmitBtn">
                      {t("Tìm kiếm")}
                    </button>
                  ) : null}
                </div>
                <button
                  type="button"
                  className="chSearchCloseBtn"
                  aria-label={t("Đóng tìm kiếm")}
                  onClick={() => closeSearch(true)}
                >
                  <CloseIcon size={20} />
                </button>
              </form>

              <div className="chSearchBody">
                {showSuggestionsMode ? (
                  <section className="chSearchSection" aria-label={t("Gợi ý sản phẩm")}>
                    <div className="chSearchSectionHead">
                      <span className="chSearchKicker">{t("Gợi ý sản phẩm")}</span>
                    </div>

                    {suggest.status === "loading" && suggest.items.length === 0 ? (
                      <ul className="chSearchSuggestList" aria-busy="true" aria-label={t("Đang tìm…")}>
                        {[0, 1, 2].map((idx) => (
                          <li key={idx} aria-hidden="true">
                            <span className="chSearchSuggestRow chSearchSkelRow">
                              <span className="chSearchThumb" />
                              <span className="chSearchSuggestCopy">
                                <span className="chSearchSkelLine chSearchSkelShort" />
                                <span className="chSearchSkelLine" />
                              </span>
                              <span className="chSearchSkelPrice" />
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : suggest.status === "ready" && suggest.items.length > 0 ? (
                      <ul className="chSearchSuggestList">
                        {suggest.items.map((product) => {
                          const optId = `${dialogId}-opt-p-${product.id}`;
                          const isActive = activeChoice?.id === optId;
                          return (
                            <li key={product.id}>
                              <Link
                                id={optId}
                                href={`/san-pham/${product.id}`}
                                {...pdpImageIntent(product.imageUrl, `/san-pham/${product.id}`)}
                                className="chSearchSuggestRow"
                                data-active={isActive ? "true" : undefined}
                                onClick={() => {
                                  saveRecentTerm(trimmed);
                                  closeSearch(false);
                                }}
                              >
                                <SuggestionThumb src={product.imageUrl} />
                                <span className="chSearchSuggestCopy">
                                  {product.brandName ? (
                                    <span className="chSearchSuggestBrand">{product.brandName}</span>
                                  ) : null}
                                  <span className="chSearchSuggestName">{product.name}</span>
                                </span>
                                <SuggestionPrice product={product} />
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    ) : suggest.status === "ready" && suggest.items.length === 0 ? (
                      <p className="chSearchEmpty" role="status">
                        {t("Không có sản phẩm phù hợp")}
                      </p>
                    ) : null}

                    <Link
                      id={`${dialogId}-opt-all`}
                      href={buildProductSearchHref(trimmed)}
                      className="chSearchAllRow"
                      data-active={activeChoice?.id === `${dialogId}-opt-all` ? "true" : undefined}
                      onClick={() => {
                        saveRecentTerm(trimmed);
                        closeSearch(false);
                      }}
                    >
                      <span className="chSearchAllRowText">
                        {t("Xem tất cả kết quả cho “{0}”", [trimmed])}
                      </span>
                      <span className="chSearchAllCount">
                        {suggest.status === "ready" && suggest.total > 0 ? `${suggest.total} →` : "→"}
                      </span>
                    </Link>
                  </section>
                ) : (
                  <>
                    {recent.length > 0 ? (
                      <section className="chSearchSection" aria-label={t("Tìm kiếm gần đây")}>
                        <div className="chSearchSectionHead">
                          <span className="chSearchKicker">{t("Tìm kiếm gần đây")}</span>
                          <button
                            type="button"
                            className="chSearchClearAll"
                            onClick={handleClearAllRecent}
                          >
                            {t("Xóa tất cả")}
                          </button>
                        </div>
                        <ul className="chSearchRecentList">
                          {recent.map((term, idx) => {
                            const optId = `${dialogId}-opt-recent-${idx}`;
                            const isActive = activeChoice?.id === optId;
                            return (
                              <li
                                key={term}
                                id={optId}
                                className="chSearchRecentItem"
                                data-active={isActive ? "true" : undefined}
                              >
                                <button
                                  type="button"
                                  className="chSearchRecentLink"
                                  onClick={() => navigateAndClose(buildProductSearchHref(term), term)}
                                >
                                  <ClockIcon />
                                  <span>{term}</span>
                                </button>
                                <button
                                  type="button"
                                  className="chSearchRecentRemove"
                                  aria-label={t("Xóa “{0}” khỏi tìm kiếm gần đây", [term])}
                                  onClick={() => handleRemoveRecent(term)}
                                >
                                  <CloseIcon size={13} />
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      </section>
                    ) : null}

                    <section className="chSearchSection" aria-label={t("Danh mục phổ biến")}>
                      <div className="chSearchSectionHead">
                        <span className="chSearchKicker">{t("Danh mục phổ biến")}</span>
                      </div>
                      <ul className="chSearchCatGrid">
                        {QUICK_SEARCH_LINKS.map((cat) => {
                          const optId = `${dialogId}-opt-cat-${cat.id}`;
                          const isActive = activeChoice?.id === optId;
                          const label = { vi: cat.nameVi, en: cat.nameEn, ja: cat.nameJa }[t.lang];
                          return (
                            <li key={cat.id}>
                              <Link
                                id={optId}
                                href={cat.href}
                                className="chSearchCatLink"
                                data-active={isActive ? "true" : undefined}
                                onClick={() => closeSearch(false)}
                              >
                                <span className="chSearchCatName">{label}</span>
                                <span className="chSearchCatArrow" aria-hidden="true">→</span>
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  </>
                )}
              </div>

              <div className="chSearchFoot">
                <Link
                  id={`${dialogId}-opt-ai`}
                  href={aiHref}
                  className="chSearchAiLink"
                  data-active={activeChoice?.id === `${dialogId}-opt-ai` ? "true" : undefined}
                  onClick={() => closeSearch(false)}
                >
                  <span className="chSearchAiBadge" aria-hidden="true">
                    <AiBadgeIcon />
                  </span>
                  <span className="chSearchAiCopy">
                    <span className="chSearchAiTitle">
                      {trimmed
                        ? t("Tìm bằng AI với “{0}”", [trimmed])
                        : t("Tìm bằng AI")}
                    </span>
                    <span className="chSearchAiSub">
                      {t("Tìm bằng ảnh hoặc mô tả tự nhiên")}
                    </span>
                  </span>
                  <span className="chSearchAiArrow" aria-hidden="true">→</span>
                </Link>
                <div className="chSearchHints" aria-hidden="true">
                  <span className="chSearchHintPair">
                    <kbd className="chSearchHintKey">↑</kbd>
                    <kbd className="chSearchHintKey">↓</kbd>
                    <span>{t("Chọn")}</span>
                  </span>
                  <span className="chSearchHintPair">
                    <kbd className="chSearchHintKey">↵</kbd>
                    <span>{t("Tìm kiếm")}</span>
                  </span>
                  <span className="chSearchHintPair">
                    <kbd className="chSearchHintKey">Esc</kbd>
                    <span>{t("Đóng")}</span>
                  </span>
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="chSearchBtn"
        aria-label={t("Tìm kiếm sản phẩm")}
        title={`${t("Tìm kiếm")} (${shortcutLabel})`}
        aria-keyshortcuts="Control+K Meta+K"
        aria-expanded={open}
        aria-controls="ch-search-dialog"
        aria-haspopup="dialog"
        onClick={() => {
          if (open) closeSearch(true);
          else openSearch(false);
        }}
      >
        <SearchIcon className="chSearchBtnIcon" />
        <span className="chSearchBtnLabel">{t("Tìm kiếm")}</span>
        <kbd className="chSearchKbd" aria-hidden="true">{shortcutLabel}</kbd>
      </button>
      {portal}
    </>
  );
}
