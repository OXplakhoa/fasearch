"use client";
import { currentCustomerLoginHref } from "@/lib/customer-auth-return";
import { CustomerAuthLink } from "@/components/customer-auth/customer-auth-link";
import { sourceT } from "@/i18n/translate";
import { useT } from "@/i18n/provider";
import type { Translator } from "@/i18n/translate";

import { BuyAgain } from "@/components/customer-commerce/buy-again";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { StorefrontShell } from "@/components/storefront/storefront-shell";
import "@/components/customer-auth/auth.css";
import ac from "@/components/account/account-cards.module.css";
import { PriceTag } from "@/components/storefront/price-tag";
import { fetchCustomerOrders } from "@/lib/customer-commerce-client";
import {
  CommerceError,
  orderStatusText,
  type CustomerOrder,
} from "@/lib/customer-commerce";

const FILTERS: Array<{ value: string; label: string }> = [
  { value: "", label: "Tất cả" },
  { value: "PENDING", label: "Chờ xác nhận" },
  { value: "CONFIRMED", label: "Đã xác nhận" },
  { value: "PACKING", label: "Đang đóng gói" },
  { value: "SHIPPING", label: "Đang giao" },
  { value: "COMPLETED", label: "Hoàn thành" },
  { value: "CANCELLED", label: "Đã hủy" },
];

