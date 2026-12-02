"use client";
import { sourceT } from "@/i18n/translate";
import { LANGUAGES } from "@/i18n/config";
import { vi } from "@/i18n/vi";
import { en } from "@/i18n/en";
import { ja } from "@/i18n/ja";
import { LanguageSwitch } from "@/i18n/language-switch";
import { useT } from "@/i18n/provider";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useCart } from "./storefront-client";
import { useCustomerAuthReturn } from "@/components/customer-auth/customer-auth-link";
import { authMe, AuthApiError, isAuthAbort, peekAuthMemory } from "@/lib/customer-auth-client";
import { resolveHeaderAccountNav, type CustomerHeaderAuthState } from "@/lib/customer-header-nav";
import { useCustomerCart } from "@/components/customer-commerce/customer-cart-provider";
import { useStorefrontSale } from "@/components/promo/storefront-sale-provider";
import "./customer-header.css";
import "./nav-menus.css";
import { CustomerThemeMenu } from "./customer-theme-menu";
import { useStickyHeader } from "@/lib/sticky-header";
import { useHomeMotion } from "@/lib/home-motion";
import { loadBrandsWithCounts } from "./brand-menu-data";
import { BrandsMegaPanel, MobileBrandsAccordion } from "./brands-menu";
import {
  CollectionsDropdownPanel,
  loadCollectionsCached,
  MobileCollectionsAccordion,
} from "./collections-menu";
import { HeaderSearch } from "./header-search";

/**
 * CONTROL-HEADER-04 — header Customer đã duyệt (6fdbcee), dùng chung cho các
 * route Customer qua `header="customer"` / `header="customer-focused"`.
 * Bổ sung dropdown Bộ sưu tập, mega menu Thương hiệu (lấy từ /api/catalog/brands),
 * và menu mobile đồng bộ.
 */

type NavKey = "ai" | "products" | "collections" | "brands" | "offers" | "journal" | "account";
type DesktopMenuKey = "collections" | "brands";

const PRODUCT_PATHS = ["/san-pham", "/hang-moi"];

export function currentFor(key: NavKey, active?: string) {
  if (!active) return undefined;
  if (key === "ai") return active === "/tim-kiem-ai" ? "page" : undefined;
  if (key === "products") return PRODUCT_PATHS.includes(active) ? "page" : undefined;
  if (key === "collections") {
    return active === "/bo-suu-tap" || (active.startsWith("/bo-suu-tap/") && !active.startsWith("/bo-suu-tap/thuong-hieu"))
      ? "page"
      : undefined;
  }
  if (key === "brands") {
    return active === "/#thuong-hieu" || active === "/thuong-hieu" || active.startsWith("/bo-suu-tap/thuong-hieu")
      ? "page"
      : undefined;
  }
  if (key === "offers") return active === "/uu-dai" || active === "/black-friday" ? "page" : undefined;
  if (key === "journal") return active.startsWith("/tap-chi") ? "page" : undefined;
  return active.startsWith("/tai-khoan") ? "page" : undefined;
}

