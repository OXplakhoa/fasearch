"use client";
import { CustomerAuthLink } from "@/components/customer-auth/customer-auth-link";
import { sourceT } from "@/i18n/translate";
import { useT } from "@/i18n/provider";
import { tierBreakdown } from "@/lib/tier-breakdown";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { LocalCartMode } from "@/lib/customer-cart-mode";
import { vatIncluded } from "@/lib/vat";
import { StorefrontShell } from "@/components/storefront/storefront-shell";
import { useCustomerCart } from "@/components/customer-commerce/customer-cart-provider";
import { useExpiredSales } from "@/components/promo/use-sale-boundaries";
import { QtyInput } from "@/components/ui/qty-input";
import { startQuantityHold } from "@/lib/quantity-hold";
import { ProductLineImage } from "@/components/customer-commerce/product-line-image";
import { readCart, writeCart, type CartItem as GuestItem } from "@/components/storefront/storefront-client";
import { takeMergeResult } from "@/components/customer-commerce/guest-cart-merge";
import {
  guestLineKey,
  isCartItemOutOfStock,
  readGuestSelection,
  readSignedInSelection,
  reconcileSelection,
  sameSnapshot,
  toggleSelectAll,
  toggleSelectionItem,
  writeGuestSelection,
  writeSignedInSelection,
  type SelectionSnapshot,
} from "@/components/customer-commerce/cart-selection";
import { clearBuyNowIntent } from "@/components/customer-commerce/buy-now";
import { ActionToastHost, showActionToast } from "@/components/ui/action-toast";
import { addCustomerCartItem, mergeGuestCartItem, removeCustomerCartItem, updateCustomerCartItem, clearCustomerCart, fetchCustomerCart, quoteCustomerCart } from "@/lib/customer-commerce-client";
import { CommerceError, formatMoney, type CustomerCartQuote } from "@/lib/customer-commerce";
import { CatalogError, fetchCatalogProduct, type CatalogProductDetail } from "@/lib/customer-catalog";
import { restoreCartLines, type CartRestoreLine } from "./cart-undo";
import { applyCartLine, createCartWrites, type CartReconciliation } from "./cart-writes";
import "@/components/customer-commerce/commerce.css";
import "./page.tsx.css";
import { AnimatedNumber } from "@/components/ui/animated-number";

type GuestLine = GuestItem & { skuId?: number; color?: string; size?: string };

