"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useT } from "@/i18n/provider";
import { sourceT } from "@/i18n/translate";
import ac from "@/components/account/account-cards.module.css";
import {
  backInStockStatusLabel,
  type BackInStockAlertItem,
} from "@/lib/back-in-stock";
import {
  cancelMyBackInStockAlert,
  fetchMyBackInStockAlerts,
} from "@/lib/back-in-stock-client";
import "./notifications.css";

export function BackInStockAlertsCard() {
  const t = useT();
  const [items, setItems] = useState<BackInStockAlertItem[] | null>(null);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchMyBackInStockAlerts(undefined, controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) {
          setItems(list);
          setError("");
        }
      })
      .catch((failure) => {
        if (!controller.signal.aborted) {
          setError(
            failure instanceof Error
              ? sourceT.error(failure)
              : sourceT("Không tải được danh sách thông báo có hàng."),
          );
          setItems([]);
        }
      });
    return () => controller.abort();
  }, [retry]);

  async function cancelAlert(alert: BackInStockAlertItem) {
    if (busyId !== null) return;
    setBusyId(alert.id);
    setError("");
    try {
      await cancelMyBackInStockAlert(alert.id);
      setItems((prev) =>
        prev
          ? prev.map((row) =>
              row.id === alert.id ? { ...row, status: "CANCELLED" } : row,
            )
          : prev,
      );
    } catch (failure) {
      setError(
        failure instanceof Error
          ? t.error(failure)
          : t("Không hủy được thông báo."),
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className={ac.card} aria-labelledby="bis-alerts-title">
      <div className={ac.head}>
        <p className={ac.eyebrow}>{t("03 · Thông báo có hàng")}</p>
        <h2 id="bis-alerts-title" className={ac.title}>
          {t("Thông báo khi có hàng")}
        </h2>
      </div>
      {error ? (
        <p className={ac.alert} role="alert">
          {t.text(error)}{" "}
          <button
            type="button"
            className={ac.secondary}
            onClick={() => setRetry((n) => n + 1)}
          >
            {t("Thử lại")}
          </button>
        </p>
      ) : null}
      {items === null && !error ? (
        <div className={ac.group} role="status">
          <div className={ac.skeleton} />
          <p className={ac.meta}>{t("Đang tải thông báo có hàng…")}</p>
        </div>
      ) : null}
      {items && items.length === 0 && !error ? (
        <div className={`${ac.card} ${ac.empty}`} style={{ padding: "20px 22px" }}>
          <p className={ac.meta}>{t("Bạn chưa đăng ký thông báo có hàng nào.")}</p>
        </div>
      ) : null}
      {items && items.length > 0 ? (
        <ul className={ac.list}>
          {items.map((item) => {
            const variant = [item.color, item.size].filter(Boolean).join(" · ");
            const canCancel = item.status === "ACTIVE" || item.status === "PENDING_CONFIRM";
            return (
              <li key={item.id} className="bis-account-row">
                <div className="bis-account-info">
                  <Link
                    className={ac.link}
                    href={`/san-pham/${item.productId}?sku=${item.skuId}`}
                    style={{ fontWeight: 650, fontSize: 14 }}
                  >
                    {item.productName ?? t("Sản phẩm #{0}", [item.productId])}
                  </Link>
                  <span className={ac.meta}>
                    {variant ? `${variant} · ` : ""}
                    {item.email}
                  </span>
                </div>
                <div className="bis-account-actions">
                  <span className={ac.chip}>{t.text(backInStockStatusLabel(item.status))}</span>
                  {canCancel ? (
                    <button
                      type="button"
                      className={ac.secondary}
                      disabled={busyId === item.id}
                      onClick={() => void cancelAlert(item)}
                    >
                      {busyId === item.id ? t("Đang xử lý") : t("Hủy thông báo")}
                    </button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
