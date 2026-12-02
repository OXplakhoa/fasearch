"use client";

import { CatalogPhoto } from "@/components/ui/catalog-photo";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useT } from "@/i18n/provider";
import { collectionName, fetchCollections, normalizeCollection, type Collection } from "@/lib/collections";
import { seasonMeta } from "@/app/bo-suu-tap/season";

const CACHE_KEY = "fa-collections-menu-v1";
const CACHE_TTL_MS = 10 * 60_000;

let memoryCache: { at: number; items: Collection[] } | null = null;
let inflight: Promise<Collection[]> | null = null;

function readSessionCache(): Collection[] | null {
  try {
    if (typeof window === "undefined") return null;
    const raw = window.sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { at?: unknown; items?: unknown } | null;
    if (!parsed || typeof parsed.at !== "number" || Date.now() - parsed.at > CACHE_TTL_MS || !Array.isArray(parsed.items)) {
      return null;
    }
    const items = parsed.items.flatMap((row) => {
      try {
        return [normalizeCollection(row)];
      } catch {
        return [];
      }
    });
    return items.length > 0 ? items : null;
  } catch {
    return null;
  }
}

function writeSessionCache(items: Collection[]) {
  try {
    if (typeof window === "undefined") return;
    window.sessionStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), items }));
  } catch {
    // Storage unavailable.
  }
}

export function peekCachedCollections(): Collection[] | null {
  if (memoryCache && Date.now() - memoryCache.at < CACHE_TTL_MS) {
    return memoryCache.items;
  }
  const stored = readSessionCache();
  if (stored) {
    memoryCache = { at: Date.now(), items: stored };
    return stored;
  }
  return null;
}

export async function loadCollectionsCached(signal?: AbortSignal): Promise<Collection[]> {
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  const cached = peekCachedCollections();
  if (cached) return cached;

  inflight ??= fetchCollections().then((items) => {
    if (items.length > 0) {
      memoryCache = { at: Date.now(), items };
      writeSessionCache(items);
    }
    return items;
  }).finally(() => {
    inflight = null;
  });

  if (!signal) return inflight;
  return new Promise<Collection[]>((resolve, reject) => {
    const onAbort = () => reject(new DOMException("Aborted", "AbortError"));
    signal.addEventListener("abort", onAbort, { once: true });
    inflight!.then(
      (data) => {
        signal.removeEventListener("abort", onAbort);
        resolve(data);
      },
      (err) => {
        signal.removeEventListener("abort", onAbort);
        reject(err);
      },
    );
  });
}

type LoadState =
  | { status: "loading"; items: Collection[] }
  | { status: "error"; items: Collection[] }
  | { status: "ready"; items: Collection[] };

function useCollectionsMenuData(active: boolean) {
  const [state, setState] = useState<LoadState>(() => {
    const cached = peekCachedCollections();
    return cached ? { status: "ready", items: cached } : { status: "loading", items: [] };
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!active && state.status === "ready") return;
    if (!active && attempt === 0) return;

    const cached = peekCachedCollections();
    if (cached) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- sync cached collections when dropdown opens
      setState({ status: "ready", items: cached });
      return;
    }

    const controller = new AbortController();
    setState((prev) => (prev.status === "ready" ? prev : { status: "loading", items: prev.items }));
    loadCollectionsCached(controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) {
          setState({ status: "ready", items });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setState({ status: "error", items: [] });
        }
      });
    return () => controller.abort();
  }, [active, attempt, state.status]);

  const retry = useCallback(() => {
    setAttempt((n) => n + 1);
  }, []);

  return { state, retry };
}

function CollectionThumb({ src }: { src: string | null }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="chColThumb" aria-hidden="true">
      {src && !failed ? (
        <CatalogPhoto src={src} alt="" sizes="44px" maxWidth={160} onError={() => setFailed(true)} />
      ) : null}
    </span>
  );
}

