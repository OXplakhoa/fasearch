"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { authLogout, authMe, AuthApiError, type AuthIdentity } from "@/lib/customer-auth-client";
import { roleLabel } from "@/lib/admin-people-client";
import { DEMO_READ_ONLY_TOOLTIP, notifyDemoReadOnly } from "@/lib/demo-guard";
import { canManage, hasPermission, isSystemAdmin, isSystemOnlyPath, missingRoutePermission, routePermission, systemAdminMayOpen, type PermissionCode } from "@/lib/admin-roles";
import { useT } from "@/i18n/provider";
import { Icon } from "./icons";
import { ToastProvider } from "./toast";
import { NotificationBell } from "./notification-bell";
import "./admin-b.css";
import "./o1.css";

type State = { kind: "loading" } | { kind: "guest" } | { kind: "denied" } | { kind: "error" } | { kind: "ready"; identity: AuthIdentity };

const THEME_KEY = "fasearch-admin-theme";

/**
 * `perm`: quyền xem của mục; thiếu quyền thì mục bị ẩn (Chủ cửa hàng luôn thấy).
 * `system`: chỉ Quản trị hệ thống thấy; `sysShared`: Quản trị hệ thống thấy thêm các mục có quyền nghiệp vụ. Mục khác là nghiệp vụ và bị ẩn với Quản trị hệ thống.
 */
type NavItem = { href: string; label: string; icon: string; system?: boolean; sysShared?: boolean; pending?: boolean; perm?: PermissionCode; fallbackFor?: PermissionCode };
const NAV: { label: string | null; items: NavItem[] }[] = [
  { label: null, items: [{ href: "/quan-tri", label: "Tổng quan", icon: "layout-dashboard" }] },
  {
    label: "Bán hàng",
    items: [
      { href: "/quan-tri/pos", label: "Bán tại quầy", icon: "shopping-bag" },
      { href: "/quan-tri/don-hang", label: "Đơn hàng", icon: "shopping-bag", pending: true, perm: "ORDER_VIEW" },
      { href: "/quan-tri/yeu-cau-tim-hang", label: "Tìm hàng & Báo giá", icon: "clipboard-list", perm: "SOURCING_HANDLE" },
      { href: "/quan-tri/doi-tra", label: "Trả hàng & hoàn tiền", icon: "arrow-down-to-line", perm: "RETURN_VIEW" },
      { href: "/quan-tri/khach-hang", label: "Khách hàng", icon: "users", perm: "CUSTOMER_VIEW" },
      { href: "/quan-tri/khuyen-mai", label: "Khuyến mãi", icon: "ticket-percent", perm: "PROMOTION_VIEW" },
      { href: "/quan-tri/chien-dich-sale", label: "Chiến dịch sale", icon: "zap", perm: "PRODUCT_EDIT" },
      { href: "/quan-tri/chinh-sach-diem", label: "Chính sách điểm", icon: "star", perm: "LOYALTY_POLICY_VIEW" },
    ],
  },
  {
    label: "Hàng hóa",
    items: [
      { href: "/quan-tri/san-pham", label: "Sản phẩm", icon: "shirt", perm: "PRODUCT_VIEW" },
      { href: "/quan-tri/danh-muc", label: "Danh mục", icon: "tags" },
      { href: "/quan-tri/bang-size", label: "Bảng size", icon: "tags", perm: "PRODUCT_VIEW" },
      { href: "/quan-tri/danh-gia", label: "Đánh giá", icon: "star", perm: "REVIEW_MODERATE" },
      { href: "/quan-tri/san-pham/nhap-csv", label: "Nhập CSV sản phẩm", icon: "arrow-down-to-line", fallbackFor: "PRODUCT_VIEW" },
      { href: "/quan-tri/in-tem", label: "In tem Barcode", icon: "tags" },
    ],
  },
  {
    label: "Kho",
    items: [
      { href: "/quan-tri/ton-kho", label: "Tồn kho", icon: "boxes", perm: "INVENTORY_VIEW" },
      { href: "/quan-tri/phieu-nhap", label: "Phiếu nhập", icon: "arrow-down-to-line", perm: "INVENTORY_VIEW" },
      { href: "/quan-tri/phieu-xuat", label: "Phiếu xuất", icon: "arrow-up-from-line", perm: "INVENTORY_VIEW" },
      { href: "/quan-tri/kiem-ke", label: "Kiểm kê", icon: "clipboard-check", perm: "INVENTORY_VIEW" },
    ],
  },
  { label: "Phân tích", items: [{ href: "/quan-tri/bao-cao", label: "Báo cáo", icon: "chart-no-axes-combined", perm: "REPORT_VIEW" }] },
  {
    label: "Hệ thống",
    items: [
      { href: "/quan-tri/nhan-vien", label: "Nhân sự", icon: "user-cog", perm: "EMPLOYEE_VIEW" },
      { href: "/quan-tri/vai-tro", label: "Vai trò", icon: "shield-check", perm: "ROLE_MANAGE" },
      { href: "/quan-tri/tai-khoan-noi-bo", label: "Tài khoản nội bộ", icon: "key-round", system: true },
      { href: "/quan-tri/nhat-ky", label: "Nhật ký hoạt động", icon: "clipboard-check", perm: "AUDIT_VIEW", sysShared: true },
      { href: "/quan-tri/thung-rac", label: "Thùng rác", icon: "trash-2", perm: "TRASH_VIEW", sysShared: true },
      { href: "/quan-tri/he-thong", label: "Tình trạng & sao lưu", icon: "server", system: true },
    ],
  },
];

