"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import type { CustomerCart } from "@/lib/customer-commerce";
import { fetchCustomerCart } from "@/lib/customer-commerce-client";
import { authMe } from "@/lib/customer-auth-client";
import { customerCartMode } from "@/lib/customer-cart-mode";
import { cartKey, readCart, writeCart } from "@/components/storefront/storefront-client";
import { readGuestSelection, writeGuestSelection } from "./cart-selection";
import { hasGuestLines, mergeGuestCart } from "./guest-cart-merge";
import { carryBuyNowLine, readBuyNowIntent } from "./buy-now";

// A tiny browser store is used instead of React context because the header and
// route-level client chunks can be split by Turbopack; both must observe the
// exact same server-cart state. The token still never enters the browser.
type CartState = {
  cart: CustomerCart | null;
  loading: boolean;
  error: string;
  authState: "checking" | "authenticated" | "guest" | "demo" | "error";
};

const EVENT = "fasearch-customer-cart-state";
const KEY = "__fasearchCustomerCartState";
const EMPTY: CartState = { cart: null, loading: true, error: "", authState: "checking" };

type GlobalCart = typeof globalThis & { [KEY]?: CartState };
function current(): CartState {
  if (typeof window === "undefined") return EMPTY;
  return (window as GlobalCart)[KEY] ?? EMPTY;
}
function publish(next: CartState) {
  if (typeof window === "undefined") return;
  (window as GlobalCart)[KEY] = next;
  window.dispatchEvent(new Event(EVENT));
}
function subscribe(listener: () => void) {
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}
export function setCustomerCart(cart: CustomerCart | null) {
  const state = current();
  if (state.authState === "demo") return;
  publish({ ...state, cart, loading: false, error: "", authState: cart ? "authenticated" : "guest" });
}
let refreshVersion = 0;

export async function refreshCustomerCart(signal?: AbortSignal) {
  const version = ++refreshVersion;
  const obsolete = () => signal?.aborted || version !== refreshVersion;
  publish({ ...current(), loading: true, error: "" });
  try {
    const identity = await authMe(signal);
    if (obsolete()) return;
    if (customerCartMode(identity) === "demo") {
      try {
        if (localStorage.getItem(cartKey("demo")) === null) {
          writeCart(readCart(), "demo");
          writeGuestSelection(readGuestSelection(), "demo");
        } else {
          // Khách bấm "Mua ngay" rồi đăng nhập tài khoản demo đã có giỏ: mang đúng dòng đó sang.
          const intent = readBuyNowIntent();
          const carried = intent ? carryBuyNowLine(readCart(), readCart("demo"), intent.skuId) : null;
          if (carried) writeCart(carried, "demo");
        }
      } catch { /* Browsers can disable local storage. */ }
      publish({ cart: null, loading: false, error: "", authState: "demo" });
      return;
    }

    let cart = await fetchCustomerCart(signal);
    if (!obsolete() && hasGuestLines()) cart = (await mergeGuestCart()).cart ?? cart;
    if (!obsolete()) publish({ cart, loading: false, error: "", authState: "authenticated" });
  } catch (failure) {
    if (obsolete()) return;
    const status = failure instanceof Error && "status" in failure ? failure.status : undefined;
    if (status === 401) publish({ cart: null, loading: false, error: "", authState: "guest" });
    else publish({ cart: null, loading: false, error: failure instanceof Error ? failure.message : "Không tải được giỏ hàng.", authState: "error" });
  }
}

export function useCustomerCart() {
  const state = useSyncExternalStore(subscribe, current, () => EMPTY);
  const refresh = useCallback(async (signal?: AbortSignal) => refreshCustomerCart(signal), []);
  const setCart = useCallback((cart: CustomerCart | null) => setCustomerCart(cart), []);
  return { ...state, refresh, setCart };
}

export function CustomerCartProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    const controller = new AbortController();
    void Promise.resolve().then(() => refreshCustomerCart(controller.signal));
    const onAuthChange = () => {
      publish(EMPTY);
      void refreshCustomerCart(controller.signal);
    };
    window.addEventListener("fasearch-auth-change", onAuthChange);
    return () => {
      controller.abort();
      window.removeEventListener("fasearch-auth-change", onAuthChange);
    };
  }, []);
  return <>{children}</>;
}
