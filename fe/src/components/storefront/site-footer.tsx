"use client";

import Link from "next/link";
import { useT } from "@/i18n/provider";
import { THREAD_PATH } from "@/app/bo-suu-tap/season";
import {
  activeSocialLinks,
  FOOTER_CONTACT,
  FOOTER_SOCIAL,
  type SocialKey,
} from "./footer-config";
import "./site-footer.css";

export { activeSocialLinks, FOOTER_CONTACT, FOOTER_SOCIAL };

function FooterBrandMark() {
  return (
    <svg className="ftMark" aria-hidden="true" focusable="false" viewBox="0 0 40 40" fill="none">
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

function MailIcon() {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2.5" y="4.5" width="15" height="11" rx="2" />
      <path d="m3.5 6 6.5 4.8L16.5 6" />
    </svg>
  );
}

function PhoneIcon() {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 3.5h2.5l1.2 3.2-1.6 1.2a10 10 0 0 0 4 4l1.2-1.6 3.2 1.2V14a1.5 1.5 0 0 1-1.5 1.5C8.8 15.5 4.5 11.2 4.5 5A1.5 1.5 0 0 1 6 3.5Z" />
    </svg>
  );
}

function PinIcon() {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10 17.5s5.5-4.5 5.5-8.5a5.5 5.5 0 1 0-11 0c0 4 5.5 8.5 5.5 8.5Z" />
      <circle cx="10" cy="9" r="1.8" />
    </svg>
  );
}