/** Longest-prefix match so the highlighted item always follows the URL. */
function activeHref(pathname: string, items: NavItem[]): string | null {
  let best: string | null = null;
  for (const item of items) {
    const hit = item.href === "/quan-tri" ? pathname === "/quan-tri" : pathname === item.href || pathname.startsWith(`${item.href}/`);
    if (hit && (!best || item.href.length > best.length)) best = item.href;
  }
  return best;
}

/** Pages set the appbar title through AdminShellB. */
export const AdminTitleContext = createContext<((title: string) => void) | null>(null);
/** Identity of the signed-in operator; null until the gate is open. Read it with useAdminIdentity(). */
export const AdminIdentityContext = createContext<AuthIdentity | null>(null);
export function useAdminIdentity(): AuthIdentity | null { return useContext(AdminIdentityContext); }
export function useIsDemo(): boolean { return Boolean(useContext(AdminIdentityContext)?.isDemo); }
export const ORDERS_CHANGED_EVENT = "admin:orders-changed";
/** Call after an order status changes so the sidebar pill refreshes. */
export function notifyOrdersChanged() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(ORDERS_CHANGED_EVENT));
}

const subscribeNever = () => () => {};

/** The boot script sets the attribute on a hard load; client navigation from the storefront reads the saved choice here. */
function initialDark(): boolean {
  if (typeof document === "undefined") return false;
  const attr = document.documentElement.dataset.adminTheme;
  if (attr === "dark" || attr === "light") return attr === "dark";
  try { return localStorage.getItem(THEME_KEY) === "dark"; } catch { return false; }
}

