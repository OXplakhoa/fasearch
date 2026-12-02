"use client";
import { useT } from "@/i18n/provider";

import Link from "next/link";
import { CustomerAuthLink } from "@/components/customer-auth/customer-auth-link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Icon } from "@/components/ui/icon";
import { readOwnIdentity, type AccountIdentity } from "@/components/account/account-session";

import { LOCAL_CART_KEYS, type LocalCartMode } from "@/lib/customer-cart-mode";

export function cartKey(mode: LocalCartMode = "guest") {
  return LOCAL_CART_KEYS[mode];
}

export type CartItem = { id: number; name: string; price: number; image?: string; qty: number; meta?: string; skuId?: number; color?: string; size?: string };

export function readCart(mode: LocalCartMode = "guest"): CartItem[] {
  try {
    const raw = localStorage.getItem(cartKey(mode));
    const parsed = raw ? (JSON.parse(raw) as CartItem[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeCart(items: CartItem[], mode: LocalCartMode = "guest") {
  localStorage.setItem(cartKey(mode), JSON.stringify(items));
  cartCache[mode] = items;
  window.dispatchEvent(new CustomEvent("fasearch-cart", { detail: items.length }));
}

export function favKey() {
  return "fasearch-favs-v1";
}

// Favorite keys: `sp:<maSp>` for real catalog products, `look:<index>`
// for Stitch lookbook illustrations. Stored as strings; legacy numeric
// entries (batch-1 dev builds) are migrated to `sp:<id>`.
export function readFavs(): string[] {
  try {
    const raw = localStorage.getItem(favKey());
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.map((v) => (typeof v === "number" ? `sp:${v}` : String(v)));
  } catch {
    return [];
  }
}

export function toggleFav(id: string): boolean {
  const favs = readFavs();
  const i = favs.indexOf(id);
  const loved = i < 0;
  if (loved) favs.push(id);
  else favs.splice(i, 1);
  localStorage.setItem(favKey(), JSON.stringify(favs));
  favsCache = favs;
  window.dispatchEvent(new CustomEvent("fasearch-favs", { detail: favs }));
  return loved;
}

// Stable external-store snapshots: getSnapshot must return a cached
// reference, otherwise useSyncExternalStore re-renders in an infinite loop.
const cartCache: Partial<Record<LocalCartMode, CartItem[]>> = {};
const EMPTY_CART: CartItem[] = [];

const cartSnapshots = {
  guest: () => cartCache.guest ??= readCart("guest"),
  demo: () => cartCache.demo ??= readCart("demo"),
};

function subscribeCart(notify: () => void) {
  const onChange = () => {
    delete cartCache.guest;
    delete cartCache.demo;
    notify();
  };
  window.addEventListener("fasearch-cart", onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener("fasearch-cart", onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function useCart(mode: LocalCartMode = "guest"): CartItem[] {
  return useSyncExternalStore(subscribeCart, cartSnapshots[mode], () => EMPTY_CART);
}

let favsCache: string[] | null = null;
const EMPTY_FAVS: string[] = [];

function favsSnapshot(): string[] {
  if (!favsCache) favsCache = readFavs();
  return favsCache;
}

export function useFavs(): string[] {
  return useSyncExternalStore(
    (notify) => {
      const onChange = () => {
        favsCache = null;
        notify();
      };
      window.addEventListener("fasearch-favs", onChange);
      window.addEventListener("storage", onChange);
      return () => {
        window.removeEventListener("fasearch-favs", onChange);
        window.removeEventListener("storage", onChange);
      };
    },
    favsSnapshot,
    () => EMPTY_FAVS,
  );
}

export function CartCount() {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    const sync = () => setCount(readCart().length);
    sync();
    window.addEventListener("fasearch-cart", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("fasearch-cart", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  if (!count) return null;
  return <span className="sfBadge">{count > 99 ? "99+" : count}</span>;
}

export function HeaderAccount() {
  const t = useT();
  const [me, setMe] = useState<AccountIdentity | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    readOwnIdentity()
      .then((identity) => {
        if (live) setMe(identity);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  if (me === null) return (
    <CustomerAuthLink className="sfAccountLink">
      <span className="sfAvatar" aria-hidden="true"><Icon name="user" size={17} /></span>
      <span>{t("Đăng nhập")}</span>
    </CustomerAuthLink>
  );
  return (
    <Link className="sfAccountLink" href="/tai-khoan">
      <span className="sfAvatar" aria-hidden="true">
        {me ? (me.username.slice(0, 1).toUpperCase()) : <Icon name="user" size={17} />}
      </span>
      <span>{me ? me.username : t("Tài Khoản")}</span>
    </Link>
  );
}