function SocialGlyph({ kind }: { kind: SocialKey }) {
  if (kind === "facebook") {
    return (
      <svg aria-hidden="true" focusable="false" viewBox="0 0 20 20" fill="currentColor">
        <path d="M11.6 17.5v-6.6h2.2l.3-2.6h-2.5V6.7c0-.7.2-1.3 1.3-1.3h1.4V3.1c-.2 0-1-.1-2-.1-2 0-3.3 1.2-3.3 3.4v1.9H6.8v2.6H9v6.6h2.6Z" />
      </svg>
    );
  }
  if (kind === "instagram") {
    return (
      <svg aria-hidden="true" focusable="false" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="3" width="14" height="14" rx="4" />
        <circle cx="10" cy="10" r="3.2" />
        <circle cx="14.2" cy="5.8" r="0.8" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (kind === "github") {
    return (
      <svg aria-hidden="true" focusable="false" viewBox="0 0 16 16" fill="currentColor">
        <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
      </svg>
    );
  }
  if (kind === "tiktok") {
    return (
      <svg aria-hidden="true" focusable="false" viewBox="0 0 20 20" fill="currentColor">
        <path d="M12.8 3c.3 1.7 1.3 2.9 3.2 3.1v2.3a5.4 5.4 0 0 1-3.2-1v5.2a4.6 4.6 0 1 1-4-4.6v2.4a2.3 2.3 0 1 0 1.6 2.2V3h2.4Z" />
      </svg>
    );
  }
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
      <rect x="2.5" y="5" width="15" height="10" rx="3" />
      <path d="M8.5 8v4l3.5-2-3.5-2Z" fill="currentColor" stroke="none" />
    </svg>
  );
}

function PaymentBadges() {
  const t = useT();
  return (
    <ul className="ftPayList" aria-label={t("Phương thức thanh toán")}>
      <li className="ftPayBadge" title={t("Thanh toán khi nhận hàng (COD)")} aria-label={t("Thanh toán khi nhận hàng (COD)")}>
        <svg className="ftPaySvg ftPayCod" viewBox="0 0 28 20" fill="none" aria-hidden="true" focusable="false">
          <rect x="1.5" y="4" width="25" height="12" rx="2.5" stroke="currentColor" strokeWidth="1.5" />
          <circle cx="14" cy="10" r="2.6" stroke="currentColor" strokeWidth="1.4" />
          <path d="M5 7.5h2M21 12.5h2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
        <span className="ftPayText">COD</span>
      </li>

      <li className="ftPayBadge" title={t("Thanh toán qua VNPay")} aria-label={t("Thanh toán qua VNPay")}>
        <svg className="ftPaySvg ftPayVnpay" viewBox="0 0 64 20" fill="none" aria-hidden="true" focusable="false">
          <path d="M4 5.5 8.5 14.5 13 5.5" stroke="#e11d48" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M9.5 14.5 14 5.5" stroke="#005baa" strokeWidth="2.2" strokeLinecap="round" />
          <text x="18" y="13.8" fontFamily="system-ui, sans-serif" fontSize="9.5" fontWeight="800" letterSpacing="-0.02em" fill="#005baa">VN</text>
          <text x="33.5" y="13.8" fontFamily="system-ui, sans-serif" fontSize="9.5" fontWeight="800" letterSpacing="-0.02em" fill="#e11d48">PAY</text>
        </svg>
      </li>

      <li className="ftPayBadge" title={t("Thẻ Visa (qua Stripe)")} aria-label={t("Thẻ Visa (qua Stripe)")}>
        <svg className="ftPaySvg ftPayVisa" viewBox="0 0 44 20" fill="none" aria-hidden="true" focusable="false">
          <text x="22" y="14.2" textAnchor="middle" fontFamily="system-ui, sans-serif" fontSize="11.5" fontWeight="900" fontStyle="italic" letterSpacing="0.04em" fill="#1a45c6">VISA</text>
        </svg>
      </li>

      <li className="ftPayBadge" title={t("Thẻ Mastercard (qua Stripe)")} aria-label={t("Thẻ Mastercard (qua Stripe)")}>
        <svg className="ftPaySvg ftPayMc" viewBox="0 0 34 20" fill="none" aria-hidden="true" focusable="false">
          <circle cx="13" cy="10" r="6.2" fill="#eb001b" />
          <circle cx="21" cy="10" r="6.2" fill="#f79e1b" fillOpacity="0.9" />
        </svg>
      </li>

      <li className="ftPayBadge" title={t("Thẻ JCB (qua Stripe)")} aria-label={t("Thẻ JCB (qua Stripe)")}>
        <svg className="ftPaySvg ftPayJcb" viewBox="0 0 42 20" fill="none" aria-hidden="true" focusable="false">
          <rect x="4" y="3.5" width="10.5" height="13" rx="2.2" fill="#0e4c96" />
          <rect x="15.8" y="3.5" width="10.5" height="13" rx="2.2" fill="#c9232c" />
          <rect x="27.6" y="3.5" width="10.5" height="13" rx="2.2" fill="#167c46" />
          <text x="9.2" y="13" textAnchor="middle" fontFamily="system-ui, sans-serif" fontSize="7.5" fontWeight="800" fill="#ffffff">J</text>
          <text x="21" y="13" textAnchor="middle" fontFamily="system-ui, sans-serif" fontSize="7.5" fontWeight="800" fill="#ffffff">C</text>
          <text x="32.8" y="13" textAnchor="middle" fontFamily="system-ui, sans-serif" fontSize="7.5" fontWeight="800" fill="#ffffff">B</text>
        </svg>
      </li>
    </ul>
  );
}

export function SiteFooter() {
  const t = useT();
  const socials = activeSocialLinks(FOOTER_SOCIAL);
  const email = FOOTER_CONTACT.email.trim();
  const phone = FOOTER_CONTACT.phone.trim();
  const address = (t.lang === "ja" ? FOOTER_CONTACT.addressJa : FOOTER_CONTACT.address).trim();

  return (
    <footer className="ftRoot">
      <div className="ftPromoWrap">
        <div className="ftPromo">
          <svg className="ftPromoThread" viewBox="0 0 520 170" aria-hidden="true" focusable="false">
            <path d={THREAD_PATH} />
          </svg>
          <div className="ftPromoCopy">
            <h2>{t("Ưu đãi mới")}</h2>
            <p>{t("Voucher đang mở xem ở trang ưu đãi.")}</p>
          </div>
          <Link className="ftPromoBtn" href="/uu-dai">
            <span>{t("Xem ưu đãi")}</span>
            <span aria-hidden="true">→</span>
          </Link>
        </div>
      </div>

      <div className="ftGrid">
        <div className="ftCompany">
          <Link className="ftBrand" href="/">
            <FooterBrandMark />
            <span className="ftWord">FaSearch</span>
          </Link>
          <p className="ftTagline">{t("Tìm đồ bằng ảnh và mô tả")}</p>

          <ul className="ftContactList">
            {email ? (
              <li>
                <MailIcon />
                <a href={`mailto:${email}`}>{email}</a>
              </li>
            ) : null}
            {phone ? (
              <li>
                <PhoneIcon />
                <a href={`tel:${phone.replace(/\s+/g, "")}`}>{phone}</a>
              </li>
            ) : null}
            {address ? (
              <li>
                <PinIcon />
                <span>{address}</span>
              </li>
            ) : null}
          </ul>

          {socials.length > 0 ? (
            <div className="ftSocialBlock">
              <p className="ftSubHeading">{t("Theo dõi chúng tôi")}</p>
              <ul className="ftSocialList">
                {socials.map((s) => (
                  <li key={s.key}>
                    <a
                      className="ftSocialBtn"
                      href={s.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={s.label}
                      title={s.label}
                    >
                      <SocialGlyph kind={s.key} />
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        <nav className="ftCol" aria-label={t("Chính sách khách hàng")}>
          <h3>{t("Khách hàng")}</h3>
          <Link href="/don-hang">{t("Tra cứu đơn hàng")}</Link>
          <Link href="/uu-dai">{t("Ưu đãi & voucher")}</Link>
          <Link href="/tai-khoan">{t("Thông tin & địa chỉ")}</Link>
        </nav>

        <nav className="ftCol" aria-label={t("Hỗ trợ")}>
          <h3>{t("Hỗ trợ & hướng dẫn")}</h3>
          <Link href="/tim-kiem-ai">{t("Tìm kiếm bằng AI")}</Link>
          <Link href="/lich-su-ai">{t("Lịch sử tìm kiếm AI")}</Link>
          <Link href="/tai-khoan">{t("Tài khoản của tôi")}</Link>
        </nav>

        <nav className="ftCol" aria-label={t("Về chúng tôi")}>
          <h3>{t("Về chúng tôi")}</h3>
          <Link href="/about">{t("Giới thiệu")}</Link>
          <Link href="/bo-suu-tap">{t("Bộ sưu tập")}</Link>
          <Link href="/bo-suu-tap/thuong-hieu">{t("Thương hiệu")}</Link>
          <Link href="/tap-chi">{t("Tạp chí")}</Link>
          {email ? <a href={`mailto:${email}`}>{t("Liên hệ")}</a> : null}
        </nav>
      </div>

      <div className="ftPayBar">
        <div className="ftPayInner">
          <span className="ftSubHeading">{t("Phương thức thanh toán")}</span>
          <PaymentBadges />
        </div>
      </div>

      <div className="ftBottom">
        <p>© {new Date().getFullYear()} FaSearch.</p>
        <p>{t("Điều khoản dịch vụ · Quyền riêng tư")}</p>
      </div>
    </footer>
  );
}