export function CollectionsDropdownPanel({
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
  const { state, retry } = useCollectionsMenuData(open);

  if (!open) return null;

  return (
    <div
      id="ch-collections-panel"
      className="chColPop"
      data-instant={instant ? "true" : "false"}
      role="region"
      aria-label={t("Bộ sưu tập theo mùa")}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
    >
      <div className="chColPopHead">
        <span className="chMegaKicker">{t("Bộ sưu tập theo mùa")}</span>
      </div>

      {state.status === "error" ? (
        <div className="chColPopState" role="alert">
          <span>{t("Không tải được bộ sưu tập.")}</span>
          <button type="button" className="chMegaRetry" onClick={retry}>
            {t("Thử lại")}
          </button>
        </div>
      ) : state.status === "loading" ? (
        <ul className="chColPopList" aria-busy="true" aria-label={t("Đang tải…")}>
          {[0, 1, 2, 3].map((idx) => (
            <li key={idx} aria-hidden="true">
              <span className="chColPopItem chBrandTileSkel">
                <span className="chColThumb chSkelBox" />
                <span className="chColPopCopy">
                  <span className="chSkelLine" />
                  <span className="chSkelLine chSkelShort" />
                </span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="chColPopList">
          {state.items.slice(0, 4).map((c) => {
            const meta = seasonMeta(c.season);
            const cover = c.heroImageUrl ?? c.previewImages[0] ?? null;
            return (
              <li key={c.slug}>
                <Link className="chColPopItem" href={`/bo-suu-tap/${c.slug}`} onClick={onSelect}>
                  <CollectionThumb src={cover} />
                  <span className="chColPopCopy">
                    {meta ? (
                      <span className="chColPopSeason">
                        <span>{meta.issue}</span>
                        <span aria-hidden="true">·</span>
                        <span>{t(meta.label)}</span>
                      </span>
                    ) : null}
                    <span className="chColPopTitle">{collectionName(t.lang, c)}</span>
                    <span className="chColPopCount">{t("{0} sản phẩm", [c.productCount])}</span>
                  </span>
                  <span className="chColPopArrow" aria-hidden="true">→</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      <div className="chColPopFoot">
        <Link className="chMegaHeadLink" href="/bo-suu-tap" onClick={onSelect}>
          <span>{t("Xem tất cả bộ sưu tập")}</span>
          <span aria-hidden="true">→</span>
        </Link>
      </div>
    </div>
  );
}

export function MobileCollectionsAccordion({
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
  const { state, retry } = useCollectionsMenuData(menuOpen && expanded);

  const isCurrent =
    active === "/bo-suu-tap" ||
    (Boolean(active?.startsWith("/bo-suu-tap/")) && !active?.startsWith("/bo-suu-tap/thuong-hieu"));

  return (
    <div className="chMobSection">
      <div className="chMobSplit">
        <Link
          href="/bo-suu-tap"
          className="chMobSplitLink"
          aria-current={isCurrent ? "page" : undefined}
          onClick={onNavigate}
        >
          {t("Bộ sưu tập")}
        </Link>
        <button
          type="button"
          className="chMobSplitToggle"
          aria-expanded={expanded}
          aria-controls="ch-mob-collections"
          aria-label={t("Mở danh sách bộ sưu tập")}
          onClick={() => setExpanded((v) => !v)}
        >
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
      </div>

      {expanded ? (
        <div id="ch-mob-collections" className="chMobSub">
          {state.status === "error" ? (
            <div className="chMobState" role="alert">
              <span>{t("Không tải được bộ sưu tập.")}</span>
              <button type="button" className="chMegaRetry" onClick={retry}>
                {t("Thử lại")}
              </button>
            </div>
          ) : state.status === "loading" ? (
            <div className="chMobColList" aria-busy="true">
              {[0, 1, 2, 3].map((i) => (
                <span key={i} className="chMobColSkel chBrandTileSkel" aria-hidden="true" />
              ))}
            </div>
          ) : (
            <ul className="chMobColList">
              {state.items.slice(0, 4).map((c) => {
                const meta = seasonMeta(c.season);
                return (
                  <li key={c.slug}>
                    <Link
                      href={`/bo-suu-tap/${c.slug}`}
                      className="chMobColLink"
                      onClick={onNavigate}
                    >
                      <span className="chMobColName">{collectionName(t.lang, c)}</span>
                      {meta ? (
                        <span className="chMobColMeta">{meta.issue} · {t(meta.label)}</span>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          <Link className="chMobAllLink" href="/bo-suu-tap" onClick={onNavigate}>
            <span>{t("Xem tất cả bộ sưu tập")}</span>
            <span aria-hidden="true">→</span>
          </Link>
        </div>
      ) : null}
    </div>
  );
}
