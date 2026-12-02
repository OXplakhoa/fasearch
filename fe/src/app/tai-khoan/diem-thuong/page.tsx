"use client";
import { currentCustomerLoginHref } from "@/lib/customer-auth-return";
import { sourceT } from "@/i18n/translate";
import { useT } from "@/i18n/provider";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import ac from "@/components/account/account-cards.module.css";
import { MembershipTierLabel } from "@/components/ui/membership-tier";
import { fetchOwnLoyalty, fetchOwnLoyaltyHistory, fetchOwnLoyaltyPolicy, type OwnLoyalty, type OwnPolicy } from "@/lib/benefits-client";
import { benefitErrorMessage, loyaltyActionLabel, loyaltyHistoryAmount, loyaltyTierDisplayName, type LoyaltyHistoryEntry } from "@/lib/benefits";
import { getAccountIdentity } from "@/lib/account-identity-cache";
import { localizeMembershipTier, membershipTier } from "@/lib/membership-tier";
import "./loyalty.css";

type State =
  | { kind: "checking" }
  | { kind: "loading" }
  | { kind: "ready"; data: OwnLoyalty; history: LoyaltyHistoryEntry[]; policy: OwnPolicy | null; memberName: string }
  | { kind: "error"; message: string; status: number };

function ShirtMark() {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 40 40" fill="none">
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

export default function LoyaltyPage() {
  const t = useT();
  const router = useRouter();
  const [state, setState] = useState<State>({ kind: "checking" });
  const errorRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    try {
      const [data, pg, policy, identity] = await Promise.all([
        fetchOwnLoyalty(),
        fetchOwnLoyaltyHistory("page=0&size=20"),
        // Chính sách là phép chiếu customer-safe; lỗi ở đây không chặn số dư/lịch sử.
        fetchOwnLoyaltyPolicy().catch(() => null),
        // Tên hiển thị dùng chung identity đã cache ở khung tài khoản (không fetch lại).
        getAccountIdentity().catch(() => null),
      ]);
      setState({ kind: "ready", data, history: pg.data, policy, memberName: identity?.username ?? sourceT("Thành viên FaSearch") });
    } catch (e) {
      const st = (e as { status?: number })?.status ?? 0;
      if (st === 401) {
        router.replace(currentCustomerLoginHref());
        return;
      }
      setState({ kind: "error", message: benefitErrorMessage(st, (e as { code?: string })?.code ?? null, e instanceof Error ? sourceT.error(e) : sourceT("Không tải được điểm thưởng.")), status: st });
    }
  }, [router]);

  useEffect(() => {
    void Promise.resolve().then(() => load());
  }, [load]);

  useEffect(() => {
    if (state.kind === "error") errorRef.current?.focus();
  }, [state]);

  if (state.kind === "checking" || state.kind === "loading") {
    return (
      <div className={ac.page}>
        <section className={ac.card} aria-labelledby="loyalty-loading">
          <div className={ac.head}>
            <p className={ac.eyebrow}>{t("01 · Điểm thưởng")}</p>
            <h2 id="loyalty-loading" className={ac.title}>{t("Đang tải điểm thưởng")}</h2>
          </div>
          <div className={ac.group} role="status">
            <div className={ac.skeleton} />
            <div className={ac.skeleton} />
          </div>
        </section>
      </div>
    );
  }

  if (state.kind === "error") {
    return (
      <div className={ac.page}>
        <div className={ac.card} role="alert" tabIndex={-1} ref={errorRef}>
          <div className={ac.head}>
            <p className={ac.eyebrow}>{t("Điểm thưởng")}</p>
            <h2 className={ac.title}>{t("Không tải được điểm")}</h2>
          </div>
          <p className={ac.meta}>{t.text(state.message)}</p>
          <div className={ac.actions}>
            <button className={ac.secondary} type="button" onClick={load}>{t("Thử lại")}</button>
          </div>
        </div>
      </div>
    );
  }

  const { balance } = state.data;
  const tierName = localizeMembershipTier(t.text(loyaltyTierDisplayName(balance)), t);
  const tier = membershipTier(balance.salesTierName);
  const enabled = state.policy?.policy.status === "ENABLED";
  // Hạng kế tiếp đọc từ danh sách hạng thật của API (không bịa tên/ngưỡng).
  const tiers = state.policy?.tiers ?? [];
  const cumulative = balance.cumulativePaidSales;
  const nextTier = cumulative === null
    ? null
    : tiers.filter((t) => t.minimumCumulativePaidSales > cumulative).sort((a, b) => a.minimumCumulativePaidSales - b.minimumCumulativePaidSales)[0] ?? null;
  const nextTierName = nextTier ? localizeMembershipTier(nextTier.name, t) : "";
  const floor = cumulative === null
    ? 0
    : tiers.filter((t) => t.minimumCumulativePaidSales <= cumulative).reduce((m, t) => Math.max(m, t.minimumCumulativePaidSales), 0);
  const progressPct = nextTier && cumulative !== null && nextTier.minimumCumulativePaidSales > floor
    ? Math.min(100, Math.max(0, ((cumulative - floor) / (nextTier.minimumCumulativePaidSales - floor)) * 100))
    : 0;

  return (
    <div className={ac.pageWide}>
      <section className={ac.card} aria-labelledby="loyalty-tier">
        <div className={ac.head}>
          <p className={ac.eyebrow}>{t("01 · Hạng hiện tại")}</p>
          <h2 id="loyalty-tier" className={ac.title}>{t("Hạng thành viên")}</h2>
          <p className={ac.lead}><MembershipTierLabel className={ac.chipBrand} name={tierName} /></p>
        </div>
        <section className={`lyCard lyTier-${tier ?? "other"}`} aria-label={t("Thẻ thành viên FaSearch")}>
          <div className="lyCard-top">
            <span className="lyCard-brand"><ShirtMark /> FaSearch</span>
            <MembershipTierLabel className="lyCard-tier" name={tierName} />
          </div>
          <p className="lyCard-name">{state.memberName}</p>
          <p className="lyCard-sub">{t("Thẻ thành viên")}</p>
          <p className="lyCard-points">
            {balance.availablePoints?.toLocaleString("vi-VN") ?? "—"} <small>{t.count("điểm khả dụng", balance.availablePoints ?? 0)}</small>
          </p>
        </section>

        <div className="lyStats">
          <div className="lyStat">
            <b>{balance.availablePoints?.toLocaleString("vi-VN") ?? "—"}</b>
            <span>{t.count("điểm khả dụng", balance.availablePoints ?? 0)}</span>
          </div>
          <div className="lyStat">
            <b>{balance.heldPoints.toLocaleString("vi-VN")}</b>
            <span>{t("đang giữ (đơn chưa xong)")}</span>
          </div>
          <div className="lyStat">
            <b>{cumulative === null ? "—" : `${cumulative.toLocaleString("vi-VN")}đ`}</b>
            <span>{t("chi tiêu tích lũy")}</span>
          </div>
        </div>

        {nextTier && cumulative !== null ? (
          <div aria-label={t("Tiến độ lên hạng tiếp theo")}>
            <p className={ac.meta}>{t("Còn")}{" "}<strong>{(nextTier.minimumCumulativePaidSales - cumulative).toLocaleString("vi-VN")}đ</strong> {" "}{t("nữa để lên hạng")}{" "}<strong><MembershipTierLabel name={nextTierName} /></strong></p>
            <div className="lyBar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progressPct)} aria-label={t("Đã đạt {0}% tới hạng {1}", [Math.round(progressPct), nextTierName])}>
              <i style={{ width: `${progressPct}%` }} />
            </div>
            <p className={ac.meta}>{cumulative.toLocaleString("vi-VN")}{t("đ /")}{" "}{nextTier.minimumCumulativePaidSales.toLocaleString("vi-VN")}đ</p>
          </div>
        ) : null}
      </section>

      <section className={ac.card} aria-labelledby="loyalty-howto">
        <div className={ac.head}>
          <p className={ac.eyebrow}>{t("02 · Quyền lợi")}</p>
          <h2 id="loyalty-howto" className={ac.title}>{t("Cách tích và dùng điểm")}</h2>
        </div>
        {state.policy && enabled ? (
          <div className={ac.group}>
            <p className={ac.meta}>{t("Mỗi")}{" "}{state.policy.policy.earnCurrencyPerPoint.toLocaleString("vi-VN")}{t("đ chi tiêu được 1 điểm.")}</p>
            <p className={ac.meta}>{t("1 điểm giảm")}{" "}{state.policy.policy.redeemCurrencyPerPoint.toLocaleString("vi-VN")}{t("đ khi thanh toán.")}</p>
          </div>
        ) : (
          <p className={ac.meta}>{t("Chính sách điểm hiện chưa bật cho tài khoản này.")}</p>
        )}
      </section>

      <section className={ac.card} aria-labelledby="loyalty-history">
        <div className={ac.head}>
          <p className={ac.eyebrow}>{t("03 · Lịch sử điểm")}</p>
          <h2 id="loyalty-history" className={ac.title}>{t("Lịch sử điểm")}</h2>
        </div>
        {state.history.length === 0 ? (
          <div className={`${ac.card} ${ac.empty}`} style={{ padding: "20px 22px" }}>
            <p className={ac.meta}>{t("Bạn chưa có biến động điểm nào.")}</p>
          </div>
        ) : (
          <ul className={ac.list}>
            {state.history.map((h) => {
              const amount = loyaltyHistoryAmount(h.type, h.points);
              return (
                <li key={String(h.entryId)}>
                  <span style={{ minWidth: 0 }}>
                    <strong style={{ display: "block", fontSize: 14 }}>{t.text(loyaltyActionLabel(h.type))}</strong>
                    <span className={ac.meta}>{new Date(h.occurredAt).toLocaleString(t.locale)}{h.orderId ? t(" · Đơn #{0}", [h.orderId]) : ""}</span>
                  </span>
                  <span className={ac.chip}>{t.text(amount.text)}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <p className={ac.meta}>
        {t("Điểm được cộng khi đơn đã thanh toán.")}{" "}<Link className={ac.link} href="/voucher">{t("Xem voucher →")}</Link>
      </p>
    </div>
  );
}
