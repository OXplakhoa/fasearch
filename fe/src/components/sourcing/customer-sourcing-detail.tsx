"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { useT } from "@/i18n/provider";
import ac from "@/components/account/account-cards.module.css";
import {
  sourcingQuoteStatusText,
  sourcingStatusText,
  toSourcingImageProxyUrl,
  type SourcingQuote,
  type SourcingRequestDetail,
} from "@/lib/sourcing";
import {
  acceptSourcingQuote,
  cancelCustomerSourcingRequest,
  declineSourcingQuote,
  fetchCustomerSourcingRequest,
  postCustomerSourcingMessage,
  SourcingApiError,
  uploadSourcingImage,
} from "@/lib/sourcing-client";
import "./sourcing.css";

function formatVnd(value: number): string {
  return `${Math.round(value).toLocaleString("vi-VN")} đ`;
}

function formatDateTime(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" });
}

export function CustomerSourcingDetail({ requestId }: { requestId: string }) {
  const t = useT();
  const [detail, setDetail] = useState<SourcingRequestDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionBusy, setActionBusy] = useState(false);

  // Thread reply state
  const [msgText, setMsgText] = useState("");
  const [msgPhotos, setMsgPhotos] = useState<string[]>([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const threadEndRef = useRef<HTMLDivElement>(null);

  // Decline modal/inline state
  const [decliningQuoteId, setDecliningQuoteId] = useState<number | null>(null);
  const [declineReason, setDeclineReason] = useState("");

  // Cancel confirmation state
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await fetchCustomerSourcingRequest(requestId);
      setDetail(data);
    } catch (err) {
      setError(err instanceof SourcingApiError ? err.message : t("Không tải được chi tiết yêu cầu."));
    } finally {
      setLoading(false);
    }
  }, [requestId, t]);

  useEffect(() => {
    let active = true;
    fetchCustomerSourcingRequest(requestId)
      .then((data) => {
        if (!active) return;
        setDetail(data);
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof SourcingApiError ? err.message : t("Không tải được chi tiết yêu cầu."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [requestId, t]);

  async function onAttachFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    setUploadingPhoto(true);
    setError("");
    try {
      const uploaded: string[] = [];
      for (const file of Array.from(files).slice(0, 4)) {
        uploaded.push(await uploadSourcingImage(file));
      }
      setMsgPhotos((prev) => [...prev, ...uploaded].slice(0, 4));
    } catch (err) {
      setError(err instanceof SourcingApiError ? err.message : t("Không tải được ảnh."));
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function onSendMessage(event: FormEvent) {
    event.preventDefault();
    if (!msgText.trim() && msgPhotos.length === 0) return;
    setActionBusy(true);
    setError("");
    try {
      const added = await postCustomerSourcingMessage(requestId, msgText, msgPhotos);
      setDetail((prev) => (prev ? { ...prev, messages: [...prev.messages, added] } : prev));
      setMsgText("");
      setMsgPhotos([]);
      requestAnimationFrame(() => threadEndRef.current?.scrollIntoView({ behavior: "smooth" }));
    } catch (err) {
      setError(err instanceof SourcingApiError ? err.message : t("Chưa gửi được tin nhắn."));
    } finally {
      setActionBusy(false);
    }
  }

  async function onAcceptQuote(quote: SourcingQuote) {
    setActionBusy(true);
    setError("");
    try {
      const res = await acceptSourcingQuote(requestId, quote.id, `sourcing-deposit-quote-${quote.id}`);
      if (res.checkoutUrl && typeof window !== "undefined") {
        window.location.assign(res.checkoutUrl);
        return;
      }
      await load();
    } catch (err) {
      setError(err instanceof SourcingApiError ? err.message : t("Không khởi tạo được thanh toán đặt cọc."));
      setActionBusy(false);
    }
  }

  async function onConfirmDecline(quoteId: number) {
    setActionBusy(true);
    setError("");
    try {
      const updated = await declineSourcingQuote(requestId, quoteId, declineReason);
      setDetail(updated);
      setDecliningQuoteId(null);
      setDeclineReason("");
    } catch (err) {
      setError(err instanceof SourcingApiError ? err.message : t("Chưa từ chối được báo giá."));
    } finally {
      setActionBusy(false);
    }
  }

  async function onConfirmCancel() {
    setActionBusy(true);
    setError("");
    try {
      const updated = await cancelCustomerSourcingRequest(requestId, cancelReason);
      setDetail(updated);
      setCancelOpen(false);
    } catch (err) {
      setError(err instanceof SourcingApiError ? err.message : t("Chưa hủy được yêu cầu."));
    } finally {
      setActionBusy(false);
    }
  }

  if (loading && !detail) {
    return (
      <div className={ac.pageWide}>
        <section className={ac.card}><p className={ac.lead}>{t("Đang tải...")}</p></section>
      </div>
    );
  }

  if (!detail) {
    return (
      <div className={ac.pageWide}>
        <section className={ac.card}>
          <p className="src-error" role="alert">{error || t("Không tìm thấy yêu cầu tìm hàng.")}</p>
          <Link href="/tai-khoan/yeu-cau-tim-hang" className="src-btn-secondary" style={{ width: "fit-content", textDecoration: "none", display: "inline-flex", alignItems: "center" }}>
            {t("Quay lại danh sách")}
          </Link>
        </section>
      </div>
    );
  }

  const canCancel = detail.status === "OPEN" || detail.status === "QUOTED";
  const canReply = detail.status !== "CLOSED";

  return (
    <div className={ac.pageWide}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
        <Link href="/tai-khoan/yeu-cau-tim-hang" style={{ color: "var(--ac-c)", fontWeight: 600, fontSize: 14, textDecoration: "none" }}>
          ← {t("Yêu cầu tìm hàng")}
        </Link>
        <span className={`src-badge is-${detail.status.toLowerCase()}`}>{t.text(sourcingStatusText(detail.status))}</span>
      </div>

      {error ? <p className="src-error" role="alert">{error}</p> : null}

      <section className={ac.card}>
        <div className={ac.head}>
          <p className={ac.eyebrow}>{detail.requestCode}</p>
          <h1 className={ac.title}>{detail.description}</h1>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 14, fontSize: 13, color: "var(--ac-soft)" }}>
            {detail.sizeWish ? <span>{t("Size mong muốn")}: {detail.sizeWish}</span> : null}
            {detail.colorWish ? <span>{t("Màu mong muốn")}: {detail.colorWish}</span> : null}
            {detail.budgetVnd ? <span>{t("Ngân sách")}: {formatVnd(detail.budgetVnd)}</span> : null}
            {detail.contactPhone ? <span>{t("Số điện thoại")}: {detail.contactPhone}</span> : null}
            {detail.contactEmail ? <span>{t("Email")}: {detail.contactEmail}</span> : null}
            <span>{t("Gửi lúc")}: {formatDateTime(detail.createdAt)}</span>
          </div>
        </div>

        {detail.photos.length > 0 ? (
          <div className="src-photo-list">
            {detail.photos.map((photo) => {
              const orig = toSourcingImageProxyUrl(photo.imageUrl);
              const cropped = toSourcingImageProxyUrl(photo.croppedImageUrl);
              return (
                <div key={photo.id} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {orig ? (
                    <div className="src-photo-chip" style={{ width: 112, height: 112 }}>
                      {/* eslint-disable-next-line @next/next/no-img-element -- proxied customer photo */}
                      <img src={orig} alt={detail.requestCode} />
                      {photo.crop ? (
                        <span
                          className="src-photo-crop-mark"
                          style={{
                            left: `${photo.crop.x * 100}%`,
                            top: `${photo.crop.y * 100}%`,
                            width: `${photo.crop.width * 100}%`,
                            height: `${photo.crop.height * 100}%`,
                          }}
                        />
                      ) : null}
                    </div>
                  ) : null}
                  {cropped ? (
                    <div className="src-photo-chip" style={{ width: 112, height: 112 }}>
                      {/* eslint-disable-next-line @next/next/no-img-element -- proxied cropped garment */}
                      <img src={cropped} alt={`${detail.requestCode} crop`} />
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : null}

        {detail.linkedOrder ? (
          <div style={{ padding: 14, borderRadius: 10, border: "1px solid var(--ac-c)", background: "var(--st-info-bg, #ecedf9)", display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
            <div style={{ display: "grid", gap: 4 }}>
              <strong>{t("Đơn hàng đã tạo")}: {detail.linkedOrder.orderCode}</strong>
              <span style={{ fontSize: 13 }}>
                {t("Đã đặt cọc")}: {formatVnd(detail.linkedOrder.depositPaidAmount)} · {t("Thu COD khi giao")}: {formatVnd(detail.linkedOrder.remainingCodAmount)}
              </span>
            </div>
            <Link href={`/don-hang/${detail.linkedOrder.orderId}`} className="src-btn-primary" style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}>
              {t("Xem đơn hàng")}
            </Link>
          </div>
        ) : null}

        {canCancel ? (
          <div>
            {!cancelOpen ? (
              <button type="button" className="src-btn-secondary" onClick={() => setCancelOpen(true)}>
                {t("Hủy yêu cầu")}
              </button>
            ) : (
              <div style={{ display: "grid", gap: 10, padding: 12, borderRadius: 8, border: "1px solid var(--ac-line)" }}>
                <input
                  type="text"
                  className="src-input"
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder={t("Lý do hủy (không bắt buộc)")}
                />
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button type="button" className="src-btn-primary" disabled={actionBusy} onClick={() => void onConfirmCancel()}>
                    {t("Xác nhận hủy")}
                  </button>
                  <button type="button" className="src-btn-secondary" onClick={() => setCancelOpen(false)}>
                    {t("Giữ lại")}
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : null}
      </section>

      {detail.lookalikes.length > 0 ? (
        <section className={ac.card}>
          <div className={ac.head}>
            <h2 className={ac.title} style={{ fontSize: 18 }}>{t("Có thể bạn thích")}</h2>
          </div>
          <div className="src-lookalike-grid">
            {detail.lookalikes.map((item) => {
              const img = toSourcingImageProxyUrl(item.imageUrl) || item.imageUrl;
              const price = item.salePrice && item.salePrice > 0 ? item.salePrice : item.price;
              return (
                <Link key={item.productId} href={`/san-pham/${item.productId}`} className="src-lookalike-card">
                  {img ? (
                    // eslint-disable-next-line @next/next/no-img-element -- catalog lookalike thumbnail
                    <img src={img} alt={item.productName} />
                  ) : null}
                  <strong style={{ fontSize: 13 }}>{item.productName}</strong>
                  <span style={{ fontSize: 13, color: "var(--ac-c)", fontWeight: 600 }}>{formatVnd(price)}</span>
                </Link>
              );
            })}
          </div>
        </section>
      ) : null}

      {detail.quotes.length > 0 ? (
        <section className={ac.card}>
          <div className={ac.head}>
            <h2 className={ac.title} style={{ fontSize: 18 }}>{t("Báo giá từ cửa hàng")}</h2>
          </div>
          <div className="src-stack">
            {detail.quotes.map((quote) => (
              <div key={quote.id} className={`src-quote-card${quote.acceptable ? " is-active" : ""}`}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                  <strong>{t("Báo giá")} #{quote.versionNo}</strong>
                  <span className="src-badge">{t.text(sourcingQuoteStatusText(quote.status))}</span>
                </div>

                {quote.supplierPhotos.length > 0 ? (
                  <div className="src-quote-photos">
                    {quote.supplierPhotos.map((raw, idx) => {
                      const src = toSourcingImageProxyUrl(raw);
                      if (!src) return null;
                      return (
                        // eslint-disable-next-line @next/next/no-img-element -- proxied supplier photo
                        <img key={`${raw}-${idx}`} src={src} alt={`${t("Báo giá")} ${quote.versionNo}`} />
                      );
                    })}
                  </div>
                ) : null}

                <div style={{ display: "grid", gap: 6, fontSize: 14 }}>
                  <div><strong>{t("Giá báo")}:</strong> {formatVnd(quote.priceVnd)}</div>
                  <div><strong>{t("Đặt cọc")} ({quote.depositPercent}%):</strong> {formatVnd(quote.depositAmountVnd)}</div>
                  <div><strong>{t("Còn lại thanh toán COD")}:</strong> {formatVnd(quote.remainingCodAmountVnd)}</div>
                  <div><strong>{t("Thời gian về hàng dự kiến")}:</strong> {quote.leadTimeDays} {t("ngày")}</div>
                  {quote.chosenSize || quote.chosenColor ? (
                    <div>
                      <strong>{t("Phân loại")}:</strong> {[quote.chosenColor, quote.chosenSize].filter(Boolean).join(" / ")}
                    </div>
                  ) : null}
                  {quote.expiresAt ? <div><strong>{t("Hiệu lực đến")}:</strong> {formatDateTime(quote.expiresAt)}</div> : null}
                  {quote.note ? <div><strong>{t("Ghi chú")}:</strong> {quote.note}</div> : null}
                </div>

                {quote.acceptable ? (
                  <div style={{ display: "grid", gap: 10 }}>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                      <button
                        type="button"
                        className="src-btn-primary"
                        disabled={actionBusy}
                        onClick={() => void onAcceptQuote(quote)}
                      >
                        {t("Chấp nhận & Đặt cọc")} ({formatVnd(quote.depositAmountVnd)})
                      </button>
                      <button
                        type="button"
                        className="src-btn-secondary"
                        disabled={actionBusy}
                        onClick={() => setDecliningQuoteId(decliningQuoteId === quote.id ? null : quote.id)}
                      >
                        {t("Từ chối báo giá")}
                      </button>
                    </div>
                    {decliningQuoteId === quote.id ? (
                      <div style={{ display: "grid", gap: 8 }}>
                        <input
                          type="text"
                          className="src-input"
                          value={declineReason}
                          onChange={(e) => setDeclineReason(e.target.value)}
                          placeholder={t("Lý do từ chối (không bắt buộc)")}
                        />
                        <div style={{ display: "flex", gap: 8 }}>
                          <button
                            type="button"
                            className="src-btn-primary"
                            disabled={actionBusy}
                            onClick={() => void onConfirmDecline(quote.id)}
                          >
                            {t("Xác nhận từ chối")}
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section className={ac.card}>
        <div className={ac.head}>
          <h2 className={ac.title} style={{ fontSize: 18 }}>{t("Trao đổi")}</h2>
        </div>

        <div className="src-thread">
          {detail.messages.length === 0 ? (
            <p className={ac.lead}>{t("Chưa có tin nhắn nào.")}</p>
          ) : (
            detail.messages.map((msg) => {
              const mine = msg.senderRole === "CUSTOMER";
              return (
                <div key={msg.id} className={`src-msg${mine ? " is-mine" : ""}`}>
                  <div className="src-msg-meta">
                    <strong>{mine ? t("Bạn") : msg.senderName || t("Cửa hàng")}</strong>
                    <span>{formatDateTime(msg.createdAt)}</span>
                  </div>
                  {msg.body ? <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{msg.body}</p> : null}
                  {msg.imageUrls.length > 0 ? (
                    <div className="src-msg-photos">
                      {msg.imageUrls.map((raw, idx) => {
                        const src = toSourcingImageProxyUrl(raw);
                        if (!src) return null;
                        return (
                          // eslint-disable-next-line @next/next/no-img-element -- proxied message photo
                          <img key={`${raw}-${idx}`} src={src} alt="" />
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              );
            })
          )}
          <div ref={threadEndRef} />
        </div>

        {canReply ? (
          <form className="src-form" onSubmit={onSendMessage}>
            <textarea
              className="src-textarea"
              value={msgText}
              onChange={(e) => setMsgText(e.target.value)}
              placeholder={t("Nhắn cho cửa hàng...")}
              disabled={actionBusy}
            />
            {msgPhotos.length > 0 ? (
              <div className="src-photo-list">
                {msgPhotos.map((raw, idx) => {
                  const src = toSourcingImageProxyUrl(raw);
                  return (
                    <div key={`${raw}-${idx}`} className="src-photo-chip">
                      {/* eslint-disable-next-line @next/next/no-img-element -- uploaded preview */}
                      {src ? <img src={src} alt="" /> : null}
                      <button
                        type="button"
                        className="src-photo-remove"
                        aria-label={t("Xóa ảnh")}
                        onClick={() => setMsgPhotos((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        ×
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : null}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
              <label className="src-btn-secondary" style={{ display: "inline-flex", alignItems: "center" }}>
                {uploadingPhoto ? t("Đang tải ảnh...") : t("Đính kèm ảnh")}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  multiple
                  style={{ display: "none" }}
                  disabled={uploadingPhoto || actionBusy}
                  onChange={(e) => void onAttachFiles(e.target.files)}
                />
              </label>
              <button
                type="submit"
                className="src-btn-primary"
                disabled={actionBusy || uploadingPhoto || (!msgText.trim() && msgPhotos.length === 0)}
              >
                {t("Gửi tin nhắn")}
              </button>
            </div>
          </form>
        ) : null}
      </section>
    </div>
  );
}
