export const RECENT_SEARCHES_KEY = "fa-header-search-recent-v1";
export const MAX_RECENT_SEARCHES = 6;
export const MAX_SEARCH_QUERY_LENGTH = 200;
export const LIVE_SUGGESTION_LIMIT = 5;
export const LIVE_SUGGESTION_MIN_CHARS = 2;
export const LIVE_SUGGESTION_DEBOUNCE_MS = 250;

export type QuickSearchLink = {
  id: string;
  nameVi: string;
  nameEn: string;
  nameJa: string;
  href: string;
};

/** Real verified catalog categories from the live FaSearch catalog (3x2 desktop, 2x3 mobile). */
export const QUICK_SEARCH_LINKS: readonly QuickSearchLink[] = [
  { id: "cat-15", nameVi: "Áo thun", nameEn: "T-shirts", nameJa: "Tシャツ", href: "/san-pham?categoryId=15" },
  { id: "cat-5", nameVi: "Áo khoác & Hoodie", nameEn: "Jackets & Hoodies", nameJa: "ジャケット・パーカー", href: "/san-pham?categoryId=5" },
  { id: "cat-92", nameVi: "Váy", nameEn: "Dresses", nameJa: "ワンピース", href: "/san-pham?categoryId=92" },
  { id: "cat-73", nameVi: "Quần", nameEn: "Pants", nameJa: "パンツ", href: "/san-pham?categoryId=73" },
  { id: "cat-107", nameVi: "Giày", nameEn: "Shoes", nameJa: "シューズ", href: "/san-pham?categoryId=107" },
  { id: "cat-105", nameVi: "Túi & Balo", nameEn: "Bags & Backpacks", nameJa: "バッグ・リュック", href: "/san-pham?categoryId=105" },
];

export function normalizeSearchQuery(raw: string): string {
  return raw.replace(/\s+/g, " ").trim().slice(0, MAX_SEARCH_QUERY_LENGTH);
}

function dedupeKey(term: string): string {
  return term.toLocaleLowerCase("vi");
}

export function readRecentSearches(storage?: Pick<Storage, "getItem"> | null): string[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(RECENT_SEARCHES_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of parsed) {
      if (typeof item !== "string") continue;
      const cleaned = normalizeSearchQuery(item);
      if (!cleaned) continue;
      const key = dedupeKey(cleaned);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(cleaned);
      if (out.length >= MAX_RECENT_SEARCHES) break;
    }
    return out;
  } catch {
    return [];
  }
}

export function pushRecentSearch(list: readonly string[], term: string): string[] {
  const cleaned = normalizeSearchQuery(term);
  if (!cleaned) return [...list].slice(0, MAX_RECENT_SEARCHES);
  const targetKey = dedupeKey(cleaned);
  const next = [cleaned];
  for (const item of list) {
    const normalized = normalizeSearchQuery(item);
    if (!normalized) continue;
    if (dedupeKey(normalized) === targetKey) continue;
    next.push(normalized);
    if (next.length >= MAX_RECENT_SEARCHES) break;
  }
  return next;
}

export function removeRecentSearch(list: readonly string[], term: string): string[] {
  const targetKey = dedupeKey(normalizeSearchQuery(term));
  if (!targetKey) return [...list];
  return list.filter((item) => dedupeKey(normalizeSearchQuery(item)) !== targetKey);
}

export function writeRecentSearches(
  list: readonly string[],
  storage?: Pick<Storage, "setItem" | "removeItem"> | null,
): void {
  if (!storage) return;
  try {
    const cleaned = list
      .map(normalizeSearchQuery)
      .filter(Boolean)
      .slice(0, MAX_RECENT_SEARCHES);
    if (cleaned.length === 0) {
      storage.removeItem(RECENT_SEARCHES_KEY);
    } else {
      storage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(cleaned));
    }
  } catch {
    // Storage unavailable (private mode / quota).
  }
}

export function buildProductSearchHref(keyword: string): string {
  const cleaned = normalizeSearchQuery(keyword);
  if (!cleaned) return "/san-pham";
  return `/san-pham?keyword=${encodeURIComponent(cleaned)}`;
}

export function buildAiSearchHref(keyword: string): string {
  const cleaned = normalizeSearchQuery(keyword);
  if (!cleaned) return "/tim-kiem-ai";
  return `/tim-kiem-ai?q=${encodeURIComponent(cleaned)}`;
}

/**
 * Ctrl+K (Windows/Linux) or ⌘K (macOS) opens the header search — the common
 * convention on many sites. Works even while focus is in another field.
 */
export function shouldTriggerSearchShortcut(input: {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  isComposing?: boolean;
}): boolean {
  if ((input.key ?? "").toLowerCase() !== "k") return false;
  if (!(input.ctrlKey || input.metaKey)) return false;
  if (input.altKey || input.shiftKey || input.isComposing) return false;
  return true;
}

/** Label for the shortcut hint: "⌘K" on Apple platforms, "Ctrl K" elsewhere. */
export function searchShortcutLabel(platform: string | null | undefined): string {
  return /mac|iphone|ipad|ipod/i.test(platform ?? "") ? "⌘K" : "Ctrl K";
}
