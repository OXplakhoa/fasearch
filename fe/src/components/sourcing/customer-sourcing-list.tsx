"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useT } from "@/i18n/provider";
import ac from "@/components/account/account-cards.module.css";
import { SourcingRequestModal } from "@/components/sourcing/sourcing-request-modal";
import {
  sourcingQuoteStatusText,
  sourcingStatusText,
  toSourcingImageProxyUrl,
  type SourcingRequestSummary,
} from "@/lib/sourcing";
import { listCustomerSourcingRequests, SourcingApiError } from "@/lib/sourcing-client";
import "./sourcing.css";

const STATUS_OPTIONS = ["", "OPEN", "QUOTED", "ACCEPTED", "ORDERED", "CLOSED", "EXPIRED"] as const;

function formatVnd(value: number): string {
  return `${Math.round(value).toLocaleString("vi-VN")} đ`;
}

function statusClass(status: string): string {
  return `src-badge is-${status.toLowerCase()}`;
}

export function CustomerSourcingList() {
  const t = useT();
  const [status, setStatus] = useState<string>("");
  const [page, setPage] = useState(0);
  const [items, setItems] = useState<SourcingRequestSummary[]>([]);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [createOpen, setCreateOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await listCustomerSourcingRequests(status, page, 10);
      setItems(res.content ?? []);
      setTotalPages(res.totalPages ?? 0);
    } catch (err) {
      setError(err instanceof SourcingApiError ? err.message : t("Không tải được danh sách yêu cầu tìm hàng."));
    } finally {
      setLoading(false);
    }
  }, [status, page, t]);

  useEffect(() => {
    let active = true;
    listCustomerSourcingRequests(status, page, 10)
      .then((res) => {
        if (!active) return;
        setItems(res.content ?? []);
        setTotalPages(res.totalPages ?? 0);
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof SourcingApiError ? err.message : t("Không tải được danh sách yêu cầu tìm hàng."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [status, page, t]);

  return (
    <div className={ac.pageWide}>
      <section className={ac.card}>
        <div className={ac.head} style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
          <div>
            <p className={ac.eyebrow}>{t("Tìm hàng theo yêu cầu")}</p>
            <h1 className={ac.title}>{t("Yêu cầu tìm hàng")}</h1>
            <p className={ac.lead}>{t("Theo dõi báo giá, trao đổi với cửa hàng và đặt cọc khi chốt mẫu.")}</p>
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button type="button" className="src-btn-primary" onClick={() => setCreateOpen(true)}>
              {t("Gửi yêu cầu tìm hàng")}
            </button>
            <Link href="/tim-kiem-ai" className="src-btn-secondary" style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}>
              {t("Tìm kiếm AI")}
            </Link>
          </div>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }} role="tablist" aria-label={t("Lọc trạng thái")}>
          {STATUS_OPTIONS.map((code) => {
            const active = status === code;
            return (
              <button
                key={code || "ALL"}
                type="button"
                role="tab"
                aria-selected={active}
                className={active ? "src-btn-primary" : "src-btn-secondary"}
                style={{ minHeight: 36, padding: "6px 12px", fontSize: 13 }}
                onClick={() => {
                  setLoading(true);
                  setStatus(code);
                  setPage(0);
                }}
              >
                {code ? t.text(sourcingStatusText(code)) : t("Tất cả")}
              </button>
            );
          })}
        </div>

        {error ? <p className="src-error" role="alert">{error}</p> : null}

        {loading ? (
          <p className={ac.lead}>{t("Đang tải...")}</p>
        ) : items.length === 0 ? (
          <div style={{ padding: "24px 0", display: "grid", gap: 10 }}>
            <p className={ac.lead}>{t("Chưa có yêu cầu tìm hàng nào.")}</p>
            <div>
              <button type="button" className="src-trigger-btn is-accent" onClick={() => setCreateOpen(true)}>
                {t("Gửi yêu cầu tìm hàng")}
              </button>
            </div>
          </div>
        ) : (
          <div style={{ display: "grid", gap: 12 }}>
            {items.map((item) => {
              const thumb = toSourcingImageProxyUrl(item.primaryPhotoUrl);
              return (
                <Link
                  key={item.id}
                  href={`/tai-khoan/yeu-cau-tim-hang/${item.id}`}
                  style={{
                    display: "grid",
                    gridTemplateColumns: thumb ? "72px 1fr" : "1fr",
                    gap: 14,
                    padding: 14,
                    border: "1px solid var(--ac-line)",
                    borderRadius: 8,
                    textDecoration: "none",
                    color: "inherit",
                    background: "var(--st-canvas, #fbfaf7)",
                  }}
                >
                  {thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element -- proxied sourcing upload
                    <img
                      src={thumb}
                      alt={item.requestCode}
                      style={{ width: 72, height: 88, objectFit: "cover", borderRadius: 6, border: "1px solid var(--ac-line)" }}
                    />
                  ) : null}
                  <div style={{ display: "grid", gap: 6, minWidth: 0 }}>
                    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                      <strong style={{ fontSize: 15 }}>{item.requestCode}</strong>
                      <span className={statusClass(item.status)}>{t.text(sourcingStatusText(item.status))}</span>
                    </div>
                    <p style={{ margin: 0, fontSize: 14, lineHeight: 1.45, overflow: "hidden", textOverflow: "ellipsis", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>
                      {item.description}
                    </p>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 12, fontSize: 12, color: "var(--ac-soft)" }}>
                      {item.sizeWish ? <span>{t("Size")}: {item.sizeWish}</span> : null}
                      {item.colorWish ? <span>{t("Màu")}: {item.colorWish}</span> : null}
                      {item.budgetVnd ? <span>{t("Ngân sách")}: {formatVnd(item.budgetVnd)}</span> : null}
                      {item.latestQuotePriceVnd ? (
                        <strong style={{ color: "var(--ac-c)" }}>
                          {t("Báo giá")}: {formatVnd(item.latestQuotePriceVnd)} ({item.latestQuoteStatus ? t.text(sourcingQuoteStatusText(item.latestQuoteStatus)) : ""})
                        </strong>
                      ) : null}
                      <span>{t("Tin nhắn")}: {item.messageCount}</span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}

        {totalPages > 1 ? (
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
            <button
              type="button"
              className="src-btn-secondary"
              disabled={page <= 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
            >
              {t("Trang trước")}
            </button>
            <span style={{ fontSize: 13 }}>{page + 1} / {totalPages}</span>
            <button
              type="button"
              className="src-btn-secondary"
              disabled={page + 1 >= totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              {t("Trang sau")}
            </button>
          </div>
        ) : null}
      </section>

      <SourcingRequestModal
        open={createOpen}
        onClose={() => {
          setCreateOpen(false);
          void load();
        }}
        returnPath="/tai-khoan/yeu-cau-tim-hang"
      />
    </div>
  );
}
