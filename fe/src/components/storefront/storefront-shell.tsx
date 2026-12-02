"use client";
import { LanguageSwitch } from "@/i18n/language-switch";
import { useT } from "@/i18n/provider";

import Link from "next/link";
import { Icon } from "@/components/ui/icon";
import { CartCount, HeaderAccount } from "./storefront-client";
import { CustomerHeader } from "./customer-header";
import { SiteFooter } from "./site-footer";
import { ThemeControl } from "@/components/studio/theme-control";
import { CustomerCartProvider } from "@/components/customer-commerce/customer-cart-provider";
import { DemoToast } from "./demo-toast";
import "./customer-palette.css";
import "./storefront.css";

const NAV = [
  { href: "/hang-moi", label: "Hàng mới" },
  { href: "/san-pham", label: "Sản phẩm" },
  { href: "/bo-suu-tap", label: "Bộ sưu tập" },
  { href: "/tap-chi", label: "Tạp chí" },
  { href: "/tim-kiem-ai", label: "Tìm bằng AI", ai: true },
  { href: "/sale", label: "Sale" },
];

export function StorefrontShell({
  active,
  previewNote,
  themed = false,
  palette,
  header,
  footer = "storefront",
  children,
}: {
  active?: string;
  previewNote?: string;
  /** Bề mặt pilot search-studio: áp theme + control giao diện (P1). */
  themed?: boolean;
  /** Bảng màu Customer đã duyệt (Home/AI); route khác không truyền nên không đổi. */
  palette?: "home" | "customer";
  /** Header Customer đã duyệt (6fdbcee); Home/AI/detail "customer", auth "customer-focused". */
  header?: "customer" | "customer-focused";
  /** Shell footer cũ; mặc định giữ nguyên cho mọi route, catalog mới opt-out. */
  footer?: "storefront" | "none";
  children: React.ReactNode;
}) {
  const t = useT();
  const rootClass = [themed ? "studio" : "", palette === "home" || palette === "customer" ? "hmPalette" : ""]
    .filter(Boolean)
    .join(" ");
  return (
    <CustomerCartProvider>
    <div className={rootClass || undefined}>
      {header === "customer" || header === "customer-focused" ? (
        <>
          <CustomerHeader active={active} focused={header === "customer-focused"} />
        </>
      ) : (
        <>
      <div className="sfPromo">
        <div className="sfPromoInner">
          <p className="sfPromoMsgs">
            <span>{t("Phí vận chuyển tính ở bước thanh toán")}</span>
          </p>
          {themed ? <ThemeControl /> : null}
        </div>
      </div>
      <header className="sfHeader">
        <div className="sfBar">
          <Link className="sfBrand" href="/" aria-label={t("FaSearch — trang chủ")}>
            <span className="sfBrandMark" aria-hidden="true">FS</span>
            <span>
              FaSearch
            </span>
          </Link>
          <nav className="sfNav" aria-label={t("Điều hướng chính")}>
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active === item.href ? "page" : undefined}
                className={item.ai ? "sfNavAi" : undefined}
              >
                {t.text(item.label)}
              </Link>
            ))}
          </nav>
          <form className="sfSearch" role="search" action="/san-pham" method="get">
            <input name="q" type="search" placeholder={t("Áo thun nam")} aria-label={t("Tìm sản phẩm")} />
            <Link className="sfIconBtn" href="/tim-kiem-ai" aria-label={t("Tìm bằng ảnh")}>
              <Icon name="camera" size={19} />
            </Link>
            <button className="sfSearchBtn" type="submit" aria-label={t("Tìm kiếm")}>
              <Icon name="search" size={17} />
            </button>
          </form>
          <Link className="sfIconBtn" href="/yeu-thich" aria-label={t("Sản phẩm yêu thích")}>
            <Icon name="heart" size={21} />
          </Link>
          <Link className="sfIconBtn" href="/gio-hang" aria-label={t("Giỏ hàng")}>
            <Icon name="bag" size={21} />
            <CartCount />
          </Link>
          <LanguageSwitch />
          <HeaderAccount />
        </div>
        <nav className="sfMobileNav" aria-label={t("Điều hướng chính (di động)")}>
          {NAV.map((item) => (
            <Link key={item.href} href={item.href}>
              {t.text(item.label)}
            </Link>
          ))}
        </nav>
      </header>
      {previewNote ? (
        <div className="sfPreviewBar" role="note">
          <div>
            <Icon name="spark" size={15} />
            <span>{t.text(previewNote)}</span>
          </div>
        </div>
      ) : null}
        </>
      )}
      <main className="sfMain">{children}</main>
      <DemoToast />
      {footer === "storefront" ? <SiteFooter /> : null}
    </div>
    </CustomerCartProvider>
  );
}
