"use client";
import { currentCustomerLoginHref } from "@/lib/customer-auth-return";
import { useT } from "@/i18n/provider";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { authMe, isAuthAbort, type AuthIdentity } from "@/lib/customer-auth-client";
import { EmailVerificationBanner } from "@/components/customer-auth/email-verification-banner";

import s from "./security.module.css";

/** Trang thai xac thuc email tren trang Bao mat (rieng, khong doi PasswordForm). */
export function SecurityEmailStatus() {
  const t = useT();
  const router = useRouter();
  const [identity, setIdentity] = useState<AuthIdentity | null>(null);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    authMe(controller.signal)
      .then((result) => { if (active) setIdentity(result); })
      .catch((failure) => {
        if (controller.signal.aborted || isAuthAbort(failure)) return;
        if (active) router.replace(currentCustomerLoginHref());
      });
    return () => {
      active = false;
      controller.abort();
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
