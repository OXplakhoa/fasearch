import test from "node:test";
import assert from "node:assert/strict";
import {
  buildAiSearchHref,
  buildProductSearchHref,
  MAX_RECENT_SEARCHES,
  normalizeSearchQuery,
  pushRecentSearch,
  QUICK_SEARCH_LINKS,
  readRecentSearches,
  RECENT_SEARCHES_KEY,
  removeRecentSearch,
  shouldTriggerSearchShortcut,
  searchShortcutLabel,
  writeRecentSearches,
} from "../src/components/storefront/header-search-data.ts";

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    },
    _map: map,
  };
}

test("normalizeSearchQuery trims, collapses whitespace, and caps length", () => {
  assert.equal(normalizeSearchQuery("  áo   khoác \t denim "), "áo khoác denim");
  assert.equal(normalizeSearchQuery("   "), "");
  assert.equal(normalizeSearchQuery("a".repeat(250)).length, 200);
});

test("recent searches deduplicate case-insensitively, keep newest first, and cap at 6", () => {
  let list = [];
  for (const term of ["áo khoác", "váy", "giày", "quần jeans", "hoodie", "túi", "nón"]) {
    list = pushRecentSearch(list, term);
  }
  assert.equal(list.length, MAX_RECENT_SEARCHES);
  assert.deepEqual(list, ["nón", "túi", "hoodie", "quần jeans", "giày", "váy"]);

  // Re-searching an existing term (different case/spacing) moves it to the top without duplicating.
  list = pushRecentSearch(list, "  GIÀY  ");
  assert.equal(list.length, MAX_RECENT_SEARCHES);
  assert.equal(list[0], "GIÀY");
  assert.equal(list.filter((t) => t.toLocaleLowerCase("vi") === "giày").length, 1);

  // Removing a single term leaves others intact.
  list = removeRecentSearch(list, "hoodie");
  assert.deepEqual(list, ["GIÀY", "nón", "túi", "quần jeans", "váy"]);
});

test("readRecentSearches and writeRecentSearches handle storage round-trips and malformed data", () => {
  const storage = memoryStorage({
    [RECENT_SEARCHES_KEY]: JSON.stringify([" áo thun ", 42, "", "ÁO THUN", "váy", "giày"]),
  });
  assert.deepEqual(readRecentSearches(storage), ["áo thun", "váy", "giày"]);

  writeRecentSearches(["áo khoác", "hoodie"], storage);
  assert.deepEqual(readRecentSearches(storage), ["áo khoác", "hoodie"]);

  writeRecentSearches([], storage);
  assert.equal(storage.getItem(RECENT_SEARCHES_KEY), null);

  const corrupt = memoryStorage({ [RECENT_SEARCHES_KEY]: "{not-json" });
  assert.deepEqual(readRecentSearches(corrupt), []);
});

test("search URL builders reuse /san-pham?keyword= and /tim-kiem-ai", () => {
  assert.equal(buildProductSearchHref("  áo khoác  "), "/san-pham?keyword=%C3%A1o%20kho%C3%A1c");
  assert.equal(buildProductSearchHref("   "), "/san-pham");
  assert.equal(buildAiSearchHref("váy linen"), "/tim-kiem-ai?q=v%C3%A1y%20linen");
  assert.equal(buildAiSearchHref(""), "/tim-kiem-ai");
});

test("shouldTriggerSearchShortcut opens on Ctrl+K / Cmd+K only", () => {
  assert.equal(shouldTriggerSearchShortcut({ key: "k", ctrlKey: true }), true);
  assert.equal(shouldTriggerSearchShortcut({ key: "K", ctrlKey: true }), true);
  assert.equal(shouldTriggerSearchShortcut({ key: "k", metaKey: true }), true);
  assert.equal(shouldTriggerSearchShortcut({ key: "k" }), false);
  assert.equal(shouldTriggerSearchShortcut({ key: "/" }), false);
  assert.equal(shouldTriggerSearchShortcut({ key: "/", ctrlKey: true }), false);
  assert.equal(shouldTriggerSearchShortcut({ key: "k", ctrlKey: true, shiftKey: true }), false);
  assert.equal(shouldTriggerSearchShortcut({ key: "k", ctrlKey: true, altKey: true }), false);
  assert.equal(shouldTriggerSearchShortcut({ key: "k", ctrlKey: true, isComposing: true }), false);
});

test("searchShortcutLabel shows ⌘K on Apple platforms, Ctrl K elsewhere", () => {
  assert.equal(searchShortcutLabel("MacIntel"), "⌘K");
  assert.equal(searchShortcutLabel("macOS"), "⌘K");
  assert.equal(searchShortcutLabel("iPhone"), "⌘K");
  assert.equal(searchShortcutLabel("Win32"), "Ctrl K");
  assert.equal(searchShortcutLabel("Windows"), "Ctrl K");
  assert.equal(searchShortcutLabel(""), "Ctrl K");
});

test("QUICK_SEARCH_LINKS point to real catalog routes with both VI and EN labels", () => {
  assert.ok(QUICK_SEARCH_LINKS.length >= 6);
  for (const item of QUICK_SEARCH_LINKS) {
    assert.ok(item.nameVi.trim().length > 0);
    assert.ok(item.nameEn.trim().length > 0);
    assert.match(item.href, /^\/(san-pham\?categoryId=\d+|hang-moi)$/);
  }
});
