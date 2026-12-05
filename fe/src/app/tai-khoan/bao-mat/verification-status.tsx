"use client";
import { currentCustomerLoginHref } from "@/lib/customer-auth-return";
import { useT } from "@/i18n/provider";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { type AuthIdentity } from "@/lib/customer-auth-client";
import { loadAccountIdentity } from "@/lib/account-identity-cache";
import { EmailVerificationBanner } from "@/components/customer-auth/email-verification-banner";

import s from "./security.module.css";

/** Trang thai xac thuc email tren trang Bao mat (rieng, khong doi PasswordForm). */
export function SecurityEmailStatus() {
  const t = useT();
  const router = useRouter();
  const [identity, setIdentity] = useState<AuthIdentity | null>(null);

  useEffect(() => {
    let active = true;
    void loadAccountIdentity().then((result) => {
      if (!active) return;
      if (result.state === "ready") setIdentity(result.profile);
      else if (result.state === "signedout") router.replace(currentCustomerLoginHref());
    });
    return () => {
      active = false;
    };
  }, [router]);

  if (!identity) return null;
  if (identity.emailVerified !== false) {
    return (
      <p className={s.verified} role="status">
        <span className={s.badge}><span aria-hidden="true">✓</span> {" "}{t("Đã xác nhận")}</span>
        <span className={s.email}>{identity.email}</span>
      </p>
    );
  }
  return <EmailVerificationBanner email={identity.email} />;
}
