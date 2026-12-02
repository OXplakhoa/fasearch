import type { CustomerCartItem } from "../../lib/customer-commerce.ts";

import type { LocalCartMode } from "../../lib/customer-cart-mode.ts";

export const SIGNED_IN_SELECTION_KEY = "fasearch-cart-sel-v1";
export const GUEST_SELECTION_KEY = "fasearch-guest-cart-sel-v1";

export type SelectionSnapshot<K extends string | number> = {
  selected: K[];
  known: K[];
};

export type GuestSelectionLine = {
  id: number;
  skuId?: number;
  meta?: string;
};

export function isCartItemOutOfStock(item: Pick<CustomerCartItem, "availableStock" | "available">): boolean {
  return item.available === false || (item.availableStock != null && item.availableStock <= 0);
}

export function guestLineKey(line: GuestSelectionLine): string {
  return typeof line.skuId === "number" && Number.isSafeInteger(line.skuId) && line.skuId > 0
    ? `sku:${line.skuId}`
    : `item:${line.id}:${line.meta ?? ""}`;
}

function dedupe<K extends string | number>(list: Iterable<K>): K[] {
  const seen = new Set<K>();
  const out: K[] = [];
  for (const item of list) {
    if (!seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return out;
}

/**
 * Reconciles persisted selection against current cart items:
 * - First visit (`stored === null`): all selectable lines default to selected.
 * - Subsequent visits: existing lines keep their checked/unchecked state;
 *   newly added selectable lines default to selected; removed or out-of-stock lines are pruned.
 */
export function reconcileSelection<K extends string | number>(
  allKeys: K[],
  selectableKeys: K[],
  stored: SelectionSnapshot<K> | null,
): SelectionSnapshot<K> {
  const uniqAll = dedupe(allKeys);
  const uniqSelectable = dedupe(selectableKeys);
  if (stored === null) {
    return { selected: uniqSelectable, known: uniqAll };
  }
  const prevSelected = new Set(stored.selected);
  const prevKnown = new Set(stored.known);
  const selected = uniqSelectable.filter((key) => prevSelected.has(key) || !prevKnown.has(key));
  return { selected, known: uniqAll };
}

export function toggleSelectionItem<K extends string | number>(
  current: SelectionSnapshot<K>,
  key: K,
  selectableKeys: K[],
): SelectionSnapshot<K> {
  const selectableSet = new Set(selectableKeys);
  if (!selectableSet.has(key)) return current;
  const currentSet = new Set(current.selected);
  if (currentSet.has(key)) currentSet.delete(key);
  else currentSet.add(key);
  return {
    selected: dedupe(selectableKeys).filter((k) => currentSet.has(k)),
    known: dedupe(current.known),
  };
}

export function toggleSelectAll<K extends string | number>(
  current: SelectionSnapshot<K>,
  selectableKeys: K[],
): SelectionSnapshot<K> {
  const uniqSelectable = dedupe(selectableKeys);
  const selectedSet = new Set(current.selected);
  const allChecked = uniqSelectable.length > 0 && uniqSelectable.every((k) => selectedSet.has(k));
  return {
    selected: allChecked ? [] : uniqSelectable,
    known: dedupe(current.known),
  };
}

export function prunePurchasedSkus(
  stored: SelectionSnapshot<number> | null,
  purchasedSkuIds: number[],
): SelectionSnapshot<number> | null {
  if (!stored) return null;
  const bought = new Set(purchasedSkuIds);
  return {
    selected: stored.selected.filter((id) => !bought.has(id)),
    known: stored.known.filter((id) => !bought.has(id)),
  };
}

export function sameSnapshot<K extends string | number>(
  a: SelectionSnapshot<K> | null,
  b: SelectionSnapshot<K> | null,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  if (a.selected.length !== b.selected.length || a.known.length !== b.known.length) return false;
  for (let i = 0; i < a.selected.length; i++) if (a.selected[i] !== b.selected[i]) return false;
  for (let i = 0; i < a.known.length; i++) if (a.known[i] !== b.known[i]) return false;
  return true;
}

function readSnapshot<K extends string | number>(
  storageKey: string,
  validKey: (value: unknown) => value is K,
): SelectionSnapshot<K> | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const obj = parsed as { selected?: unknown; known?: unknown };
    if (!Array.isArray(obj.selected) || !Array.isArray(obj.known)) return null;
    return {
      selected: dedupe(obj.selected.filter(validKey)),
      known: dedupe(obj.known.filter(validKey)),
    };
  } catch {
    return null;
  }
}

function writeSnapshot<K extends string | number>(
  storageKey: string,
  snapshot: SelectionSnapshot<K> | null,
): void {
  if (typeof window === "undefined") return;
  try {
    if (!snapshot) window.localStorage.removeItem(storageKey);
    else window.localStorage.setItem(storageKey, JSON.stringify(snapshot));
  } catch {
    /* ignore storage quota / privacy errors */
  }
}

const isPositiveInt = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0;
const isNonEmptyStr = (v: unknown): v is string => typeof v === "string" && v.length > 0;

export function readSignedInSelection(): SelectionSnapshot<number> | null {
  return readSnapshot(SIGNED_IN_SELECTION_KEY, isPositiveInt);
}

export function writeSignedInSelection(snapshot: SelectionSnapshot<number> | null): void {
  writeSnapshot(SIGNED_IN_SELECTION_KEY, snapshot);
}

const localSelectionKeys = { guest: GUEST_SELECTION_KEY, demo: "fasearch-demo-cart-sel-v1" };

export function readGuestSelection(mode: LocalCartMode = "guest"): SelectionSnapshot<string> | null {
  return readSnapshot(localSelectionKeys[mode], isNonEmptyStr);
}

export function writeGuestSelection(snapshot: SelectionSnapshot<string> | null, mode: LocalCartMode = "guest"): void {
  writeSnapshot(localSelectionKeys[mode], snapshot);
}

/**
 * Transfers checked/unchecked choices from merged guest lines into signed-in selection
 * storage so a guest who picked a subset before logging in checks out only those items.
 */
export function carryGuestSelectionToSignedIn(mergedLines: GuestSelectionLine[]): void {
  if (typeof window === "undefined" || mergedLines.length === 0) return;
  const guest = readGuestSelection();
  if (guest) {
    const guestSelected = new Set(guest.selected);
    const guestKnown = new Set(guest.known);
    const signed = readSignedInSelection() ?? { selected: [], known: [] };
    const signedSelected = new Set(signed.selected);
    const signedKnown = new Set(signed.known);
    const mergedKeys = new Set<string>();

    for (const line of mergedLines) {
      const key = guestLineKey(line);
      mergedKeys.add(key);
      if (!isPositiveInt(line.skuId)) continue;
      const wasSelected = guestKnown.has(key) ? guestSelected.has(key) : true;
      signedKnown.add(line.skuId);
      if (wasSelected) signedSelected.add(line.skuId);
      else signedSelected.delete(line.skuId);
    }

    writeSignedInSelection({
      selected: [...signedSelected],
      known: [...signedKnown],
    });

    const remainingSelected = guest.selected.filter((k) => !mergedKeys.has(k));
    const remainingKnown = guest.known.filter((k) => !mergedKeys.has(k));
    writeGuestSelection(
      remainingKnown.length > 0 ? { selected: remainingSelected, known: remainingKnown } : null,
    );
  }
}
