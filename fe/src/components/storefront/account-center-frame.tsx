"use client";
import { currentCustomerLoginHref } from "@/lib/customer-auth-return";
import { CustomerAuthLink } from "@/components/customer-auth/customer-auth-link";
import { useT } from "@/i18n/provider";
import type { Translator } from "@/i18n/translate";

// Persistent frame for account routes (mounted once by AccountFrameGate in the root layout).
// Sidebar, header and identity survive client navigation between child routes —
// no full reload/flash, no identity re-fetch (shared cache). Pages under
// /tai-khoan render only their body; title/crumb/active come from the pathname
// map below, which mirrors each page's metadata title.

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/icon";
import "@/components/customer-auth/auth.css";
import { StorefrontShell } from "./storefront-shell";
import { authLogout, type AuthIdentity } from "@/lib/customer-auth-client";
import {
  AUTH_TICK_KEY,
  accountIdentityIsStale,
  beginAccountExit,
  cancelAccountExit,
  invalidateAccountIdentity,
  isAccountExiting,
  loadAccountIdentity,
  type AccountIdentityResult,
} from "@/lib/account-identity-cache";
import { ACCOUNT_NAV, accountAllowsGuest, isAccountNavActive } from "@/lib/account-routes";
import { peekAuthIdentity } from "@/lib/customer-auth-client";

const TITLES: Record<string, string> = {
  "/tai-khoan": "Tài khoản của tôi",
  "/tai-khoan/thong-tin": "Thông tin cá nhân",
  "/tai-khoan/diem-thuong": "Điểm thưởng & hạng",
  "/tai-khoan/bao-mat": "Bảo mật tài khoản",
  "/tai-khoan/dia-chi": "Địa chỉ nhận hàng",
  "/tai-khoan/yeu-cau-tim-hang": "Yêu cầu tìm hàng",
  "/don-hang": "Đơn hàng của bạn",
  "/yeu-thich": "Sản phẩm yêu thích",
  "/lich-su-ai": "Lịch sử tìm kiếm AI",
  "/voucher": "Voucher của tôi",
};

// Order detail sits one level under the order list in the breadcrumb.
function parentFor(pathname: string): { href: string; label: string } | null {
  if (pathname.startsWith("/don-hang/")) return { href: "/don-hang", label: "Đơn hàng" };
  if (pathname.startsWith("/tai-khoan/yeu-cau-tim-hang/")) {
    return { href: "/tai-khoan/yeu-cau-tim-hang", label: "Yêu cầu tìm hàng" };
  }
  return null;
}

function titleFor(pathname: string, t: Translator): string {
  if (TITLES[pathname]) return TITLES[pathname];
  const prefix = Object.keys(TITLES)
    .filter((key) => key !== "/tai-khoan" && pathname.startsWith(`${key}/`))
    .sort((a, b) => b.length - a.length)[0];
  if (pathname.startsWith("/don-hang/")) return "Chi tiết đơn hàng";
  if (pathname.startsWith("/tai-khoan/yeu-cau-tim-hang/")) return "Chi tiết yêu cầu tìm hàng";
  return prefix ? TITLES[prefix] : t("Tài khoản của tôi");
}

