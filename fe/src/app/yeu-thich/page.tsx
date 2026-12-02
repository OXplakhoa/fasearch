"use client";

import { CatalogPhoto } from "@/components/ui/catalog-photo";
import { pdpImageIntent } from "@/lib/catalog-image";
import { sourceT } from "@/i18n/translate";
import { useT } from "@/i18n/provider";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { AccountCenterShell } from "@/components/storefront/account-center-shell";
import ac from "@/components/account/account-cards.module.css";
import { PriceTag } from "@/components/storefront/price-tag";
import { fetchCatalogProduct, localizedCategoryName } from "@/lib/customer-catalog";
import { loadFavorites, setFavorite } from "@/lib/favorites-store";

import { FavoriteAlertToggles } from "@/components/customer-notifications/favorite-alerts";
import { notificationApi, type FavoriteAlert } from "@/lib/notification-client";

type SavedProduct = {
  id: number;
  name: string;
  price: number;
  image?: string;
  categoryName?: string;
  categoryNameEn?: string;
  gone: boolean;
};

export default function FavoritesPage() {
  const t = useT();
  const [saved, setSaved] = useState<SavedProduct[]>([]);
  const [account, setAccount] = useState(false);
  const [alerts, setAlerts] = useState<FavoriteAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState<number | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { kind, ids } = await loadFavorites();
      setAccount(kind === "account");
      if (kind === "account") {
        void notificationApi<{ items: FavoriteAlert[] }>("/api/customer-account/notifications/favorites")
          .then(({ items }) => setAlerts(items))
          .catch(() => {});
      }
      const results = await Promise.all(
        [...ids].slice(0, 50).map(async (id): Promise<SavedProduct> => {
          try {
            const d = await fetchCatalogProduct(String(id));
            return {
              id: d.id,
              name: d.name,
              price: d.price,
              image: d.imageUrl ?? undefined,
              categoryName: d.categoryName ?? undefined,
              categoryNameEn: d.categoryNameEn ?? undefined,
              gone: false,
            };
          } catch {
            return {
              id,
              name: sourceT("Sản phẩm", [id]),
              price: 0,
              gone: true,
            };
          }
        })
      );
      setSaved(results);
    } catch (e) {
      setError(e instanceof Error ? sourceT.error(e) : sourceT("Không tải được danh sách yêu thích."));
      setTimeout(() => errorRef.current?.focus(), 0);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional: state sync/reset or one-shot mount read inside an effect; refactor would change behaviour
    void load();
  }, [load]);

  async function removeOne(id: number) {
    setRemoving(id);
    try {
      await setFavorite(id, false);
      setSaved((prev) => prev.filter((x) => x.id !== id));
    } catch (e) {
      setError(e instanceof Error ? t.error(e) : t("Không xóa được mục yêu thích."));
      setTimeout(() => errorRef.current?.focus(), 0);
    } finally {
      setRemoving(null);
    }
  }

  const visible = saved.filter((x) => !x.gone);

  return (
    <AccountCenterShell allowGuest active="/yeu-thich" title={t("Sản phẩm yêu thích")}>
      <div className={ac.pageWide}>
        {loading ? (
          <section className={ac.card} aria-label={t("Trạng thái tải")}>
            <div className={ac.head}>
              <p className={ac.eyebrow}>{t("01 · Yêu thích")}</p>
              <h2 className={ac.title}>{t("Đang tải danh sách")}</h2>
            </div>
            <div className={ac.group} role="status">
              <div className={ac.skeleton} />
              <p className={ac.meta}>{t("Đang tải danh sách sản phẩm yêu thích…")}</p>
            </div>
          </section>
        ) : null}

        {error ? (
          <div ref={errorRef} tabIndex={-1} className={ac.card} role="alert">
            <div className={ac.head}>
              <p className={ac.eyebrow}>{t("01 · Yêu thích")}</p>
              <h2 className={ac.title}>{t("Không tải được danh sách")}</h2>
            </div>
            <p className={ac.alert}>{t.text(error)}</p>
            <div className={ac.actions}>
              <button className={ac.secondary} type="button" onClick={load}>
                {t("Thử lại")}</button>
            </div>
          </div>
        ) : null}

        {!loading && !error && visible.length === 0 ? (
          <section className={`${ac.card} ${ac.empty}`} aria-label={t("Danh sách trống")}>
            <div className={ac.head}>
              <p className={ac.eyebrow}>{t("01 · Yêu thích")}</p>
              <h2 className={ac.title}>{t("Chưa có gì ở đây")}</h2>
            </div>
            <p className={ac.meta}>{t("Chưa có sản phẩm yêu thích.")}</p>
            <div className={ac.actions}>
              <Link className={ac.primary} href="/san-pham">
                {t("Khám phá sản phẩm")}</Link>
            </div>
          </section>
        ) : null}

        {!loading && visible.length > 0 ? (
          <section className={ac.card} aria-label={t("Danh sách sản phẩm yêu thích")}>
            <div className={ac.head}>
              <p className={ac.eyebrow}>{t("01 · Yêu thích")}</p>
              <h2 className={ac.title}>{t("Sản phẩm đã lưu")}</h2>
              <p className={ac.lead}>{visible.length} {" "}{account ? t.count("sản phẩm · Lưu trong tài khoản của bạn", visible.length) : t.count("sản phẩm", visible.length)}</p>
            </div>

            <div className={ac.productGrid}>
              {visible.map((v) => (
                <div
                  key={v.id}
                  style={{
                    border: "1px solid var(--st-line, #e5e5e5)",
                    borderRadius: 4,
                    overflow: "hidden",
                    display: "flex",
                    flexDirection: "column",
                    backgroundColor: "var(--st-surface, #ffffff)",
                  }}
                >
                  <Link
                    href={`/san-pham/${v.id}`}
                    {...pdpImageIntent(v.image, `/san-pham/${v.id}`)}
                    style={{ textDecoration: "none", color: "inherit", display: "block" }}
                  >
                    <div style={{ width: "100%", height: 180, backgroundColor: "var(--st-select)", overflow: "hidden" }}>
                      {v.image ? (
                        <CatalogPhoto
                          src={v.image}
                          alt={v.name || t("Sản phẩm", [v.id])}
                          sizes="(max-width: 480px) calc(100vw - 48px), 260px"
                          style={{ width: "100%", height: "100%", objectFit: "cover" }}
                        />
                      ) : (
                        <div
                          style={{
                            width: "100%",
                            height: "100%",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            color: "var(--st-ink-soft)",
                            fontSize: 13,
                          }}
                        >
                          {t("Không có ảnh")}</div>
                      )}
                    </div>
                    <div style={{ padding: 14 }}>
                      {v.categoryName ? (
                        <span className={ac.chip}>{localizedCategoryName(t.lang, v.categoryName, v.categoryNameEn ?? null)}</span>
                      ) : null}
                      <div
                        style={{
                          fontWeight: 600,
                          fontSize: 14,
                          marginTop: 8,
                          lineHeight: 1.4,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                          color: "var(--st-ink)",
                        }}
                        title={v.name || t("Sản phẩm", [v.id])}
                      >
                        {v.name || t("Sản phẩm", [v.id])}
                      </div>
                      <div style={{ marginTop: 8 }}>
                        <PriceTag value={v.price} />
                      </div>
                    </div>
                  </Link>
                  {alerts.find((a) => a.productId === v.id) ? <FavoriteAlertToggles value={alerts.find((a) => a.productId === v.id)!} onChange={(next) => setAlerts((prev) => prev.map((a) => a.productId === next.productId ? next : a))} /> : null}
                  <div style={{ padding: "0 14px 14px", marginTop: "auto" }}>
                    <button
                      type="button"
                      className={ac.secondary}
                      disabled={removing === v.id}
                      onClick={() => removeOne(v.id)}
                      style={{ width: "100%" }}
                    >
                      {removing === v.id ? t("Đang xóa…") : t("Bỏ lưu")}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </AccountCenterShell>
  );
}