function dateText(value: string, t: Translator): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return t("Chưa cập nhật");
  return d.toLocaleString(t.locale, { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export default function OrdersPage() {
  const t = useT();
  const router = useRouter();
  const [page, setPage] = useState(0);
  const [status, setStatus] = useState("");
  const [rows, setRows] = useState<CustomerOrder[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [errorStatus, setErrorStatus] = useState(0);

  const load = useCallback(async (nextPage: number, nextStatus: string) => {
    setLoading(true);
    setError("");
    try {
      const q = new URLSearchParams({ page: String(nextPage), size: "10" });
      if (nextStatus) q.set("status", nextStatus);
      const result = await fetchCustomerOrders(q.toString());
      setRows(result.items);
      setTotal(result.totalElements);
    } catch (failure) {
      const s = failure instanceof CommerceError ? failure.status : 0;
      setErrorStatus(s);
      if (s === 401) {
        router.replace(currentCustomerLoginHref());
        return;
      }
      setError(failure instanceof Error ? sourceT.error(failure) : sourceT("Không tải được danh sách đơn hàng."));
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void Promise.resolve().then(() => load(page, status));
  }, [load, page, status]);

  return (
    <StorefrontShell active="/tai-khoan" themed palette="customer" header="customer" footer="none">
      <div className="acctPage">
        <div className="acct-content">
          <nav className="sfCrumbs" aria-label={t("Đường dẫn")}>
            <Link href="/">{t("Trang chủ")}</Link>
            <span aria-hidden="true">›</span>
            <Link href="/tai-khoan">{t("Tài khoản")}</Link>
            <span aria-hidden="true">›</span>
            <span aria-current="page">{t("Đơn hàng")}</span>
          </nav>
          <div className="acct-head">
            <h1>{t("Đơn hàng của bạn")}</h1>
          </div>
          <div className={ac.pageWide}>
            <section className={ac.card} aria-labelledby="orders-list">
              <div className={ac.head}>
                <p className={ac.eyebrow}>{t("01 · Đơn hàng")}</p>
                <h2 id="orders-list" className={ac.title}>{t("Danh sách đơn")}</h2>
                <p className={ac.lead}>{t("Theo dõi tiến độ và lịch sử đơn hàng của bạn.")}</p>
              </div>
              <div className={ac.toolbar} role="group" aria-label={t("Lọc trạng thái đơn")}>
                {FILTERS.map((f) => (
                  <button
                    key={f.value || "all"}
                    className={ac.pill}
                    type="button"
                    aria-pressed={status === f.value}
                    onClick={() => {
                      setStatus(f.value);
                      setPage(0);
                    }}
                  >
                    {t.text(f.label)}
                  </button>
                ))}
              </div>
              {loading ? (
                <div className={ac.group} role="status">
                  <div className={ac.skeleton} />
                  <div className={ac.skeleton} />
                  <p className={ac.meta}>{t("Đang tải đơn hàng…")}</p>
                </div>
              ) : null}
              {error ? (
                <div role="alert">
                  <p className={ac.alert}>
                    {errorStatus === 403
                      ? t("Khu vực này dành cho khách hàng mua sắm.")
                      : t.text(error)}
                  </p>
                  {errorStatus === 403 ? (
                    <p className={ac.meta}>{t("Tài khoản của bạn hiện có vai trò Quản trị viên/Quản lý. Đơn mua hàng trực tuyến cá nhân chỉ hiển thị cho tài khoản Khách hàng. Bạn có thể mở trang Quản trị đơn hàng để quản lý toàn bộ đơn trong hệ thống.")}</p>
                  ) : null}
                  <div className={ac.actions}>
                    {errorStatus === 403 ? (
                      <>
                        <Link className={ac.primary} href="/quan-tri/don-hang">{t("Đến Quản trị đơn hàng")}</Link>
                        <CustomerAuthLink className={ac.secondary}>{t("Đăng nhập tài khoản Khách hàng")}</CustomerAuthLink>
                      </>
                    ) : (
                      <button className={ac.secondary} type="button" onClick={() => load(page, status)}>
                        {t("Thử lại")}</button>
                    )}
                  </div>
                </div>
              ) : null}
              {!loading && !error && rows.length === 0 ? (
                <div className={`${ac.card} ${ac.empty}`} style={{ padding: "20px 22px" }}>
                  <p className={ac.meta}>{t("Bạn chưa có đơn hàng nào.")}</p>
                  <div className={ac.actions}>
                    <Link className={ac.primary} href="/san-pham">{t("Mua sắm ngay")}</Link>
                  </div>
                </div>
              ) : null}
              {!error && rows.length > 0 ? (
                <ul className={ac.list}>
                  {rows.map((order) => {
                    const code = order.orderCode || t("Đơn hàng #{0}", [order.orderId]);
                    return (
                      <li key={order.orderId}>
                        <span style={{ minWidth: 0 }}>
                          <Link className={ac.link} href={`/don-hang/${order.orderId}`} style={{ fontWeight: 650, fontSize: 14 }}>
                            {code}
                          </Link>
                          <span className={ac.meta} style={{ display: "block", marginTop: 4 }}>
                            {dateText(order.createdAt, t)}
                            {order.customerName ? ` · ${order.customerName}` : ""}
                          </span>
                          <span className={ac.meta} style={{ display: "block", marginTop: 2 }}>{order.deliveryAddress || t("Chưa cập nhật")}</span>
                        </span>
                        <span style={{ display: "grid", justifyItems: "end", gap: 8, flex: "none" }}>
                          <span className={ac.chip}>{t.text(orderStatusText(order.status))}</span>
                          <PriceTag value={order.totalAmount} />
                          <Link className={ac.link} href={`/don-hang/${order.orderId}`}>
                            {t("Chi tiết →")}</Link>
                          <BuyAgain orderId={order.orderId} />
                        </span>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
              {total > 10 ? (
                <div className={ac.toolbar} style={{ alignItems: "center", justifyContent: "space-between" }}>
                  <button
                    className={ac.secondary}
                    type="button"
                    disabled={page === 0}
                    onClick={() => setPage((p) => Math.max(0, p - 1))}
                  >
                    {t("← Trước")}</button>
                  <p className={ac.meta} style={{ flex: 1, margin: 0, textAlign: "center" }}>
                    {t("Trang")} {page + 1} / {Math.ceil(total / 10)} · {total} {t.count("đơn", total)}</p>
                  <button
                    className={ac.secondary}
                    type="button"
                    disabled={page + 1 >= Math.ceil(total / 10)}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    {t("Sau →")}
                  </button>
                </div>
              ) : null}
            </section>
          </div>
        </div>
      </div>
    </StorefrontShell>
  );
}