export function AccountCenterFrame({ children }: { children: React.ReactNode }) {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  // Seed from the shared auth memory so a remount (or first paint after another
  // page already resolved /me) shows the identity without a loading flash.
  const [profile, setProfile] = useState<AuthIdentity | null>(() => peekAuthIdentity());
  const [state, setState] = useState<"loading" | "ready" | "signedout" | "error">(() => (peekAuthIdentity() ? "ready" : "loading"));
  const [busy, setBusy] = useState(false);

  const allowGuest = accountAllowsGuest(pathname);

  // Identity is reused across child routes while fresh (60 s TTL) and re-validated
  // on focus / tab visible / auth change (this or another tab). Only a real 401
  // means signed-out; transient errors keep the current identity (no redirect).
  useEffect(() => {
    let live = true;
    cancelAccountExit();
    const apply = (result: AccountIdentityResult) => {
      if (!live || isAccountExiting()) return;
      if (result.state === "ready") {
        setProfile((prev) => (prev && prev.id === result.profile.id && prev.username === result.profile.username ? prev : result.profile));
        setState("ready");
      } else if (result.state === "signedout") {
        setProfile(null);
        setState("signedout");
      } else {
        // Transient failure: keep whatever we already show; only a first load turns into a retry state.
        setState((prev) => (prev === "loading" ? "error" : prev));
      }
    };
    const run = (force: boolean) => { void loadAccountIdentity({ force }).then(apply); };
    run(false);
    const onAuthChange = () => run(true);
    const onFocus = () => { if (accountIdentityIsStale()) run(true); };
    const onVisible = () => { if (document.visibilityState === "visible") onFocus(); };
    const onStorage = (event: StorageEvent) => {
      if (event.key === AUTH_TICK_KEY) { invalidateAccountIdentity(); run(true); }
    };
    window.addEventListener("fasearch-auth-change", onAuthChange);
    window.addEventListener("focus", onFocus);
    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      live = false;
      window.removeEventListener("fasearch-auth-change", onAuthChange);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  // Private pages bounce to login only on a confirmed signed-out state; guest-readable
  // pages (favourites, vouchers) keep the frame alive. "error" never redirects.
  useEffect(() => {
    if (state === "signedout" && !allowGuest && !isAccountExiting()) router.replace(currentCustomerLoginHref());
  }, [state, allowGuest, router]);

  const active = pathname || "/tai-khoan";
  const title = titleFor(active, t);
  const parent = parentFor(active);
  const displayName = profile?.username || t("Tài khoản");

  return (
    <StorefrontShell active="/tai-khoan" themed palette="customer" header="customer" footer="none">
      <div className="acctPage">
        <div className="acct-content">
          <nav className="sfCrumbs" aria-label={t("Đường dẫn")}>
            <Link href="/">{t("Trang chủ")}</Link>
            <span aria-hidden="true">›</span>
            {title === "Tài khoản của tôi" ? (
              <span aria-current="page">{t.text(title)}</span>
            ) : (
              <>
                <Link href="/tai-khoan">{t("Tài khoản của tôi")}</Link>
                <span aria-hidden="true">›</span>
                {parent ? (
                  <>
                    <Link href={parent.href}>{t.text(parent.label)}</Link>
                    <span aria-hidden="true">›</span>
                  </>
                ) : null}
                <span aria-current="page">{t.text(title)}</span>
              </>
            )}
          </nav>
          <div className="acct-head">
            <h1>{t.text(title)}</h1>
          </div>
          <div className="acct-layout">
            <aside className="acct-nav-wrap" aria-label={t("Tài khoản của tôi")}>
              {state === "ready" && profile ? (
                <div className="acct-identity">
                  <strong>{displayName}</strong>
                </div>
              ) : (
                state === "error" ? (
                  <p className="acct-note" role="status">
                    {t("Chưa tải được thông tin tài khoản.")}{" "}
                    <button type="button" className="acct-retry" onClick={() => { setState("loading"); void loadAccountIdentity({ force: true }).then((r) => { if (r.state === "ready") { setProfile(r.profile); setState("ready"); } else setState(r.state); }); }}>
                      {t("Thử lại")}
                    </button>
                  </p>
                ) : (
                  <p className="acct-note">{state === "loading" ? t("Đang tải…") : t("Chưa đăng nhập")}</p>
                )
              )}
              <nav className="acct-nav" aria-label={t("Quản lý tài khoản")}>
                {ACCOUNT_NAV.map((item) => (
                  <Link key={item.href} href={item.href} aria-current={isAccountNavActive(active, item.href) ? "page" : undefined}>
                    <Icon name={item.icon} size={18} />
                    <span style={{ flex: 1 }}>{t.text(item.label)}</span>
                  </Link>
                ))}
              </nav>
              {state === "ready" ? (
                <button
                  className="acct-logout"
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    beginAccountExit();
                    try {
                      await authLogout();
                      invalidateAccountIdentity();
                      window.dispatchEvent(new CustomEvent("fasearch-auth-change"));
                      router.replace("/dang-nhap");
                      router.refresh();
                    } catch {
                      cancelAccountExit();
                      setBusy(false);
                    }
                  }}
                >
                  <Icon name="logout" size={18} />
                  {busy ? t("Đang đăng xuất…") : t("Đăng xuất tài khoản")}
                </button>
              ) : state === "signedout" ? (
                <CustomerAuthLink className="acct-logout">
                  {t("Đăng nhập để dùng ưu đãi của bạn")}</CustomerAuthLink>
              ) : null}
            </aside>
            <div className="acct-main">{children}</div>
          </div>
        </div>
      </div>
    </StorefrontShell>
  );
}