export function AdminFrame({ children }: { children: React.ReactNode }) {
  const t = useT();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [dark, setDark] = useState(initialDark);
  // SSR cannot know the saved theme and React keeps server attributes while hydrating,
  // so the toggle's icon and label switch to the real theme only after hydration.
  const hydrated = useSyncExternalStore(subscribeNever, () => true, () => false);
  const showDark = hydrated && dark;
  const [title, setTitle] = useState("");
  const [navOpen, setNavOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const [pending, setPending] = useState<number | null>(null);
  const router = useRouter();
  const pathname = usePathname();
  const rootRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const navToggleRef = useRef<HTMLButtonElement>(null);

  // The SSR root cannot know the saved theme, so the class is applied here on every render.
  useLayoutEffect(() => { rootRef.current?.classList.toggle("dark", dark); });
  // Before first paint, so html and frame agree on the theme even when the boot script did not run.
  useLayoutEffect(() => {
    if (!document.documentElement.dataset.adminTheme) document.documentElement.dataset.adminTheme = dark ? "dark" : "light";
  }, [dark]);

  // One gate check. `silent` re-checks (route change, tab focus) never show a loading state and
  // keep the current page on a transient failure; only 401 and 403 move the gate.
  const check = useCallback((signal: AbortSignal, silent: boolean) => {
    authMe(signal)
      .then((identity) => {
        if (signal.aborted) return;
        if (!canManage(identity.role)) { setState({ kind: "denied" }); return; }
        // Quyền có thể đổi giữa hai lần kiểm tra (Quản trị viên bật/tắt): so cả danh sách quyền.
        setState((prev) => prev.kind === "ready" && prev.identity.id === identity.id && prev.identity.role === identity.role
          && Boolean(prev.identity.isDemo) === Boolean(identity.isDemo)
          && (prev.identity.permissions ?? []).join(",") === (identity.permissions ?? []).join(",") ? prev : { kind: "ready", identity });
      })
      .catch((failure) => {
        if (signal.aborted) return;
        if (failure instanceof AuthApiError && failure.status === 401) setState({ kind: "guest" });
        else if (failure instanceof AuthApiError && failure.status === 403) setState({ kind: "denied" });
        else if (!silent) setState({ kind: "error" });
      });
  }, []);
  const silentRef = useRef<AbortController | null>(null);
  const recheck = useCallback(() => {
    silentRef.current?.abort();
    const controller = new AbortController();
    silentRef.current = controller;
    check(controller.signal, true);
  }, [check]);

  useEffect(() => {
    const controller = new AbortController();
    check(controller.signal, false);
    return () => controller.abort();
  }, [check]);

  // A session can end in another tab: re-check on every admin navigation and when the tab is shown again.
  const checkedPath = useRef(pathname);
  useEffect(() => {
    if (checkedPath.current === pathname) return;
    checkedPath.current = pathname;
    recheck();
  }, [pathname, recheck]);
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === "visible") recheck(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { document.removeEventListener("visibilitychange", onVisible); silentRef.current?.abort(); };
  }, [recheck]);

  const ready = state.kind === "ready";
  const permissions = state.kind === "ready" ? state.identity.permissions : undefined;
  const canOrders = state.kind === "ready" && hasPermission(state.identity.role, permissions, "ORDER_VIEW");
  const loadPending = useCallback((signal?: AbortSignal) => {
    fetch("/api/admin/orders?status=PENDING&size=1", { cache: "no-store", signal })
      .then((r) => r.json())
      .then((j) => { if (j?.success && typeof j.result?.totalElements === "number") setPending(j.result.totalElements); })
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (!ready || !canOrders) return;
    const controller = new AbortController();
    loadPending(controller.signal);
    const onChange = () => loadPending();
    window.addEventListener(ORDERS_CHANGED_EVENT, onChange);
    return () => { controller.abort(); window.removeEventListener(ORDERS_CHANGED_EVENT, onChange); };
  }, [ready, canOrders, pathname, loadPending]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape" && navOpen) { setNavOpen(false); navToggleRef.current?.focus(); } };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [navOpen]);

  useEffect(() => {
    if (navOpen && window.matchMedia("(max-width: 900px)").matches) {
      navRef.current?.querySelector<HTMLAnchorElement>("a[href]")?.focus();
    }
  }, [navOpen]);

  function toggleTheme() {
    const next = !dark;
    document.documentElement.dataset.adminTheme = next ? "dark" : "light";
    try { localStorage.setItem(THEME_KEY, next ? "dark" : "light"); } catch {}
    setDark(next);
  }

  // Kết thúc phiên trình duyệt (xóa cookie đăng nhập tại BFF + cache phía client);
  // không thu hồi token phía máy chủ.
  async function logout() {
    if (loggingOut) return;
    setLoggingOut(true);
    setLogoutError("");
    try {
      await authLogout();
      router.replace("/dang-nhap?next=%2Fquan-tri");
      router.refresh();
    } catch (failure) {
      setLogoutError(failure instanceof Error && failure.message ? failure.message : "Không thể đăng xuất. Thử lại.");
      setLoggingOut(false);
    }
  }

  const titleSetter = useMemo(() => (value: string) => setTitle(value), []);
  const rootClass = `admB font-inter${navOpen ? " nav-open" : ""}`;
  const role = state.kind === "ready" ? state.identity.role : null;
  const isDemo = state.kind === "ready" && Boolean(state.identity.isDemo);
  const systemAdmin = isSystemAdmin(role);
  const visibleNav = NAV.map((group) => ({
    ...group,
    items: group.items.filter((item) => systemAdmin
      ? Boolean(item.system || item.sysShared)
      : !item.system
        && (!isDemo || item.perm !== "AUDIT_VIEW")
        && (!item.perm || hasPermission(role, permissions, item.perm)
          || (item.href === "/quan-tri/yeu-cau-tim-hang" && hasPermission(role, permissions, "QUOTE_APPROVE")))
        && (!item.fallbackFor || !hasPermission(role, permissions, item.fallbackFor))
        && !missingRoutePermission(item.href, role, permissions)),
  }));
  const current = activeHref(pathname, visibleNav.flatMap((group) => group.items));
  const systemOnlyPage = isSystemOnlyPath(pathname);
  const businessPageForSystemAdmin = systemAdmin && !systemAdminMayOpen(pathname);
  const demoRestricted = isDemo && (routePermission(pathname) === "AUDIT_VIEW"
    || /^\/quan-tri\/phieu-nhap\/moi(\/|$)/.test(pathname));
  const missingPermission = role && !systemAdmin ? missingRoutePermission(pathname, role, permissions) : null;

  // Quản trị hệ thống không có trang nghiệp vụ: mở /quan-tri thì chuyển tới trang hệ thống.
  useEffect(() => {
    if (state.kind === "ready" && isSystemAdmin(state.identity.role) && pathname === "/quan-tri") router.replace("/quan-tri/he-thong");
  }, [state, pathname, router]);

  useEffect(() => {
    const root = rootRef.current;
    if (!isDemo || !root) return;
    const isExemptContainer = (el: Element): boolean => Boolean(
      el.closest('form[role="search"], .orders-filters, .pl-filters, .cat-filters, .l3-filters, .rp-filters, .pager, [role="tablist"], .appbar, .sidebar, .toast-stack, [data-demo-allow="true"]'),
    );
    const lockWriteControls = () => {
      const candidates = root.querySelectorAll<HTMLButtonElement>(
        '#main button[type="submit"], #main button.danger, #main button.sa-del, #main button[data-demo-write="true"], dialog button[type="submit"], dialog button.danger, dialog button.sa-del, dialog button[data-demo-write="true"]',
      );
      candidates.forEach((btn) => {
        if (isExemptContainer(btn)) return;
        if (!btn.disabled) btn.disabled = true;
        if (btn.getAttribute("title") !== DEMO_READ_ONLY_TOOLTIP) btn.setAttribute("title", DEMO_READ_ONLY_TOOLTIP);
        if (btn.getAttribute("data-demo-tooltip") !== DEMO_READ_ONLY_TOOLTIP) btn.setAttribute("data-demo-tooltip", DEMO_READ_ONLY_TOOLTIP);
        if (btn.getAttribute("data-demo-locked") !== "true") btn.setAttribute("data-demo-locked", "true");
      });
    };
    lockWriteControls();
    const observer = new MutationObserver(() => lockWriteControls());
    observer.observe(root, { childList: true, subtree: true });
    const onSubmit = (event: Event) => {
      const form = event.target;
      if (!(form instanceof HTMLFormElement) || isExemptContainer(form)) return;
      event.preventDefault();
      event.stopPropagation();
      notifyDemoReadOnly();
    };
    root.addEventListener("submit", onSubmit, true);
    return () => {
      observer.disconnect();
      root.removeEventListener("submit", onSubmit, true);
    };
  }, [isDemo, pathname, state.kind]);

  if (pathname === "/quan-tri/he-thong" && (state.kind === "guest" || state.kind === "error")) {
    return (
      <div ref={rootRef} suppressHydrationWarning className={rootClass}>
        <ToastProvider><main className="admB-gate">{children}</main></ToastProvider>
      </div>
    );
  }
  if (state.kind === "guest") {
    return <div ref={rootRef} suppressHydrationWarning className={rootClass}><div className="admB-gate"><h1>Không gian quản trị</h1><p>Cần đăng nhập bằng tài khoản nội bộ.</p><Link className="primary" href="/dang-nhap?next=%2Fquan-tri">Đăng nhập quản trị</Link></div></div>;
  }
  if (state.kind === "error") {
    return <div ref={rootRef} suppressHydrationWarning className={rootClass}><div className="admB-gate" role="alert"><h1>Chưa kiểm tra được phiên đăng nhập</h1><p>Dịch vụ tạm thời không sẵn sàng. Thử lại để kiểm tra quyền quản trị.</p><button className="primary" type="button" onClick={() => window.location.reload()}>Thử lại</button></div></div>;
  }
  if (state.kind === "denied") {
    return <div ref={rootRef} suppressHydrationWarning className={rootClass}><div className="admB-gate"><p className="section-label">FaSearch · Không gian nội bộ</p><h1>Không có quyền truy cập</h1><p>Tài khoản hiện tại không phải tài khoản nội bộ. Dữ liệu quản trị không được tải.</p><Link className="text-link" href="/">Về trang chủ</Link></div></div>;
  }

  return (
    <div ref={rootRef} suppressHydrationWarning className={rootClass} data-demo={isDemo ? "true" : undefined}>
      <ToastProvider>
        <a className="skip" href="#main">Bỏ qua tới nội dung</a>
        <div className="shell">
          <aside className="sidebar" id="nav" ref={navRef}>
            <div className="brand"><span className="brand-mark">F</span><span>FaSearch<small>Không gian quản trị</small></span></div>
            <nav aria-label="Điều hướng chính" onClick={(event) => { if ((event.target as HTMLElement).closest("a")) setNavOpen(false); }}>
              {visibleNav.map(({ label, items }) => {
                if (!items.length) return null;
                return (
                  <div className="nav-section" key={label ?? "root"}>
                    {label ? <div className="nav-group">{label}</div> : null}
                    {items.map((item) => (
                      <Link key={item.href} className={`nav-item${current === item.href ? " active" : ""}`} href={item.href} aria-current={current === item.href ? "page" : undefined}>
                        <Icon name={item.icon} /><span>{t.text(item.label)}</span>
                        {item.pending && pending && canOrders ? <span className="nav-pill" aria-label={`${pending} đơn mới`}>{pending > 99 ? "99+" : pending}</span> : null}
                      </Link>
                    ))}
                  </div>
                );
              })}
            </nav>
          </aside>
          <div className="workspace">
            <header className="appbar">
              <div className="location">
                <button className="icon-btn nav-toggle" type="button" ref={navToggleRef} aria-controls="nav" aria-label="Mở điều hướng" aria-expanded={navOpen} onClick={() => setNavOpen((open) => !open)}><Icon name="menu" /></button>
                <strong>{title}</strong>
              </div>
              <div className="utilities">
                {state.kind === "ready" ? <NotificationBell key={`${state.identity.id}:${(state.identity.permissions ?? []).join(",")}`} identity={state.identity} /> : null}
                <button className="icon-btn" type="button" onClick={toggleTheme} aria-label={showDark ? "Chuyển giao diện sáng" : "Chuyển giao diện tối"}><Icon name={showDark ? "sun" : "moon"} /></button>
                {role ? <span className="user"><span className="avatar">{role === "OWNER" ? "CH" : role === "SYSTEM_ADMIN" ? "HT" : "NV"}</span>{t.text(roleLabel(role))}{isDemo ? <span className="demo-badge" title={DEMO_READ_ONLY_TOOLTIP}>Demo</span> : null}</span> : null}
                <button className="logout-btn" type="button" onClick={logout} disabled={loggingOut || !role} aria-busy={loggingOut} aria-label={loggingOut ? "Đang đăng xuất" : "Đăng xuất khỏi phiên trình duyệt này"} title="Đăng xuất khỏi phiên trình duyệt này"><Icon name="log-out" /><span>{loggingOut ? "Đang đăng xuất…" : "Đăng xuất"}</span></button>
              </div>
            </header>
            {logoutError ? <p className="logout-error" role="alert">{logoutError}</p> : null}
            <main id="main" tabIndex={-1}>
              {state.kind === "loading" ? (
                <div className="admB-loading" role="status">Đang kiểm tra quyền quản trị…</div>
              ) : (systemOnlyPage && !systemAdmin) || businessPageForSystemAdmin || (systemAdmin && pathname === "/quan-tri") ? (
                <div className="order-empty" role="status"><h1>{systemOnlyPage ? t("Chỉ Quản trị hệ thống được truy cập mục này") : t("Quản trị hệ thống không có quyền xem dữ liệu cửa hàng")}</h1><Link className="text-link" href={systemAdmin ? "/quan-tri/he-thong" : "/quan-tri"}>{systemAdmin ? t("Tình trạng & sao lưu") : t("Về Tổng quan")}</Link></div>
              ) : demoRestricted ? (
                <div className="order-empty" role="status"><h1>{t("Tài khoản demo chỉ xem")}</h1><Link className="text-link" href="/quan-tri">{t("← Tổng quan")}</Link></div>
              ) : missingPermission ? (
                <div className="order-empty o1-denied" role="status" data-missing-permission={missingPermission}><h1>{t("Không có quyền")}</h1><p>{t("Tài khoản của bạn chưa được cấp quyền dùng mục này.")}</p><Link className="text-link" href="/quan-tri">Về Tổng quan</Link></div>
              ) : (
                <AdminIdentityContext.Provider value={state.kind === "ready" ? state.identity : null}><AdminTitleContext.Provider value={titleSetter}>{children}</AdminTitleContext.Provider></AdminIdentityContext.Provider>
              )}
            </main>
          </div>
        </div>
      </ToastProvider>
    </div>
  );
}