const imageSrc = (url: string | null | undefined) => url?.replace(/^\/api\/v1\/products\/images\//, "/api/catalog/product-images/");
const MAX_QTY = 999;
const lineMetaPrefix = (variant: string | null | undefined) => (variant?.trim() ? `${variant.trim()} · ` : "");
const sameLine = (a: GuestLine, b: GuestLine) => a.id === b.id && (a.meta ?? "") === (b.meta ?? "") && a.skuId === b.skuId;

function CheckGlyph() {
  return (
    <svg viewBox="0 0 14 14" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.5 7.2 5.6 10.2 11.5 3.8" />
    </svg>
  );
}

function MinusGlyph() {
  return (
    <svg viewBox="0 0 14 14" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
      <path d="M3 7h8" />
    </svg>
  );
}

/** Guest lines are put back where they were (or merged into an identical line). */
function restoreGuestLines(removed: { line: GuestLine; index: number }[], mode: LocalCartMode): GuestLine[] {
  const next = readCart(mode);
  for (const { line, index } of [...removed].sort((x, y) => x.index - y.index)) {
    const twin = next.findIndex((entry) => sameLine(entry, line));
    if (twin >= 0) next[twin] = { ...next[twin], qty: Math.min(MAX_QTY, next[twin].qty + line.qty) };
    else next.splice(Math.min(index, next.length), 0, line);
  }
  writeCart(next, mode);
  return next;
}

function LineStepper({ name, quantity, busy, max = MAX_QTY, onSet, onStep }: { name: string; quantity: number; busy: boolean; max?: number; onSet: (next: number) => void; onStep?: (delta: number) => void }) {
  const t = useT();
  // Giữ nút +/− để tăng giảm liên tục: chỉ đổi số hiển thị trong lúc giữ, thả tay mới gửi một lần.
  const [draft, setDraft] = useState<number | null>(null);
  const draftRef = useRef<number | null>(null);
  const hold = useRef<{ pointerId: number; stop: () => void } | null>(null);
  const suppressClick = useRef(false);
  const latest = useRef({ quantity, max, onSet });
  useLayoutEffect(() => { latest.current = { quantity, max, onSet }; }, [quantity, max, onSet]);
  const shown = draft ?? quantity;

  const finish = useCallback(() => {
    const active = hold.current;
    if (!active) return;
    active.stop();
    hold.current = null;
    const final = draftRef.current;
    draftRef.current = null;
    setDraft(null);
    if (final !== null && final !== latest.current.quantity) latest.current.onSet(final);
  }, []);

  useEffect(() => {
    window.addEventListener("blur", finish);
    return () => { window.removeEventListener("blur", finish); finish(); };
  }, [finish]);

  function begin(event: ReactPointerEvent<HTMLButtonElement>, direction: 1 | -1) {
    if (!event.isPrimary || event.button !== 0 || hold.current || busy) return;
    suppressClick.current = false;
    const stopRepeat = startQuantityHold(() => {
      const base = draftRef.current ?? latest.current.quantity;
      const next = Math.min(latest.current.max, Math.max(1, base + direction));
      if (next === base) { window.setTimeout(finish, 0); return false; }
      suppressClick.current = true;
      draftRef.current = next;
      setDraft(next);
      const keepGoing = direction === 1 ? next < latest.current.max : next > 1;
      // Chạm giới hạn thì nút bị vô hiệu và không còn nhận pointerup: chốt luôn giá trị.
      if (!keepGoing) window.setTimeout(finish, 0);
      return keepGoing;
    });
    hold.current = { pointerId: event.pointerId, stop: stopRepeat };
  }

  function end(event: ReactPointerEvent<HTMLButtonElement>) {
    if (hold.current?.pointerId === event.pointerId) finish();
  }

  function click(direction: 1 | -1) {
    if (suppressClick.current) { suppressClick.current = false; return; }
    if (onStep) onStep(direction); else onSet(quantity + direction);
  }

  return (
    <div className="commerce-stepper" aria-label={t("Số lượng {0}", [name])}>
      <button type="button" disabled={busy || shown <= 1} aria-label={t("Giảm {0}", [name])}
        onPointerDown={(event) => begin(event, -1)} onPointerUp={end} onPointerCancel={end} onPointerLeave={end} onClick={() => click(-1)}>−</button>
      <QtyInput className="commerce-qty-input" label={t("Số lượng {0}", [name])} value={shown} max={max} disabled={busy} onCommit={onSet} />
      <button type="button" disabled={busy || shown >= max} aria-label={t("Tăng {0}", [name])}
        onPointerDown={(event) => begin(event, 1)} onPointerUp={end} onPointerCancel={end} onPointerLeave={end} onClick={() => click(1)}>+</button>
    </div>
  );
}

export default function CartPage() {
  const t = useT();
  const { cart, setCart, refresh, loading, authState, error: loadError } = useCustomerCart();
  const demo = authState === "demo";
  const local = demo || authState === "guest";
  const localMode = demo ? "demo" : "guest";
  const [guest, setGuest] = useState<GuestLine[]>([]);
  const [guestProducts, setGuestProducts] = useState<Map<number, CatalogProductDetail | null>>(new Map());
  const [guestSelStored, setGuestSelStored] = useState<SelectionSnapshot<string> | null>(null);
  const [signedSelStored, setSignedSelStored] = useState<SelectionSnapshot<number> | null>(() => readSignedInSelection());
  const [busy, setBusy] = useState<"clear" | "restore" | null>(null);
  const [pendingLines, setPendingLines] = useState<ReadonlyMap<number, number | null>>(new Map());
  const [reconciliation, setReconciliation] = useState<CartReconciliation>("idle");
  const [lineErrors, setLineErrors] = useState<ReadonlyMap<number, unknown>>(new Map());
  const [undoRemaining, setUndoRemaining] = useState<CartRestoreLine[]>([]);
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const bulkPending = useRef<Promise<void> | null>(null);
  const activeAccount = useRef(false);
  const cartRef = useRef(cart);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const focusAfterRemoval = useRef<{ row: HTMLElement; following: HTMLElement[] } | null>(null);
  const removalActions = useRef(new Map<number, () => void>());
  const [writes] = useState(() => createCartWrites({
    write: (skuId, quantity) => quantity === null
      ? removeCustomerCartItem(skuId)
      : updateCustomerCartItem(skuId, quantity),
    apply: (snapshot, skuId) => {
      const next = skuId === undefined || !cartRef.current ? snapshot : applyCartLine(cartRef.current, snapshot, skuId);
      cartRef.current = next;
      setCart(next);
    },
    removed: (skuId) => {
      removalActions.current.get(skuId)?.();
      removalActions.current.delete(skuId);
    },
    fail: (skuId, error) => {
      removalActions.current.delete(skuId);
      setLineErrors((previous) => new Map(previous).set(skuId, error));
      return error instanceof CommerceError && error.status === 409;
    },
    pending: setPendingLines,
    reconciliation: setReconciliation,
    read: fetchCustomerCart,
  }));
  const cartBusy = busy !== null || pendingLines.size > 0;
  const checkoutBusy = cartBusy || reconciliation === "pending";

  useLayoutEffect(() => {
    activeAccount.current = authState === "authenticated";
    return () => { activeAccount.current = false; };
  }, [authState]);

  useLayoutEffect(() => {
    cartRef.current = cart;
    const focus = focusAfterRemoval.current;
    if (!focus || focus.row.isConnected) return;
    focusAfterRemoval.current = null;
    if (document.activeElement !== document.body) return;
    const next = focus.following.find((row) => row.isConnected);
    const remove = next?.querySelector<HTMLButtonElement>(".commerce-remove:not([aria-disabled=true])");
    (remove ?? next ?? titleRef.current)?.focus();
  });

  function prepareRemovalFocus(row: HTMLElement | null) {
    if (!row?.contains(document.activeElement)) return;
    const following: HTMLElement[] = [];
    let sibling = row.nextElementSibling;
    while (sibling instanceof HTMLElement) {
      following.push(sibling);
      sibling = sibling.nextElementSibling;
    }
    focusAfterRemoval.current = { row, following };
  }
  const imported = useRef(false);
  // Vào giỏ hàng: bỏ ý định "Mua ngay" còn treo (lựa chọn giỏ chưa từng bị đổi).
  useEffect(() => { clearBuyNowIntent(); }, []);

  useEffect(() => {
    if (local) {
      void Promise.resolve().then(() => {
        setGuest(readCart(localMode));
        setGuestSelStored(readGuestSelection(localMode));
      });
    }
  }, [local, localMode]);

  const guestProductIds = [...new Set(guest.map((line) => line.id))].sort((a, b) => a - b).join(",");
  useEffect(() => {
    if (!local || !guestProductIds) return;
    const controller = new AbortController();
    void Promise.allSettled(guestProductIds.split(",").map(async (id) => {
      try {
        return [Number(id), await fetchCatalogProduct(id, controller.signal)] as const;
      } catch (failure) {
        if (failure instanceof CatalogError && failure.status === 404) return [Number(id), null] as const;
        throw failure;
      }
    }))
      .then((results) => {
        if (!controller.signal.aborted) {
          setGuestProducts(new Map(results.flatMap((result) => result.status === "fulfilled" ? [result.value] : [])));
        }
      });
    return () => controller.abort();
  }, [local, guestProductIds]);

  // The merge itself runs when the cart loads (customer-cart-provider); here we only report its outcome.
  useEffect(() => {
    if (authState !== "authenticated" || imported.current) return;
    const result = takeMergeResult();
    if (!result) return;
    imported.current = true;
    void Promise.resolve().then(() => {
      setSignedSelStored(readSignedInSelection());
      if (result.ok) setNotice(sourceT("Đã thêm {0} món vào giỏ của bạn.", [result.ok]));
      if (result.failed > 0) {
        setActionError(
          result.failed === 1
            ? sourceT("1 món đã chọn chưa thêm được vào giỏ vì tạm hết hàng. Món đó vẫn được giữ trên thiết bị này để bạn chọn lại.")
            : sourceT("{0} món đã chọn chưa thêm được vào giỏ vì tạm hết hàng. Chúng vẫn được giữ trên thiết bị này.", [result.failed]),
        );
      }
    });
  }, [authState, cart]);

  const boundaries = useMemo(() => [
    ...(cart?.items ?? []).flatMap(({ saleEndsAt }) => saleEndsAt ? [Date.parse(saleEndsAt)] : []),
    ...Array.from(guestProducts.values()).flatMap((product) => product?.sale?.endsAt ? [Date.parse(product.sale.endsAt)] : []),
  ], [cart?.items, guestProducts]);
  const expiredThrough = useExpiredSales(boundaries);
  const lines = useMemo(() => (cart?.items ?? []).map((line) => {
    const quantity = pendingLines.get(line.skuId) ?? line.quantity;
    const expired = line.saleEndsAt && Date.parse(line.saleEndsAt) <= expiredThrough && line.originalUnitPrice !== null;
    const unitPrice = expired ? line.originalUnitPrice ?? line.unitPrice : line.unitPrice;
    if (quantity === line.quantity && !expired) return line;
    return { ...line, quantity, unitPrice, totalPrice: unitPrice * quantity, originalUnitPrice: expired ? null : line.originalUnitPrice };
  }), [cart?.items, expiredThrough, pendingLines]);
  const detachedLineErrors = [...lineErrors].filter(([skuId]) => !lines.some((line) => line.skuId === skuId));

  function lineErrorMessage(failure: unknown) {
    return failure instanceof Error ? t.error(failure) : t("Không cập nhật được giỏ hàng.");
  }

  const signedSelectableKeys = useMemo(
    () => lines.filter((line) => !isCartItemOutOfStock(line)).map((line) => line.skuId),
    [lines],
  );
  const signedSel = useMemo(
    () => reconcileSelection(lines.map((line) => line.skuId), signedSelectableKeys, signedSelStored),
    [lines, signedSelectableKeys, signedSelStored],
  );
  const signedSelectedSet = useMemo(() => new Set(signedSel.selected), [signedSel.selected]);
  const selectedLines = useMemo(() => lines.filter((line) => signedSelectedSet.has(line.skuId)), [lines, signedSelectedSet]);
  const selectedSubtotal = useMemo(() => selectedLines.reduce((sum, line) => sum + line.totalPrice, 0), [selectedLines]);
  const [pricedSelection, setPricedSelection] = useState<{ lines: typeof selectedLines; quote: CustomerCartQuote } | null>(null);
  useEffect(() => {
    if (authState !== "authenticated" || !selectedLines.length || pendingLines.size > 0) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      void quoteCustomerCart(null, 0, controller.signal, selectedLines.map(({ skuId }) => skuId))
        .then((quote) => {
          if (!controller.signal.aborted) setPricedSelection({ lines: selectedLines, quote });
        })
        .catch(() => {});
    }, 250);
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [authState, selectedLines, pendingLines.size]);
  const selectionQuote = pricedSelection?.lines === selectedLines ? pricedSelection.quote : null;
  const cartTier = tierBreakdown(selectionQuote, t);
  const merchandiseDue = selectionQuote?.merchandiseAmountDue ?? selectedSubtotal;
  const signedAllSelected = signedSelectableKeys.length > 0 && selectedLines.length === signedSelectableKeys.length;
  const signedSomeSelected = selectedLines.length > 0 && !signedAllSelected;

  useEffect(() => {
    if (authState !== "authenticated" || !cart) return;
    if (!sameSnapshot(signedSel, readSignedInSelection())) {
      writeSignedInSelection(signedSel);
    }
  }, [authState, cart, signedSel]);

  const guestKeys = useMemo(() => guest.map(guestLineKey), [guest]);
  const guestHiddenKeys = useMemo(() => new Set(guest.filter((line) => {
    const product = guestProducts.get(line.id);
    return product === null || (product != null && (product.status === "DRAFT" || product.status === "DISCONTINUED"
      || (line.skuId != null && !product.variants.some((variant) => variant.skuId === line.skuId))));
  }).map(guestLineKey)), [guest, guestProducts]);
  const guestSelectableKeys = useMemo(() => guest.filter((line) => {
    if (guestHiddenKeys.has(guestLineKey(line))) return false;
    if (!demo) return true;
    const stock = guestProducts.get(line.id)?.variants.find((v) => v.skuId === line.skuId)?.availableStock;
    return line.skuId != null && (stock == null || stock >= line.qty);
  }).map(guestLineKey), [guest, guestHiddenKeys, demo, guestProducts]);
  const guestSel = useMemo(
    () => reconcileSelection(guestKeys, guestSelectableKeys, guestSelStored),
    [guestKeys, guestSelectableKeys, guestSelStored],
  );
  const guestSelectedSet = useMemo(() => new Set(guestSel.selected), [guestSel.selected]);
  const selectedGuest = useMemo(
    () => guest.filter((line) => guestSelectedSet.has(guestLineKey(line))),
    [guest, guestSelectedSet],
  );
  const guestQuantities = new Map<number, number>();
  for (const line of guest) {
    if (!guestHiddenKeys.has(guestLineKey(line))) guestQuantities.set(line.id, (guestQuantities.get(line.id) ?? 0) + line.qty);
  }
  const guestPrices = new Map(guest.map((line) => {
    const product = guestProducts.get(line.id);
    if (!product || guestHiddenKeys.has(guestLineKey(line))) return [guestLineKey(line), null] as const;
    const variant = product.variants.find((v) => v.skuId === line.skuId);
    const sale = product.sale;
    const applies = sale?.endsAt && Date.parse(sale.endsAt) > expiredThrough && !sale.soldOut
      && (sale.remaining === null || sale.remaining >= (guestQuantities.get(line.id) ?? 0));
    const price = (applies ? sale.salePrice : product.price) + (variant?.additionalPrice ?? 0);
    return [guestLineKey(line), price] as const;
  }));
  const guestPricesReady = selectedGuest.every((line) => guestPrices.get(guestLineKey(line)) != null);
  const guestSelectedSubtotal = selectedGuest.reduce((sum, line) => sum + (guestPrices.get(guestLineKey(line)) ?? 0) * line.qty, 0);
  const guestAllSelected = guestSelectableKeys.length > 0 && selectedGuest.length === guestSelectableKeys.length;
  const guestSomeSelected = selectedGuest.length > 0 && !guestAllSelected;

  useEffect(() => {
    if (!local || guest.length === 0) return;
    if (!sameSnapshot(guestSel, readGuestSelection(localMode))) {
      writeGuestSelection(guestSel, localMode);
    }
  }, [local, localMode, guest.length, guestSel]);

  function toggleSignedLine(skuId: number) {
    const next = toggleSelectionItem(signedSel, skuId, signedSelectableKeys);
    setSignedSelStored(next);
    writeSignedInSelection(next);
  }
  function toggleSignedAll() {
    const next = toggleSelectAll(signedSel, signedSelectableKeys);
    setSignedSelStored(next);
    writeSignedInSelection(next);
  }
  function toggleGuestLine(key: string) {
    const next = toggleSelectionItem(guestSel, key, guestSelectableKeys);
    setGuestSelStored(next);
    writeGuestSelection(next, localMode);
  }
  function toggleGuestAll() {
    const next = toggleSelectAll(guestSel, guestSelectableKeys);
    setGuestSelStored(next);
    writeGuestSelection(next, localMode);
  }

  function removeGuest(line: GuestLine, row: HTMLElement | null) {
    prepareRemovalFocus(row);
    const index = guest.findIndex((item) => item === line);
    const next = guest.filter((item) => item !== line);
    const nextKeys = next.map(guestLineKey);
    const nextSel = nextKeys.length ? reconcileSelection(nextKeys, nextKeys.filter((key) => !guestHiddenKeys.has(key)), guestSel) : null;
    setGuest(next);
    setGuestSelStored(nextSel);
    writeGuestSelection(nextSel, localMode);
    writeCart(next, localMode);
    showUndo(line.name, line.image, () => setGuest(restoreGuestLines([{ line, index }], localMode)));
  }
  function clearGuest() {
    const removed = guest.map((line, index) => ({ line, index }));
    setGuest([]);
    setGuestSelStored(null);
    writeGuestSelection(null, localMode);
    writeCart([], localMode);
    showUndo(t("Đã xóa toàn bộ giỏ hàng."), undefined, () => setGuest(restoreGuestLines(removed, localMode)), true);
  }
  function setGuestQty(line: GuestLine, quantity: number) {
    const next = guest.map((item) => (item === line ? { ...item, qty: Math.max(1, Math.min(MAX_QTY, quantity)) } : item));
    setGuest(next);
    writeCart(next, localMode);
  }
  function showUndo(title: string, thumb: string | null | undefined, undo: () => void, whole = false) {
    let used = false;
    showActionToast({
      title: whole ? title : t("Đã xóa khỏi giỏ hàng"),
      detail: whole ? undefined : title,
      thumb: imageSrc(thumb),
      actionLabel: t("Hoàn tác"),
      onAction: () => {
        if (used) return;
        used = true;
        undo();
      },
    });
  }
  function runBulk(kind: "clear" | "restore", run: () => Promise<void>) {
    const previous = bulkPending.current;
    const operation = (previous ?? Promise.resolve()).then(async () => {
      await writes.whenIdle();
      if (!activeAccount.current) return;
      setBusy(kind);
      await run();
    }).finally(() => {
      if (bulkPending.current === operation) {
        bulkPending.current = null;
        setBusy(null);
      }
    });
    bulkPending.current = operation;
    if (!previous) setBusy(kind);
  }

  function restoreSignedIn(items: CartRestoreLine[]) {
    if (items.length === 0) return;
    const skuIds = new Set(items.map((item) => item.skuId));
    runBulk("restore", async () => {
      setActionError("");
      setNotice("");
      // Hidden SKUs can only come back through the retain path; a plain add returns 409.
      const hidden = new Set(items.filter((item) => item.unavailableReason === "HIDDEN").map((item) => item.skuId));
      const addItem = (skuId: number, quantity: number) => hidden.has(skuId) ? mergeGuestCartItem(skuId, quantity) : addCustomerCartItem(skuId, quantity);
      const result = await restoreCartLines({ lines: items, readCart: fetchCustomerCart, addItem });
      if (result.cart) {
        writes.invalidateSnapshot();
        cartRef.current = result.cart;
        setCart(result.cart);
      }
      setUndoRemaining((previous) => [...previous.filter((item) => !skuIds.has(item.skuId)), ...result.remaining]);
      if (result.remaining.length === 0) setNotice(t("Đã khôi phục sản phẩm vào giỏ."));
    });
  }

  function setLineQuantity(skuId: number, quantity: number) {
    if (bulkPending.current) return;
    const confirmed = cartRef.current?.items.find((item) => item.skuId === skuId);
    if (!confirmed || quantity === (writes.desired(skuId) ?? confirmed.quantity)) return;
    clearLineError(skuId);
    writes.request(skuId, quantity, confirmed.quantity);
  }

  function stepLine(skuId: number, delta: number, max: number) {
    const current = writes.desired(skuId) ?? cartRef.current?.items.find((item) => item.skuId === skuId)?.quantity;
    if (current !== undefined) setLineQuantity(skuId, Math.min(max, Math.max(1, current + delta)));
  }

  function clearLineError(skuId: number) {
    setLineErrors((previous) => {
      if (!previous.has(skuId)) return previous;
      const next = new Map(previous);
      next.delete(skuId);
      return next;
    });
    setNotice("");
  }

  function removeLine(skuId: number, row: HTMLElement | null) {
    if (bulkPending.current || writes.desired(skuId) !== undefined) return;
    const removed = cartRef.current?.items.find((item) => item.skuId === skuId);
    if (!removed) return;
    clearLineError(skuId);
    removalActions.current.set(skuId, () => {
      prepareRemovalFocus(row);
      showUndo(removed.productName, removed.imageUrl, () => void restoreSignedIn([removed]));
    });
    writes.request(skuId, null, removed.quantity);
  }

  function clear() {
    if (bulkPending.current || writes.hasPending()) return;
    runBulk("clear", async () => {
      setActionError("");
      const current = cartRef.current;
      try {
        await clearCustomerCart();
        // DELETE success is the server confirmation; render the confirmed empty
        // state directly instead of racing a background cart refetch.
        writes.invalidateSnapshot();
        const empty = current ? { cartId: current.cartId, totalItems: 0, subTotal: 0, items: [] } : null;
        cartRef.current = empty;
        setCart(empty);
        setLineErrors(new Map());
        setSignedSelStored({ selected: [], known: [] });
        writeSignedInSelection({ selected: [], known: [] });
        showUndo(t("Đã xóa toàn bộ giỏ hàng."), undefined, () => restoreSignedIn(current?.items ?? []), true);
      } catch (failure) {
        setActionError(failure instanceof Error ? t.error(failure) : t("Không xóa được giỏ hàng."));
      }
    });
  }

  return (
    <StorefrontShell active="/gio-hang" themed palette="customer" header="customer" footer="none">
      <div className="commercePage">
        <div className="commerce-content">
          <nav className="commerce-crumbs" aria-label={t("Đường dẫn")}>
            <Link href="/">{t("Trang chủ")}</Link><span aria-hidden="true">›</span><span aria-current="page">{t("Giỏ hàng")}</span>
          </nav>
          <h1 className="commerce-title" ref={titleRef} tabIndex={-1}>{t("Giỏ hàng")}</h1>
          {notice ? <p className="commerce-status" role="status">{t.text(notice)}</p> : null}
          {actionError ? <p className="commerce-status is-error" role="alert">{t.text(actionError)}</p> : null}
          {detachedLineErrors.map(([skuId, failure]) => (
            <p className="commerce-status is-error" role="alert" key={skuId}>{lineErrorMessage(failure)}</p>
          ))}
          {authState === "authenticated" && (undoRemaining.length > 0 || busy === "restore") ? (
            <div className={`commerce-status cart-undo${busy === "restore" ? "" : " is-error"}`}>
              <div role="status">
                <p>{busy === "restore" ? t("Đang khôi phục sản phẩm…") : t("Chưa khôi phục được sản phẩm")}</p>
                {undoRemaining.length > 0 ? (
                  <ul>
                    {undoRemaining.map((item) => (
                      <li key={item.skuId}>{[item.productName, item.color, item.size, t("SL {0}", [item.quantity])].filter(Boolean).join(" · ")}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
              {undoRemaining.length > 0 ? (
                <button className="commerce-ghost" type="button" disabled={cartBusy} onClick={() => void restoreSignedIn(undoRemaining)}>{t("Thử lại")}</button>
              ) : null}
            </div>
          ) : null}

          {authState === "checking" || (authState === "authenticated" && loading && !cart) ? <p className="commerce-status" role="status">{t("Đang tải giỏ hàng…")}</p> : null}
          {authState === "error" ? (
            <div className="commerce-empty" role="alert">
              <h2>{loadError.includes("quyền") ? t("Khu vực mua sắm dành cho khách hàng") : t("Không tải được giỏ hàng")}</h2>
              <p>{loadError.includes("quyền")
                ? t("Tài khoản của bạn hiện có vai trò Quản trị viên/Quản lý nên không thể sử dụng giỏ hàng mua sắm. Vui lòng đăng nhập bằng tài khoản Khách hàng để mua hàng hoặc quay lại trang Quản trị.")
                : t.text(loadError)}</p>
              <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap", marginTop: 12 }}>
                {loadError.includes("quyền") ? (
                  <>
                    <Link className="commerce-primary" href="/quan-tri">{t("Đến trang Quản trị →")}</Link>
                    <CustomerAuthLink className="commerce-ghost">{t("Đăng nhập tài khoản Khách hàng")}</CustomerAuthLink>
                  </>
                ) : (
                  <button className="commerce-ghost" type="button" onClick={() => refresh()}>{t("Thử lại")}</button>
                )}
              </div>
            </div>
          ) : null}

          {local && guest.length === 0 ? (
            <div className="commerce-empty cart-empty-state">
              <span className="cart-empty-icon" aria-hidden="true">
                <svg viewBox="0 0 48 48" width="56" height="56" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M8 14h32l-3 22a4 4 0 0 1-4 3.5H15A4 4 0 0 1 11 36L8 14Z" />
                  <path d="M17 14V10a7 7 0 0 1 14 0v4" />
                </svg>
              </span>
              <h2>{t("Giỏ hàng trống")}</h2>
              <p>{t("Chọn một món bạn thích, sau đó thêm vào giỏ để xem lại trước khi thanh toán.")}</p>
              <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap", marginTop: 12 }}>
                <Link className="commerce-primary" href="/san-pham">{t("Khám phá sản phẩm")}</Link>
                {demo ? null : <CustomerAuthLink className="commerce-ghost">{t("Đăng nhập")}</CustomerAuthLink>}
              </div>
            </div>
          ) : null}

          {local && guest.length > 0 ? (
            <div className="commerce-layout">
              <section className="commerce-panel" aria-label={t("Sản phẩm trong giỏ hàng")}>
                <div className="commerce-toolbar">
                  <label className={`cart-select-all${guestSelectableKeys.length === 0 ? " is-disabled" : ""}`}>
                    <span className="cart-check-wrap">
                      <input
                        type="checkbox"
                        className="cart-check-input"
                        checked={guestAllSelected}
                        disabled={guestSelectableKeys.length === 0}
                        ref={(el) => { if (el) el.indeterminate = guestSomeSelected && !guestAllSelected; }}
                        onChange={toggleGuestAll}
                      />
                      <span className="cart-check-box" aria-hidden="true">
                        {guestAllSelected ? <CheckGlyph /> : guestSomeSelected ? <MinusGlyph /> : null}
                      </span>
                    </span>
                    <span className="cart-select-all-label">{t("Chọn tất cả ({0}/{1})", [selectedGuest.length, guestSelectableKeys.length])}</span>
                  </label>
                  <span className="cart-toolbar-total">{guest.length}{" "}{t.count("món", guest.length)}</span>
                </div>
                <ul className="commerce-lines">
                  {guest.map((line) => {
                    const key = guestLineKey(line);
                    const hidden = guestHiddenKeys.has(key);
                    const checked = guestSelectedSet.has(key);
                    const price = guestPrices.get(key);
                    const stock = demo ? guestProducts.get(line.id)?.variants.find((v) => v.skuId === line.skuId)?.availableStock : null;
                    const stockShort = stock != null && stock < line.qty;
                    return (
                      <li className={`commerce-line has-check${hidden || stockShort ? " is-oos" : ""}`} key={key} tabIndex={-1}>
                        <label className={`cart-check${hidden || stockShort ? " is-disabled" : ""}`}>
                          <span className="cart-check-wrap">
                            <input
                              type="checkbox"
                              className="cart-check-input"
                              checked={checked}
                              disabled={hidden || stockShort}
                              aria-label={t("Chọn {0}", [line.name])}
                              onChange={() => toggleGuestLine(key)}
                            />
                            <span className="cart-check-box" aria-hidden="true">
                              {checked ? <CheckGlyph /> : null}
                            </span>
                          </span>
                        </label>
                        <Link href={`/san-pham/${line.id}`} tabIndex={-1} aria-hidden="true"><ProductLineImage className="commerce-line-image" src={imageSrc(line.image)} /></Link>
                        <div>
                          <p className="commerce-line-name"><Link className="commerce-link" href={`/san-pham/${line.id}`}>{line.name}</Link></p>
                          <p className="commerce-line-meta">{lineMetaPrefix(line.meta || [line.color, line.size].filter(Boolean).join(" · "))}{t("Đơn giá")}{" "}{price == null ? "—" : formatMoney(price)}</p>
                          {hidden || stockShort ? <span className="cart-oos-badge">{hidden ? t("Sản phẩm không còn bán.") : t("Tạm hết hàng")}</span> : null}
                        </div>
                        <div className="commerce-line-side">
                          <strong className="commerce-line-total">{price == null ? "—" : formatMoney(price * line.qty)}</strong>
                          <LineStepper name={line.name} quantity={line.qty} busy={hidden || stock === 0} max={Math.max(1, Math.min(MAX_QTY, stock ?? MAX_QTY))} onSet={(n) => setGuestQty(line, n)} />
                          <button className="commerce-remove" type="button" aria-label={t("Xóa {0}", [line.name])} onClick={(event) => removeGuest(line, event.currentTarget.closest("li"))}>{t("Xóa")}</button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
                <button className="commerce-ghost" type="button" onClick={clearGuest}>{t("Xóa toàn bộ giỏ")}</button>
              </section>
              <aside className="commerce-summary" aria-label={t("Tóm tắt giỏ hàng")}>
                <h2>{t("Tóm tắt")}</h2>
                <div className="commerce-summary-row"><span>{t("Tạm tính")}</span><strong>{guestPricesReady ? formatMoney(guestSelectedSubtotal) : "—"}</strong></div>
                <div className="commerce-summary-row"><span>{t("Số món")}</span><strong>{selectedGuest.length}</strong></div>
                <div className="commerce-summary-total"><span>{t("Tổng hàng")}</span><strong>{guestPricesReady ? <AnimatedNumber value={guestSelectedSubtotal} format={formatMoney} /> : "—"}</strong></div>
                <div className="commerce-summary-vat"><span>{t("Đã bao gồm VAT 10%")}</span><span>{guestPricesReady ? formatMoney(vatIncluded(guestSelectedSubtotal)) : "—"}</span></div>
                {selectedGuest.length > 0 ? demo ? (
                  <Link className="commerce-primary" href="/thanh-toan">{t("Tiến hành thanh toán ({0}) →", [selectedGuest.length])}</Link>
                ) : (
                  <CustomerAuthLink className="commerce-primary">{t("Đăng nhập để thanh toán ({0})", [selectedGuest.length])}</CustomerAuthLink>
                ) : (
                  <button className="commerce-primary" type="button" disabled aria-disabled="true">{t("Chọn món để thanh toán")}</button>
                )}
              </aside>
            </div>
          ) : null}

          {authState === "authenticated" && cart ? (
            <div className="commerce-layout">
              <section className="commerce-panel" aria-label={t("Sản phẩm trong giỏ hàng")}>
                {lines.length > 0 ? (
                  <div className="commerce-toolbar">
                    <label className={`cart-select-all${signedSelectableKeys.length === 0 ? " is-disabled" : ""}`}>
                      <span className="cart-check-wrap">
                        <input
                          type="checkbox"
                          className="cart-check-input"
                          checked={signedAllSelected}
                          disabled={signedSelectableKeys.length === 0}
                          ref={(el) => { if (el) el.indeterminate = signedSomeSelected && !signedAllSelected; }}
                          onChange={toggleSignedAll}
                        />
                        <span className="cart-check-box" aria-hidden="true">
                          {signedAllSelected ? <CheckGlyph /> : signedSomeSelected ? <MinusGlyph /> : null}
                        </span>
                      </span>
                      <span className="cart-select-all-label">{t("Chọn tất cả ({0}/{1})", [selectedLines.length, signedSelectableKeys.length])}</span>
                    </label>
                    <span className="cart-toolbar-total">{cart.items.length}{" "}{t.count("món", cart.items.length)}</span>
                  </div>
                ) : (
                  <div className="commerce-toolbar"><span>{cart.items.length}{" "}{t.count("món", cart.items.length)}</span></div>
                )}
                {lines.length === 0 ? (
                  <div className="commerce-empty"><h2>{t("Giỏ đang trống")}</h2><p>{t("Thêm sản phẩm từ trang chi tiết để bắt đầu.")}</p><Link className="commerce-link" href="/san-pham">{t("Xem sản phẩm →")}</Link></div>
                ) : (
                  <ul className="commerce-lines">
                    {lines.map((line) => {
                      const oos = isCartItemOutOfStock(line);
                      const hidden = line.unavailableReason === "HIDDEN";
                      const checked = !oos && signedSelectedSet.has(line.skuId);
                      const maxQty = line.availableStock != null && line.availableStock > 0
                        ? Math.min(MAX_QTY, line.availableStock)
                        : MAX_QTY;
                      const linePending = pendingLines.has(line.skuId);
                      const removing = pendingLines.get(line.skuId) === null;
                      const failure = lineErrors.get(line.skuId);
                      return (
                        <li className={`commerce-line has-check${oos ? " is-oos" : ""}`} key={line.skuId} tabIndex={-1}>
                          <label className={`cart-check${oos ? " is-disabled" : ""}`}>
                            <span className="cart-check-wrap">
                              <input
                                type="checkbox"
                                className="cart-check-input"
                                checked={checked}
                                disabled={oos}
                                aria-label={t("Chọn {0}", [line.productName])}
                                onChange={() => toggleSignedLine(line.skuId)}
                              />
                              <span className="cart-check-box" aria-hidden="true">
                                {checked ? <CheckGlyph /> : null}
                              </span>
                            </span>
                          </label>
                          <ProductLineImage className="commerce-line-image" src={line.imageUrl?.replace(/^\/api\/v1\/products\/images\//, "/api/catalog/product-images/")} />
                          <div>
                            <p className="commerce-line-name">{line.productName}</p>
                            <p className="commerce-line-meta">{lineMetaPrefix([line.color, line.size].filter(Boolean).join(" · "))}{t("Đơn giá")}{" "}{hidden ? "—" : formatMoney(line.unitPrice)}{line.originalUnitPrice !== null && line.originalUnitPrice > line.unitPrice ? <>{" "}<s className="commerce-was">{formatMoney(line.originalUnitPrice)}</s></> : null}</p>
                            {oos ? <span className="cart-oos-badge">{hidden ? t("Sản phẩm không còn bán.") : t("Tạm hết hàng")}</span> : null}
                            {lineErrors.has(line.skuId) ? (
                              <p className="cart-line-error" role="alert">{lineErrorMessage(failure)}</p>
                            ) : null}
                          </div>
                          <div className="commerce-line-side">
                            <strong className="commerce-line-total">{hidden ? "—" : formatMoney(line.totalPrice)}</strong>
                            <LineStepper name={line.productName} quantity={line.quantity} busy={busy !== null || removing || oos} max={maxQty} onSet={(n) => setLineQuantity(line.skuId, n)} onStep={(delta) => stepLine(line.skuId, delta, maxQty)} />
                            <div className="cart-line-actions">
                              <button className="commerce-remove" type="button" aria-disabled={busy !== null || linePending} aria-label={t("Xóa {0}", [line.productName])} onClick={(event) => removeLine(line.skuId, event.currentTarget.closest("li"))}>{t("Xóa")}</button>
                              <span className="cart-line-status" role="status">{linePending ? t(removing ? "Đang xóa…" : "Đang cập nhật…") : ""}</span>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {lines.length ? <button className="commerce-ghost" type="button" disabled={cartBusy} onClick={clear}>{busy === "clear" ? t("Đang xóa…") : t("Xóa toàn bộ giỏ")}</button> : null}
              </section>
              <aside className="commerce-summary" aria-label={t("Tóm tắt giỏ hàng")}>
                <h2>{t("Tóm tắt")}</h2>
                <div className="commerce-summary-row"><span>{t("Tạm tính")}</span><strong>{formatMoney(selectionQuote?.subTotal ?? selectedSubtotal)}</strong></div>
                {cartTier.merchandise ? <div className="commerce-summary-row"><span>{cartTier.merchandise.label}</span><strong>−{formatMoney(cartTier.merchandise.amount)}</strong></div> : null}
                {cartTier.shipping ? <div className="commerce-summary-row"><span>{cartTier.shipping.label}</span></div> : null}
                <div className="commerce-summary-row"><span>{t("Số món")}</span><strong>{selectedLines.length}</strong></div>
                <div className="commerce-summary-total"><span>{t("Tổng hàng")}</span><strong><AnimatedNumber value={merchandiseDue} format={formatMoney} /></strong></div>
                <div className="commerce-summary-vat"><span>{t("Đã bao gồm VAT 10%")}</span><span>{formatMoney(selectionQuote?.vatAmount ?? vatIncluded(merchandiseDue))}</span></div>
                {reconciliation === "failed" && !cartBusy ? (
                  <>
                    <p className="commerce-status is-error" role="alert">{t("Không cập nhật được giỏ hàng.")}</p>
                    <button className="commerce-primary" type="button" onClick={writes.retryReconciliation}>{t("Thử lại")}</button>
                  </>
                ) : selectedLines.length > 0 && !checkoutBusy ? (
                  <Link className="commerce-primary" href="/thanh-toan">{t("Tiến hành thanh toán ({0}) →", [selectedLines.length])}</Link>
                ) : (
                  <button className="commerce-primary" type="button" disabled aria-disabled="true">{t(checkoutBusy ? "Đang cập nhật…" : "Chọn món để thanh toán")}</button>
                )}
              </aside>
            </div>
          ) : null}
        </div>
      </div>
      <ActionToastHost />
    </StorefrontShell>
  );
}