function FaSearchMark() {
  return (
    <svg className="chMark" aria-hidden="true" focusable="false" viewBox="0 0 40 40" fill="none">
      <path d="M27 3h10v10M13 37H3V27" stroke="currentColor" strokeWidth="2" />
      <path
        d="m14 10 6 3 6-3 8 6-4 6-4-2v12H14V20l-4 2-4-6 8-6Z"
        fill="#d6ef72"
        stroke="#20211f"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function AiViewfinder() {
  return (
    <svg
      className="chViewfinder"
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

function BagIcon() {
  return (
    <svg
      className="chBag"
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3 7h14l-1.2 10H4.2L3 7Z" />
      <path d="M7 7V5a3 3 0 0 1 6 0v2" />
    </svg>
  );
}

function NavChevron() {
  return (
    <svg
      className="chNavChev"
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
  );
}

const CART_LABELS = { vi: vi["Giỏ hàng"], en: en["Giỏ hàng"], ja: ja["Giỏ hàng"] };

/** Reserve the width of the longest cart label across languages. */
function CartContent({ count, ready }: { count: number; ready: boolean }) {
  const t = useT();
  // Số đếm nảy nhẹ khi giỏ tăng sau lần tải đầu (thêm vào giỏ / mua ngay),
  // không nảy lúc trang mới tải hay khi số giảm. Khóa mới → keyframe chạy lại.
  const [seen, setSeen] = useState<number | null>(null);
  const [bump, setBump] = useState(0);
  if (!ready) {
    // Đăng nhập/đăng xuất làm giỏ tải lại: số nhảy sau đó không phải "thêm vào giỏ".
    if (seen !== null) setSeen(null);
  } else if (seen !== count) {
    if (seen !== null && count > seen) setBump((value) => value + 1);
    setSeen(count);
  }
  const inner = (label: string, live: boolean) => (
    <span className="chCartInner">
      <BagIcon />
      <span className="chCartLabel">{label}</span>
      {live && bump > 0 ? (
        <span
          className="chCartCount"
          data-bump=""
          key={bump}
          onAnimationEnd={(event) => {
            if (event.animationName === "ch-cart-flash") setBump(0);
          }}
        >
          {count}
        </span>
      ) : (
        <span className="chCartCount">{count}</span>
      )}
    </span>
  );
  return (
    <span className="chStable">
      {inner(t("Giỏ hàng"), true)}
      {LANGUAGES.filter((language) => language !== t.lang).map((language) => (
        <span className="chStableGhost" key={language} lang={language} aria-hidden="true">{inner(CART_LABELS[language], false)}</span>
      ))}
    </span>
  );
}

export function CustomerHeader({ active, focused = false }: { active?: string; focused?: boolean }) {
  const t = useT();
  const liveSale = Boolean(useStorefrontSale());
  const saleStatus = liveSale ? t.text("Đang diễn ra") : undefined;
  const customerCart = useCustomerCart();
  const cartState = customerCart.authState;
  const localCount = useCart(cartState === "demo" ? "demo" : "guest").length;
  const count = cartState === "authenticated"
    ? customerCart.cart?.items.length ?? 0
    : cartState === "guest" || cartState === "demo" ? localCount : 0;
  const cartReady = cartState === "guest" || cartState === "demo" || (cartState === "authenticated" && customerCart.cart !== null);
  const detailsRef = useRef<HTMLDetailsElement | null>(null);
  // Chỉ một menu mở tại một thời điểm: mở popover giao diện, ngôn ngữ, tìm kiếm, menu mobile, hoặc nav menu sẽ đóng các menu còn lại.
  const [themeOpen, setThemeOpen] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [activeNavMenu, setActiveNavMenu] = useState<DesktopMenuKey | null>(null);
  const [navInstant, setNavInstant] = useState(false);
  const [focusInside, setFocusInside] = useState(false);
  const { enabled: motionOn } = useHomeMotion();
  // Menu mở hoặc tiêu điểm bàn phím trong header → không tự mở rộng khi cuộn.
  const headerRef = useRef<HTMLElement | null>(null);
  const brandRef = useRef<HTMLAnchorElement | null>(null);
  const collectionsBtnRef = useRef<HTMLButtonElement | null>(null);
  const brandsBtnRef = useRef<HTMLButtonElement | null>(null);
  const openTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const activeNavMenuRef = useRef<DesktopMenuKey | null>(null);
  const openRef = useRef({ theme: false, lang: false, menu: false, nav: false, search: false });
  // Layout effect: ref đã mới trước mọi callback rAF của lần cuộn kế tiếp (effect thường chạy sau paint).
  useLayoutEffect(() => {
    activeNavMenuRef.current = activeNavMenu;
    openRef.current = { theme: themeOpen, lang: langOpen, menu: menuOpen, nav: activeNavMenu !== null, search: searchOpen };
  }, [themeOpen, langOpen, menuOpen, activeNavMenu, searchOpen]);

  const clearHoverTimers = useCallback(() => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearHoverTimers, [clearHoverTimers]);

  const closeMenu = useCallback(() => {
    if (detailsRef.current) detailsRef.current.open = false;
  }, []);

  const closeDesktopMenus = useCallback(() => {
    clearHoverTimers();
    setActiveNavMenu(null);
    setNavInstant(false);
  }, [clearHoverTimers]);

  const openDesktopMenu = useCallback(
    (key: DesktopMenuKey, instant: boolean) => {
      clearHoverTimers();
      setThemeOpen(false);
      setLangOpen(false);
      setSearchOpen(false);
      closeMenu();
      setNavInstant(instant);
      setActiveNavMenu(key);
    },
    [clearHoverTimers, closeMenu],
  );

  const handleSearchOpenChange = useCallback(
    (next: boolean) => {
      if (next) {
        setThemeOpen(false);
        setLangOpen(false);
        closeMenu();
        closeDesktopMenus();
      }
      setSearchOpen(next);
    },
    [closeMenu, closeDesktopMenus],
  );

  const handleLangOpenChange = useCallback(
    (next: boolean) => {
      if (next) {
        setThemeOpen(false);
        setSearchOpen(false);
        closeMenu();
        closeDesktopMenus();
      }
      setLangOpen(next);
    },
    [closeMenu, closeDesktopMenus],
  );

  const toggleDesktopMenu = useCallback(
    (key: DesktopMenuKey) => {
      clearHoverTimers();
      if (activeNavMenuRef.current === key) {
        setActiveNavMenu(null);
        setNavInstant(false);
        return;
      }
      openDesktopMenu(key, activeNavMenuRef.current !== null);
    },
    [clearHoverTimers, openDesktopMenu],
  );

  const scheduleOpenHover = useCallback(
    (key: DesktopMenuKey, event: React.PointerEvent<HTMLElement>) => {
      if (event.pointerType !== "mouse") return;
      if (key === "brands") void loadBrandsWithCounts().catch(() => {});
      else void loadCollectionsCached().catch(() => {});

      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      if (openTimerRef.current !== null) {
        window.clearTimeout(openTimerRef.current);
        openTimerRef.current = null;
      }
      if (activeNavMenuRef.current === key) return;
      if (activeNavMenuRef.current !== null) {
        openDesktopMenu(key, true);
        return;
      }
      openTimerRef.current = window.setTimeout(() => {
        openTimerRef.current = null;
        openDesktopMenu(key, false);
      }, 110);
    },
    [openDesktopMenu],
  );

  const cancelCloseHover = useCallback((event: React.PointerEvent<HTMLElement>) => {
    if (event.pointerType !== "mouse") return;
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const scheduleCloseHover = useCallback((event: React.PointerEvent<HTMLElement>) => {
    if (event.pointerType !== "mouse") return;
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
    }
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setActiveNavMenu(null);
      setNavInstant(false);
    }, 180);
  }, []);

  const onTriggerKeyDown = useCallback(
    (key: DesktopMenuKey, event: React.KeyboardEvent<HTMLButtonElement>) => {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        openDesktopMenu(key, true);
        const panelId = key === "brands" ? "ch-brands-panel" : "ch-collections-panel";
        window.requestAnimationFrame(() => {
          document.getElementById(panelId)?.querySelector<HTMLElement>("a, button")?.focus({ preventScroll: true });
        });
      } else if (event.key === "Escape" && activeNavMenuRef.current === key) {
        event.preventDefault();
        closeDesktopMenus();
      }
    },
    [closeDesktopMenus, openDesktopMenu],
  );

  // Ý định cuộn: wheel/chạm (con trỏ) khác phím. Cuộn bằng con trỏ luôn thu gọn thanh,
  // kể cả khi một control trong header còn :focus-visible (ví dụ sau khi bấm Escape đóng
  // popover). Cuộn bằng phím giữ nguyên cơ chế ghim bằng tiêu điểm bàn phím.
  const pointerIntentRef = useRef(false);
  const [pointerScroll, setPointerScroll] = useState(false);
  const transferRef = useRef(false);
  useEffect(() => {
    const mark = () => { pointerIntentRef.current = true; };
    const onKey = (event: KeyboardEvent) => {
      pointerIntentRef.current = false;
      if (event.key === "Tab") setPointerScroll(false);
    };
    const events = ["wheel", "touchstart", "touchmove", "touchend", "pointerdown"] as const;
    for (const name of events) window.addEventListener(name, mark, { passive: true });
    window.addEventListener("keydown", onKey);
    return () => {
      for (const name of events) window.removeEventListener(name, mark);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  const syncHeaderFocus = useCallback(() => {
    const header = headerRef.current;
    const activeEl = document.activeElement;
    const keyboard = !!header && activeEl instanceof HTMLElement && header.contains(activeEl) && activeEl.matches(":focus-visible");
    const pointer = pointerIntentRef.current;
    setFocusInside(keyboard);
    setPointerScroll(pointer);
    if (openRef.current.menu || openRef.current.nav || openRef.current.search || openRef.current.lang) return;
    if (pointer) {
      if (openRef.current.theme) setThemeOpen(false);
      if (keyboard && activeEl.closest(".chLeft, .chRight")) {
        transferRef.current = true;
        try {
          brandRef.current?.focus({ preventScroll: true });
        } finally {
          transferRef.current = false;
        }
      }
      return;
    }
    if (keyboard || !openRef.current.theme) return;
    const inPopover = !!header?.querySelector(".chThemePop")?.contains(activeEl);
    setThemeOpen(false);
    if (inPopover) header?.querySelector<HTMLElement>(".chThemeBtn")?.focus({ preventScroll: true });
  }, []);

  const compact = useStickyHeader({
    frozen: menuOpen || activeNavMenu !== null || searchOpen || langOpen || (focusInside && !pointerScroll),
    enabled: motionOn,
    onScrollDownCompact: syncHeaderFocus,
  });
  const wordRef = useRef<HTMLSpanElement | null>(null);
  const mountedRef = useRef(true);
  const [authState, setAuthState] = useState<CustomerHeaderAuthState>(() => {
    const memory = peekAuthMemory();
    if (memory.kind === "authenticated") return { status: "authenticated", identity: memory.identity };
    if (memory.kind === "guest") return { status: "guest" };
    return { status: "loading" };
  });

  const load = useCallback(() => {
    if (peekAuthMemory().kind === "unknown") setAuthState({ status: "loading" });
    authMe()
      .then((identity) => {
        if (mountedRef.current) setAuthState({ status: "authenticated", identity });
      })
      .catch((err) => {
        if (!mountedRef.current || isAuthAbort(err)) return;
        if (err instanceof AuthApiError) {
          if (err.status === 401) {
            setAuthState({ status: "guest" });
            return;
          }
          if (err.status === 403) {
            setAuthState({ status: "forbidden", message: sourceT.error(err) });
            return;
          }
        }
        setAuthState({ status: "error", message: err instanceof Error ? sourceT.error(err) : String(err) });
      });
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional: state sync/reset or one-shot mount read inside an effect; refactor would change behaviour
    load();
    window.addEventListener("fasearch-auth-change", load);
    window.addEventListener("focus", load);
    return () => {
      mountedRef.current = false;
      window.removeEventListener("fasearch-auth-change", load);
      window.removeEventListener("focus", load);
    };
  }, [load]);

  // Warm menu caches quietly after initial paint so hover/tap opens immediately.
  useEffect(() => {
    if (focused) return;
    const timer = window.setTimeout(() => {
      void loadBrandsWithCounts().catch(() => {});
      void loadCollectionsCached().catch(() => {});
    }, 450);
    return () => window.clearTimeout(timer);
  }, [focused]);

  // Escape & outside pointerdown close mobile details or desktop nav dropdown/mega menu.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const openMenu = activeNavMenuRef.current;
      if (openMenu) {
        closeDesktopMenus();
        pointerIntentRef.current = false;
        setPointerScroll(false);
        setFocusInside(true);
        const btn = openMenu === "brands" ? brandsBtnRef.current : collectionsBtnRef.current;
        btn?.focus({ preventScroll: true });
        return;
      }
      const details = detailsRef.current;
      if (!details?.open) return;
      details.open = false;
      pointerIntentRef.current = false;
      setPointerScroll(false);
      setFocusInside(true);
      const summary = details.querySelector("summary");
      if (summary && document.activeElement === summary && !summary.matches(":focus-visible")) summary.blur();
      summary?.focus({ preventScroll: true });
    };
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      const details = detailsRef.current;
      if (details?.open && !details.contains(target)) details.open = false;
      if (activeNavMenuRef.current && !headerRef.current?.contains(target)) {
        closeDesktopMenus();
      }
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [closeDesktopMenus]);

  // R4-B: khi chỉ còn logo icon, mark phải nằm giữa viewport.
  useEffect(() => {
    const measure = () => {
      const brand = brandRef.current;
      const mark = brand?.querySelector(".chMark");
      if (!brand || !mark) return;
      const shift = (brand.getBoundingClientRect().width - mark.getBoundingClientRect().width) / 2;
      brand.style.setProperty("--chWordShift", `${Math.round(shift)}px`);
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [focused]);

  const returnTo = useCustomerAuthReturn();

  if (focused) {
    return (
      <header className="chHeader chAuthHeader">
        <Link className="chBrand" href="/" aria-label={t("FaSearch, trang chủ")}>
          <FaSearchMark />
          <span className="chWord">FaSearch</span>
        </Link>
        <LanguageSwitch variant="menu" />
        <Link className="chAuthBack" href="/">
          <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
            <path d="M17 10H3m6-6-6 6 6 6" />
          </svg>
          <span className="chAuthBackLabel">{t("Trang chủ")}</span></Link>
      </header>
    );
  }

  const navModel = resolveHeaderAccountNav(authState, returnTo);
  const anyMenuOpen = menuOpen || activeNavMenu !== null || searchOpen || langOpen;
  const clustersInert = compact && !anyMenuOpen && !focusInside;

  return (
    <header
      className="chHeader"
      data-compact={compact ? "true" : "false"}
      data-menu-open={anyMenuOpen ? "true" : "false"}
      data-pointer-scroll={pointerScroll && compact ? "true" : "false"}
      ref={headerRef}
      onFocusCapture={(event) => {
        const keyboard = (event.target as HTMLElement).matches(":focus-visible");
        setFocusInside(keyboard);
        if (keyboard && !transferRef.current) {
          pointerIntentRef.current = false;
          setPointerScroll(false);
        }
      }}
      onBlurCapture={(event) => {
        const next = event.relatedTarget as Node | null;
        if (!event.currentTarget.contains(next)) {
          setFocusInside(false);
          if (next && activeNavMenuRef.current) closeDesktopMenus();
        }
      }}
    >
      <div className="chHeaderInner">
        <div className="chLeft" {...(clustersInert ? { inert: true } : {})}>
          <details
            className="chMobile"
            ref={detailsRef}
            onToggle={(event) => {
              const open = event.currentTarget.open;
              setMenuOpen(open);
              if (open) {
                setThemeOpen(false);
                setLangOpen(false);
                setSearchOpen(false);
                closeDesktopMenus();
              }
            }}
          >
            <summary aria-label={t("Mở menu điều hướng")} title="Menu">
              <svg className="chMenuIcon" aria-hidden="true" focusable="false" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                <path d="M3 5.5h14M3 10h14M3 14.5h14" />
              </svg>
            </summary>
            <nav aria-label={t("Điều hướng chính")}>
              <LanguageSwitch variant="segmented" />
              <CustomerThemeMenu />
              <Link
                href="/tim-kiem-ai"
                aria-current={currentFor("ai", active)}
                className="chAi"
                onClick={closeMenu}
              >
                <span className="chAiIcon" aria-hidden="true"><AiViewfinder /></span>
                {t("Tìm bằng AI")}
              </Link>
              <Link
                href="/san-pham"
                aria-current={currentFor("products", active)}
                onClick={closeMenu}
              >
                {t("nav.products")}
              </Link>
              <MobileCollectionsAccordion menuOpen={menuOpen} active={active} onNavigate={closeMenu} />
              <MobileBrandsAccordion menuOpen={menuOpen} active={active} onNavigate={closeMenu} />
              <Link
                href="/uu-dai"
                className="chOffers"
                data-live={liveSale}
                aria-current={currentFor("offers", active)}
                title={saleStatus}
                onClick={closeMenu}
              >
                <span className="chOffersLabel">
                  {t("Ưu đãi")}
                  {liveSale && <span className="chOffersDot" aria-hidden="true" />}
                </span>
              </Link>
              <Link
                href="/tap-chi"
                aria-current={currentFor("journal", active)}
                onClick={closeMenu}
              >
                {t("Tạp chí")}
              </Link>
              <Link
                href={navModel.href}
                aria-current={currentFor("account", active)}
                aria-label={t.text(navModel.ariaLabel)}
                onClick={() => {
                  closeMenu();
                  if (navModel.status === "error") load();
                }}
              >
                <span className="chAccountLabel">{navModel.status === "authenticated" ? navModel.label : t.text(navModel.label)}</span>
                {navModel.isDemo ? <span className="chDemoBadge" title={t("Tài khoản demo chỉ xem")}>Demo</span> : null}
              </Link>
              <Link href="/about" aria-current={active === "/about" ? "page" : undefined} onClick={closeMenu}>
                {t("Giới thiệu")}
              </Link>
              {navModel.showAdminEntry ? (
                <Link href="/quan-tri" className="chAdminEntry" onClick={closeMenu}>{t("Quản trị")}</Link>
              ) : null}
            </nav>
          </details>

          <HeaderSearch open={searchOpen} onOpenChange={handleSearchOpenChange} />

          <nav className="chNav chNavLeft" aria-label={t("Khám phá")}>
            <Link
              href="/tim-kiem-ai"
              aria-current={currentFor("ai", active)}
              className="chAi"
              title={t.text("Tìm bằng AI")}
              onClick={closeDesktopMenus}
            >
              <span className="chAiIcon" aria-hidden="true"><AiViewfinder /></span>
              <span className="chAiLabel">{t("Tìm bằng AI")}</span>
            </Link>
            <Link
              href="/san-pham"
              aria-current={currentFor("products", active)}
              onClick={closeDesktopMenus}
            >
              {t("nav.products")}
            </Link>

            <div
              className="chNavItem"
              onPointerEnter={(e) => scheduleOpenHover("collections", e)}
              onPointerLeave={scheduleCloseHover}
            >
              <div className="chNavSplit">
                <Link
                  href="/bo-suu-tap"
                  aria-current={currentFor("collections", active)}
                  onClick={closeDesktopMenus}
                >
                  {t("Bộ sưu tập")}
                </Link>
                <button
                  ref={collectionsBtnRef}
                  type="button"
                  className="chNavCaret"
                  aria-expanded={activeNavMenu === "collections"}
                  aria-controls="ch-collections-panel"
                  aria-label={t("Mở danh sách bộ sưu tập")}
                  onClick={() => toggleDesktopMenu("collections")}
                  onKeyDown={(e) => onTriggerKeyDown("collections", e)}
                >
                  <NavChevron />
                </button>
              </div>
              <CollectionsDropdownPanel
                open={activeNavMenu === "collections"}
                instant={navInstant}
                onSelect={closeDesktopMenus}
                onPointerEnter={cancelCloseHover}
                onPointerLeave={scheduleCloseHover}
              />
            </div>

            <div
              className="chNavItem chNavItemMega"
              onPointerEnter={(e) => scheduleOpenHover("brands", e)}
              onPointerLeave={scheduleCloseHover}
            >
              <button
                ref={brandsBtnRef}
                type="button"
                className="chNavBtn"
                data-current={currentFor("brands", active)}
                aria-expanded={activeNavMenu === "brands"}
                aria-controls="ch-brands-panel"
                onClick={() => toggleDesktopMenu("brands")}
                onKeyDown={(e) => onTriggerKeyDown("brands", e)}
              >
                <span>{t("Thương hiệu")}</span>
                <NavChevron />
              </button>
              <BrandsMegaPanel
                open={activeNavMenu === "brands"}
                instant={navInstant}
                onSelect={closeDesktopMenus}
                onPointerEnter={cancelCloseHover}
                onPointerLeave={scheduleCloseHover}
              />
            </div>
          </nav>
        </div>

        <Link
          className="chBrand"
          href="/"
          aria-label={t("FaSearch, về trang chủ")}
          title="FaSearch"
          ref={brandRef}
          onClick={closeDesktopMenus}
        >
          <FaSearchMark />
          <span className="chWord" ref={wordRef}>FaSearch</span>
        </Link>

        <div className="chRight" {...(clustersInert ? { inert: true } : {})}>
          <nav className="chNav chNavRight" aria-label={t("Tài khoản")}>
            <Link
              href="/uu-dai"
              className="chOffers"
              data-live={liveSale}
              aria-current={currentFor("offers", active)}
              title={saleStatus}
              onClick={closeDesktopMenus}
            >
              <span className="chOffersLabel">
                {t("Ưu đãi")}
                {liveSale && <span className="chOffersDot" aria-hidden="true" />}
              </span>
            </Link>
            <Link
              href="/tap-chi"
              aria-current={currentFor("journal", active)}
              onClick={closeDesktopMenus}
            >
              {t("Tạp chí")}
            </Link>
            <Link
              href={navModel.href}
              aria-current={currentFor("account", active)}
              aria-label={t.text(navModel.ariaLabel)}
              title={navModel.status === "authenticated" ? navModel.title : t.text(navModel.title)}
              onClick={() => {
                closeDesktopMenus();
                if (navModel.status === "error") load();
              }}
            >
              <span className="chAccountLabel">{navModel.status === "authenticated" ? navModel.label : t.text(navModel.label)}</span>
              {navModel.isDemo ? <span className="chDemoBadge" title={t("Tài khoản demo chỉ xem")}>Demo</span> : null}
            </Link>
            {navModel.showAdminEntry ? (
              <Link href="/quan-tri" className="chAdminEntry" onClick={closeDesktopMenus}>{t("Quản trị")}</Link>
            ) : null}
          </nav>
          <span className="chRightSep" aria-hidden="true" />
          <LanguageSwitch variant="menu" open={langOpen} onOpenChange={handleLangOpenChange} />
          <div className="chThemeCompact">
            <CustomerThemeMenu />
          </div>
          <Link className="chCart" href="/gio-hang" aria-label={t("Giỏ hàng, {0} sản phẩm", [count])} onClick={closeDesktopMenus}>
            <CartContent count={count} ready={cartReady} />
          </Link>
        </div>
      </div>
      {activeNavMenu === "brands" ? (
        <div className="chMenuBackdrop" aria-hidden="true" onClick={closeDesktopMenus} />
      ) : null}
    </header>
  );
}
