import type { Metadata } from "next";
import { Be_Vietnam_Pro, Bricolage_Grotesque, Noto_Sans_JP } from "next/font/google";
import "./globals.css";
import "@/components/ui/motion.css";
import "@/components/studio/studio.css";
import { themeBootScript } from "@/lib/theme";
import { getLanguage, getT } from "@/i18n/server";
import { LanguageProvider } from "@/i18n/provider";
import { headers } from "next/headers";
import { motionBootScript } from "@/lib/motion-boot";
import { StorefrontSaleProvider } from "@/components/promo/storefront-sale-provider";
import { loadHeaderSaleCampaigns } from "@/lib/server/catalog-prefill";
import { AccountFrameGate } from "@/components/storefront/account-frame-gate";

// Source typeface (Stitch export uses Google Fonts Be Vietnam Pro).
// next/font self-hosts it at build time, so a font CDN failure cannot break
// runtime rendering; the CSS stack in globals.css still falls back to system
// fonts when the webfont is unavailable.
const beVietnamPro = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
  variable: "--font-be-vietnam-pro",
});

const editorial = Bricolage_Grotesque({
  subsets: ["latin", "vietnamese"],
  weight: "variable",
  axes: ["opsz"],
  display: "swap",
  variable: "--font-editorial-display",
});

const notoSansJp = Noto_Sans_JP({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  preload: false,
  variable: "--font-noto-sans-jp",
});

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("FaSearch — Tìm thời trang bằng hình ảnh"), description: t("Tìm sản phẩm thời trang tương đồng từ một ảnh truy vấn.") };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const [t, language, requestHeaders] = await Promise.all([getT(), getLanguage(), headers()]);
  const internal = requestHeaders.get("x-fasearch-route") === "internal";
  const saleSeed = internal ? null : await loadHeaderSaleCampaigns().catch(() => null);
  return (
    <html lang={t.lang} className={`${beVietnamPro.variable} ${editorial.variable} ${notoSansJp.variable}`} suppressHydrationWarning>
      <head>
        {/* Theme theo lựa chọn thiết bị: chạy TRƯỚC lần vẽ đầu tiên nên không có
            flash sai màu; React thấy cùng markup server/client nên không lệch
            hydration (DESIGN §2). */}
        <script dangerouslySetInnerHTML={{ __html: themeBootScript() }} />
        <script dangerouslySetInnerHTML={{ __html: motionBootScript() }} />
      </head>
      <body>
        <LanguageProvider language={language}>
          <StorefrontSaleProvider seed={saleSeed}><AccountFrameGate>{children}</AccountFrameGate></StorefrontSaleProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
