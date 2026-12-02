import { addFavorite, fetchFavorites, removeFavorite } from "@/lib/customer-account-client";

import { authMe, peekAuthIdentity } from "./customer-auth-client";
import { customerCartMode, type LocalCartMode } from "./customer-cart-mode";

export const FAVORITE_EVENT = "fa:favorite";
export const GUEST_FAVORITES_KEY = "fasearch:guest-favorites";

export const DEMO_FAVORITES_KEY = "fasearch:demo-favorites";
const localKeys = { guest: GUEST_FAVORITES_KEY, demo: DEMO_FAVORITES_KEY };

type Favorites = { kind: LocalCartMode | "account"; ids: Set<number> };
let snapshot: Favorites | null = null;
let loading: Promise<Favorites> | null = null;
let generation = 0;

function readGuestFavorites(mode: LocalCartMode = "guest"): Set<number> {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(localKeys[mode]) ?? "[]");
    return new Set(Array.isArray(ids) ? ids.filter((id) => Number.isSafeInteger(id) && id > 0) : []);
  } catch {
    return new Set();
  }
}

function writeGuestFavorites(ids: Set<number>, mode: LocalCartMode = "guest") {
  if (ids.size) localStorage.setItem(localKeys[mode], JSON.stringify([...ids]));
  else localStorage.removeItem(localKeys[mode]);
}

function publish() {
  window.dispatchEvent(new Event(FAVORITE_EVENT));
}

function isUnauthorized(failure: unknown) {
  return failure instanceof Error && "status" in failure && failure.status === 401;
}

export function clearFavoriteCache() {
  generation++;
  snapshot = null;
  loading = null;
  publish();
}

export function invalidateGuestFavorites() {
  if (snapshot && snapshot.kind !== "account") clearFavoriteCache();
}

export function loadFavorites(): Promise<Favorites> {
  if (snapshot) return Promise.resolve(snapshot);
  if (loading) return loading;
  const session = generation;
  loading = (async () => {
    try {
      const ids = new Set<number>();
      try {
        const identity = peekAuthIdentity() ?? await authMe();
        if (session !== generation) return loadFavorites();
        if (customerCartMode(identity) === "demo") {
          snapshot = { kind: "demo", ids: readGuestFavorites("demo") };
          return snapshot;
        }
        let page = 0;
        let totalPages: number;
        do {
          const result = await fetchFavorites(page++, 100);
          result.data.forEach(({ productId }) => ids.add(productId));
          totalPages = result.totalPages;
        } while (page < totalPages && session === generation);
      } catch (failure) {
        if (session !== generation) return loadFavorites();
        if (!isUnauthorized(failure)) throw failure;
        snapshot = { kind: "guest", ids: readGuestFavorites() };
        return snapshot;
      }

      for (const id of readGuestFavorites()) {
        if (session !== generation) return loadFavorites();
        try {
          if (!ids.has(id)) await addFavorite(id);
          ids.add(id);
        } catch (failure) {
          // Deleted or unavailable products return 404. Keep IDs after transient failures.
          if (!(failure instanceof Error && "status" in failure && failure.status === 404)) continue;
        }
        if (session !== generation) return loadFavorites();
        const pending = readGuestFavorites();
        pending.delete(id);
        try { writeGuestFavorites(pending); } catch { /* A later session can retry this idempotent merge. */ }
      }

      if (session !== generation) return loadFavorites();
      snapshot = { kind: "account", ids };
      return snapshot;
    } finally {
      if (session === generation) loading = null;
    }
  })();
  return loading;
}

export async function setFavorite(id: number, loved: boolean) {
  const session = generation;
  const current = await loadFavorites();
  if (session !== generation) return;

  if (current.kind === "account") {
    try {
      if (loved && !current.ids.has(id)) await addFavorite(id);
      if (!loved && current.ids.has(id)) await removeFavorite(id);
    } catch (failure) {
      if (!isUnauthorized(failure) || session !== generation) throw failure;
      clearFavoriteCache();
      return setGuestFavorite(id, loved);
    }
    if (session !== generation) return;
    if (loved) current.ids.add(id);
    else current.ids.delete(id);
    publish();
  } else {
    setGuestFavorite(id, loved, current.kind);
  }
}

function setGuestFavorite(id: number, loved: boolean, mode: LocalCartMode = "guest") {
  const ids = readGuestFavorites(mode);
  if (loved) ids.add(id);
  else ids.delete(id);
  writeGuestFavorites(ids, mode);
  snapshot = { kind: mode, ids };
  publish();
}
