"use client";

import "./f5.css";
import "./b8.css";
import "@/components/sourcing/sourcing.css";
import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { AdminShellB } from "./admin-shell";
import { PageHeader } from "./page-header";
import { TableSkeleton } from "./skeleton";
import { useToast } from "./toast";
import { useAdminCan, useIsDemo } from "./use-admin-role";
import { formatDateTime, formatNumber } from "@/lib/admin-format";
import {
  computeDepositPreview,
  sourcingQuoteStatusText,
  sourcingStatusText,
  toSourcingImageProxyUrl,
  type SourcingDepositAttempt,
  type SourcingQuote,
  type SourcingRequestDetail,
} from "@/lib/sourcing";
import {
  approveAdminSourcingQuote,
  closeAdminSourcingRequest,
  draftAdminSourcingQuote,
  fetchAdminSourcingDepositAttempts,
  fetchAdminSourcingRequest,
  refundAdminSourcingDeposit,
  markAdminSourcingOrdered,
  postAdminSourcingMessage,
  SourcingApiError,
  uploadSourcingImage,
} from "@/lib/sourcing-client";

export function AdminSourcingDetailClient({ id }: { id: string }) {
  const toast = useToast();
  const can = useAdminCan();
  const isDemo = useIsDemo();
  const canHandle = !isDemo && can("SOURCING_HANDLE");
  const canApprove = !isDemo && can("QUOTE_APPROVE");

  const [detail, setDetail] = useState<SourcingRequestDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [depositAttempts, setDepositAttempts] = useState<SourcingDepositAttempt[]>([]);

  // Crop vs Original photo toggle per photo id ("crop" | "original")
  const [photoView, setPhotoView] = useState<Record<number, "original" | "crop">>({});

  // Staff thread message state
  const [msgText, setMsgText] = useState("");
  const [msgPhotos, setMsgPhotos] = useState<string[]>([]);
  const [uploadingMsg, setUploadingMsg] = useState(false);

  // Quote composer state
  const [supplierPhotos, setSupplierPhotos] = useState<string[]>([]);
  const [uploadingQuotePhoto, setUploadingQuotePhoto] = useState(false);
  const [priceVnd, setPriceVnd] = useState("");
  const [leadTimeDays, setLeadTimeDays] = useState("7");
  const [validityDays, setValidityDays] = useState("3");
  const [chosenSize, setChosenSize] = useState("");
  const [chosenColor, setChosenColor] = useState("");
  const [quoteNote, setQuoteNote] = useState("");

  // Close request state
  const [closeReason, setCloseReason] = useState("");

  const syncDraftFormFromDetail = (data: SourcingRequestDetail) => {
    const draft = data.quotes.find((q) => q.status === "DRAFT");
    if (draft) {
      setSupplierPhotos(draft.supplierPhotos);
      setPriceVnd(String(draft.priceVnd));
      setLeadTimeDays(String(draft.leadTimeDays));
      setValidityDays(String(draft.validityDays));
      setChosenSize(draft.chosenSize ?? "");
      setChosenColor(draft.chosenColor ?? "");
      setQuoteNote(draft.note ?? "");
    } else {
      setChosenSize((prev) => prev || data.sizeWish || "");
      setChosenColor((prev) => prev || data.colorWish || "");
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await fetchAdminSourcingRequest(id);
      setDetail(data);
      syncDraftFormFromDetail(data);
    } catch (err) {
      setError(err instanceof SourcingApiError ? err.message : "Không tải được chi tiết yêu cầu tìm hàng.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (!canApprove) return;
    let active = true;
    fetchAdminSourcingDepositAttempts(id)
      .then((rows) => {
        if (active) setDepositAttempts(rows);
      })
      .catch(() => {
        if (active) setDepositAttempts([]);
      });
    return () => {
      active = false;
    };
  }, [id, canApprove]);

  useEffect(() => {
    let active = true;
    fetchAdminSourcingRequest(id)
      .then((data) => {
        if (!active) return;
        setDetail(data);
        syncDraftFormFromDetail(data);
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof SourcingApiError ? err.message : "Không tải được chi tiết yêu cầu tìm hàng.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [id]);

  async function uploadMultiple(
    files: FileList | null,
    setBusyUpload: (v: boolean) => void,
    append: (urls: string[]) => void,
  ) {
    if (!files || files.length === 0) return;
    setBusyUpload(true);
    try {
      const uploaded: string[] = [];
      for (const file of Array.from(files).slice(0, 6)) {
        uploaded.push(await uploadSourcingImage(file));
      }
      append(uploaded);
    } catch (err) {
      toast.error(err instanceof SourcingApiError ? err.message : "Không tải được ảnh.");
    } finally {
      setBusyUpload(false);
    }
  }

  async function onSendMessage(event: FormEvent) {
    event.preventDefault();
    if (!canHandle || (!msgText.trim() && msgPhotos.length === 0)) return;
    setBusy(true);
    try {
      const added = await postAdminSourcingMessage(id, msgText, msgPhotos);
      setDetail((prev) => (prev ? { ...prev, messages: [...prev.messages, added] } : prev));
      setMsgText("");
      setMsgPhotos([]);
      toast.success("Đã gửi tin nhắn cho khách hàng.");
    } catch (err) {
      toast.error(err instanceof SourcingApiError ? err.message : "Không gửi được tin nhắn.");
    } finally {
      setBusy(false);
    }
  }

  async function onSaveQuoteDraft(event: FormEvent) {
    event.preventDefault();
    if (!canHandle || !detail) return;
    if (supplierPhotos.length === 0) {
      toast.error("Cần tải lên ít nhất 1 ảnh hàng thật từ nhà cung cấp.");
      return;
    }
    const price = Number(priceVnd);
    const lead = Number(leadTimeDays);
    const validity = Number(validityDays);
    if (!Number.isInteger(price) || price < 20000 || price > 999999999999) {
      toast.error("Giá báo phải là số nguyên từ 20.000 đ đến 999.999.999.999 đ.");
      return;
    }
    if (!Number.isInteger(lead) || lead < 1 || lead > 90) {
      toast.error("Thời gian về hàng từ 1 đến 90 ngày.");
      return;
    }
    if (!Number.isInteger(validity) || validity < 1 || validity > 30) {
      toast.error("Hiệu lực báo giá từ 1 đến 30 ngày.");
      return;
    }

    setBusy(true);
    try {
      await draftAdminSourcingQuote(id, {
        supplierPhotos,
        priceVnd: price,
        leadTimeDays: lead,
        validityDays: validity,
        chosenSize: chosenSize.trim() || undefined,
        chosenColor: chosenColor.trim() || undefined,
        note: quoteNote.trim() || undefined,
      });
      toast.success("Đã lưu báo giá nháp.");
      await load();
    } catch (err) {
      toast.error(err instanceof SourcingApiError ? err.message : "Không lưu được báo giá.");
    } finally {
      setBusy(false);
    }
  }

  async function onApproveQuote(quote: SourcingQuote) {
    if (!canApprove) return;
    setBusy(true);
    try {
      await approveAdminSourcingQuote(quote.id, quote.draftRevision);
      toast.success(`Đã duyệt và gửi báo giá #${quote.versionNo} cho khách.`);
      await load();
    } catch (err) {
      toast.error(err instanceof SourcingApiError ? err.message : "Không duyệt được báo giá.");
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function onRefundDeposit(attempt: SourcingDepositAttempt) {
    if (!canApprove) return;
    setBusy(true);
    try {
      const updated = await refundAdminSourcingDeposit(attempt.attemptId);
      setDepositAttempts((rows) => rows.map((row) => (row.attemptId === updated.attemptId ? updated : row)));
      toast.success("Đã hoàn tiền đặt cọc.");
    } catch (err) {
      toast.error(err instanceof SourcingApiError ? err.message : "Không hoàn được tiền đặt cọc.");
    } finally {
      setBusy(false);
    }
  }

  async function onCloseRequest() {
    if (!canHandle) return;
    setBusy(true);
    try {
      const updated = await closeAdminSourcingRequest(id, closeReason);
      setDetail(updated);
      toast.success("Đã đóng yêu cầu tìm hàng.");
    } catch (err) {
      toast.error(err instanceof SourcingApiError ? err.message : "Không đóng được yêu cầu.");
    } finally {
      setBusy(false);
    }
  }

  async function onMarkOrdered() {
    if (!canHandle) return;
    setBusy(true);
    try {
      const updated = await markAdminSourcingOrdered(id);
      setDetail(updated);
      toast.success("Đã đánh dấu đã đặt hàng với nhà cung cấp.");
    } catch (err) {
      toast.error(err instanceof SourcingApiError ? err.message : "Không cập nhật được trạng thái đã đặt hàng.");
    } finally {
      setBusy(false);
    }
  }

  const depositPreview = computeDepositPreview(Number(priceVnd), detail?.depositPercentSetting ?? 50);

  return (
    <AdminShellB title={detail ? `Yêu cầu ${detail.requestCode}` : "Chi tiết yêu cầu tìm hàng"}>
      <PageHeader
        title={detail ? `${detail.requestCode} · ${sourcingStatusText(detail.status)}` : "Chi tiết yêu cầu tìm hàng"}
        actions={
          <Link href="/quan-tri/yeu-cau-tim-hang" className="secondary btn-sm" style={{ textDecoration: "none", display: "inline-flex", alignItems: "center" }}>
            ← Hộp thư tìm hàng
          </Link>
        }
      />

      {error ? <p className="src-error" role="alert">{error}</p> : null}

      {loading && !detail ? (
        <div className="card" style={{ padding: 20 }}><TableSkeleton rows={6} /></div>
      ) : detail ? (
        <div className="src-stack">
          {/* Request metadata & customer photos with Crop viewer */}
          <section className="card" style={{ padding: 20, display: "grid", gap: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
              <div>
                <h2 style={{ margin: "0 0 6px", fontSize: 18 }}>{detail.description}</h2>
                <div style={{ fontSize: 13, opacity: 0.78, display: "flex", flexWrap: "wrap", gap: 14 }}>
                  <span>Khách: <strong>{detail.customerName || "Khách hàng"}</strong></span>
                  {detail.sizeWish ? <span>Size: <strong>{detail.sizeWish}</strong></span> : null}
                  {detail.colorWish ? <span>Màu: <strong>{detail.colorWish}</strong></span> : null}
                  {detail.budgetVnd ? <span>Ngân sách: <strong>{formatNumber(detail.budgetVnd)} đ</strong></span> : null}
                  {detail.contactPhone ? <span>SĐT: <strong>{detail.contactPhone}</strong></span> : null}
                  {detail.contactEmail ? <span>Email: <strong>{detail.contactEmail}</strong></span> : null}
                  <span>Tạo lúc: {formatDateTime(detail.createdAt)}</span>
                </div>
              </div>
              <span className={`src-badge is-${detail.status.toLowerCase()}`}>{sourcingStatusText(detail.status)}</span>
            </div>

            {detail.photos.length > 0 ? (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 14 }}>
                {detail.photos.map((photo) => {
                  const orig = toSourcingImageProxyUrl(photo.imageUrl);
                  const cropped = toSourcingImageProxyUrl(photo.croppedImageUrl);
                  const mode = photoView[photo.id] ?? "original";
                  const activeSrc = mode === "crop" && cropped ? cropped : orig;
                  return (
                    <div key={photo.id} style={{ display: "grid", gap: 6, width: 220 }}>
                      <div style={{ position: "relative", borderRadius: 8, overflow: "hidden", border: "1px solid var(--line, #e3e3ea)", background: "#f5f5f4" }}>
                        {activeSrc ? (
                          // eslint-disable-next-line @next/next/no-img-element -- proxied sourcing image
                          <img src={activeSrc} alt={detail.requestCode} style={{ width: "100%", height: 220, objectFit: "contain", display: "block" }} />
                        ) : null}
                        {mode === "original" && photo.crop ? (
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
                      {cropped ? (
                        <div style={{ display: "flex", gap: 6 }}>
                          <button
                            type="button"
                            className={mode === "original" ? "primary btn-sm" : "secondary btn-sm"}
                            onClick={() => setPhotoView((prev) => ({ ...prev, [photo.id]: "original" }))}
                          >
                            Ảnh gốc + vùng chọn
                          </button>
                          <button
                            type="button"
                            className={mode === "crop" ? "primary btn-sm" : "secondary btn-sm"}
                            onClick={() => setPhotoView((prev) => ({ ...prev, [photo.id]: "crop" }))}
                          >
                            Ảnh đã cắt
                          </button>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ) : null}

            {detail.linkedOrder ? (
              <div style={{ padding: 12, borderRadius: 8, border: "1px solid var(--st-brand, #3730d8)", display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                <div>
                  <strong>Đơn hàng liên kết: {detail.linkedOrder.orderCode}</strong>
                  <div style={{ fontSize: 13 }}>
                    Tổng: {formatNumber(detail.linkedOrder.totalAmount)} đ · Đã cọc: {formatNumber(detail.linkedOrder.depositPaidAmount)} đ · Còn thu COD: {formatNumber(detail.linkedOrder.remainingCodAmount)} đ
                  </div>
                </div>
                <Link href={`/quan-tri/don-hang/${detail.linkedOrder.orderId}`} className="primary btn-sm" style={{ textDecoration: "none" }}>
                  Mở đơn hàng
                </Link>
              </div>
            ) : null}

            {canHandle && (detail.status === "OPEN" || detail.status === "QUOTED" || detail.status === "ACCEPTED") ? (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", paddingTop: 8, borderTop: "1px solid var(--line, #e3e3ea)" }}>
                {detail.status === "ACCEPTED" ? (
                  <button type="button" className="primary btn-sm" disabled={busy} onClick={() => void onMarkOrdered()}>
                    Đánh dấu đã đặt hàng NCC
                  </button>
                ) : null}
                {(detail.status === "OPEN" || detail.status === "QUOTED") ? (
                  <>
                    <input
                      type="text"
                      className="catalog-input"
                      style={{ minWidth: 220 }}
                      value={closeReason}
                      onChange={(e) => setCloseReason(e.target.value)}
                      placeholder="Lý do đóng (không tìm được...)"
                    />
                    <button type="button" className="secondary btn-sm" disabled={busy} onClick={() => void onCloseRequest()}>
                      Đóng yêu cầu
                    </button>
                  </>
                ) : null}
              </div>
            ) : null}
          </section>

          {/* Lookalikes stored in DB */}
          {detail.lookalikes.length > 0 ? (
            <section className="card" style={{ padding: 20, display: "grid", gap: 12 }}>
              <h2 style={{ margin: 0, fontSize: 16 }}>Sản phẩm tương tự trong kho (Có thể bạn thích)</h2>
              <div className="src-lookalike-grid">
                {detail.lookalikes.map((item) => {
                  const img = toSourcingImageProxyUrl(item.imageUrl) || item.imageUrl;
                  return (
                    <Link key={item.productId} href={`/san-pham/${item.productId}`} target="_blank" className="src-lookalike-card">
                      {/* eslint-disable-next-line @next/next/no-img-element -- catalog lookalike */}
                      {img ? <img src={img} alt={item.productName} /> : null}
                      <strong style={{ fontSize: 13 }}>{item.productName}</strong>
                      <span style={{ fontSize: 12 }}>{formatNumber(item.salePrice && item.salePrice > 0 ? item.salePrice : item.price)} đ</span>
                    </Link>
                  );
                })}
              </div>
            </section>
          ) : null}

          {/* Quotes list + Approval action */}
          <section className="card" style={{ padding: 20, display: "grid", gap: 14 }}>
            <h2 style={{ margin: 0, fontSize: 16 }}>Báo giá</h2>
            {detail.quotes.length === 0 ? (
              <p style={{ margin: 0, fontSize: 13, opacity: 0.72 }}>Chưa có báo giá nào.</p>
            ) : (
              <div className="src-stack">
                {detail.quotes.map((quote) => (
                  <div key={quote.id} className={`src-quote-card${quote.status === "SENT" ? " is-active" : ""}`}>
                    <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                      <strong>Báo giá #{quote.versionNo}</strong>
                      <span className="src-badge">{sourcingQuoteStatusText(quote.status)}</span>
                    </div>
                    <div className="src-quote-photos">
                      {quote.supplierPhotos.map((raw, idx) => {
                        const src = toSourcingImageProxyUrl(raw);
                        return src ? (
                          // eslint-disable-next-line @next/next/no-img-element -- supplier photo
                          <img key={`${raw}-${idx}`} src={src} alt={`NCC ${idx + 1}`} />
                        ) : null;
                      })}
                    </div>
                    <div style={{ display: "grid", gap: 4, fontSize: 13 }}>
                      <div>Giá: <strong>{formatNumber(quote.priceVnd)} đ</strong> · Cọc ({quote.depositPercent}%): <strong>{formatNumber(quote.depositAmountVnd)} đ</strong> · Còn lại COD: <strong>{formatNumber(quote.remainingCodAmountVnd)} đ</strong></div>
                      <div>Về hàng dự kiến: {quote.leadTimeDays} ngày · Hiệu lực báo giá: {quote.validityDays} ngày {quote.expiresAt ? `(đến ${formatDateTime(quote.expiresAt)})` : ""}</div>
                      {quote.chosenColor || quote.chosenSize ? <div>Phân loại: {[quote.chosenColor, quote.chosenSize].filter(Boolean).join(" / ")}</div> : null}
                      {quote.note ? <div>Ghi chú: {quote.note}</div> : null}
                      {quote.declineReason ? <div>Khách từ chối: {quote.declineReason}</div> : null}
                    </div>
                    {quote.status === "DRAFT" && canApprove && (detail.status === "OPEN" || detail.status === "QUOTED" || detail.status === "EXPIRED") ? (
                      <div>
                        <button type="button" className="primary btn-sm" disabled={busy} onClick={() => void onApproveQuote(quote)}>
                          Duyệt & Gửi báo giá #{quote.versionNo} cho khách
                        </button>
                      </div>
                    ) : null}
                    {quote.status === "DRAFT" && !canApprove ? (
                      <div style={{ fontSize: 12, opacity: 0.72 }}>Bản nháp đang chờ người có quyền duyệt báo giá gửi cho khách.</div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}

            {canApprove && depositAttempts.length > 0 ? (
              <div className="src-stack" style={{ paddingTop: 12, borderTop: "1px solid var(--line, #e3e3ea)" }}>
                {depositAttempts.map((attempt) => (
                  <div key={attempt.attemptId} style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8, alignItems: "center", fontSize: 13 }}>
                    <span>
                      Tiền cọc {formatNumber(attempt.amountVnd)} đ{attempt.quoteVersion ? ` · báo giá #${attempt.quoteVersion}` : ""}
                    </span>
                    {attempt.status === "REFUNDED" ? (
                      <span className="src-badge">Đã hoàn</span>
                    ) : (
                      <button type="button" className="btn-sm" disabled={busy} onClick={() => void onRefundDeposit(attempt)}>
                        Hoàn tiền cọc
                      </button>
                    )}
                  </div>
                ))}
              </div>
            ) : null}

            {/* Quote composer (PERM_SOURCING_HANDLE) */}
            {canHandle && (detail.status === "OPEN" || detail.status === "QUOTED" || detail.status === "EXPIRED") ? (
              <form onSubmit={onSaveQuoteDraft} className="src-form" style={{ paddingTop: 12, borderTop: "1px solid var(--line, #e3e3ea)" }}>
                <h3 style={{ margin: 0, fontSize: 15 }}>Soạn / chỉnh sửa báo giá nháp</h3>
                <div className="src-field">
                  <label>Ảnh thật từ nhà cung cấp * (ít nhất 1 ảnh)</label>
                  <div className="src-photo-list">
                    {supplierPhotos.map((raw, idx) => {
                      const src = toSourcingImageProxyUrl(raw);
                      return (
                        <div key={`${raw}-${idx}`} className="src-photo-chip">
                          {/* eslint-disable-next-line @next/next/no-img-element -- supplier photo preview */}
                          {src ? <img src={src} alt={`NCC ${idx + 1}`} /> : null}
                          <button
                            type="button"
                            className="src-photo-remove"
                            aria-label="Xóa ảnh nhà cung cấp"
                            onClick={() => setSupplierPhotos((prev) => prev.filter((_, i) => i !== idx))}
                          >
                            ×
                          </button>
                        </div>
                      );
                    })}
                  </div>
                  <label className="secondary btn-sm" style={{ width: "fit-content", cursor: "pointer" }}>
                    {uploadingQuotePhoto ? "Đang tải..." : "+ Tải ảnh nhà cung cấp"}
                    <input
                      type="file"
                      accept="image/png,image/jpeg"
                      multiple
                      style={{ display: "none" }}
                      disabled={uploadingQuotePhoto || busy}
                      onChange={(e) => void uploadMultiple(e.target.files, setUploadingQuotePhoto, (urls) => setSupplierPhotos((prev) => [...prev, ...urls].slice(0, 6)))}
                    />
                  </label>
                </div>

                <div className="src-row-2">
                  <div className="src-field">
                    <label>Giá báo (VNĐ) *</label>
                    <input type="number" className="src-input" min={20000} max={999999999999} step={1000} value={priceVnd} onChange={(e) => setPriceVnd(e.target.value)} required />
                  </div>
                  <div className="src-field">
                    <label>Thời gian về hàng (ngày) *</label>
                    <input type="number" className="src-input" min={1} max={90} value={leadTimeDays} onChange={(e) => setLeadTimeDays(e.target.value)} required />
                  </div>
                  <div className="src-field">
                    <label>Hiệu lực báo giá (ngày) *</label>
                    <input type="number" className="src-input" min={1} max={30} value={validityDays} onChange={(e) => setValidityDays(e.target.value)} required />
                  </div>
                  <div className="src-field">
                    <label>Tạm tính cọc ({detail.depositPercentSetting}%)</label>
                    <div className="src-input" style={{ display: "flex", alignItems: "center" }}>
                      {depositPreview.deposit > 0 ? `${formatNumber(depositPreview.deposit)} đ · COD ${formatNumber(depositPreview.remaining)} đ` : "Nhập giá để tính"}
                    </div>
                  </div>
                  <div className="src-field">
                    <label>Màu đã chọn</label>
                    <input type="text" className="src-input" value={chosenColor} onChange={(e) => setChosenColor(e.target.value)} />
                  </div>
                  <div className="src-field">
                    <label>Size đã chọn</label>
                    <input type="text" className="src-input" value={chosenSize} onChange={(e) => setChosenSize(e.target.value)} />
                  </div>
                </div>

                <div className="src-field">
                  <label>Ghi chú báo giá</label>
                  <textarea className="src-textarea" value={quoteNote} onChange={(e) => setQuoteNote(e.target.value)} />
                </div>

                <div className="src-actions">
                  <button type="submit" className="primary btn-sm" disabled={busy || uploadingQuotePhoto}>
                    Lưu báo giá nháp
                  </button>
                </div>
              </form>
            ) : null}
          </section>

          {/* Message Thread */}
          <section className="card" style={{ padding: 20, display: "grid", gap: 14 }}>
            <h2 style={{ margin: 0, fontSize: 16 }}>Trao đổi với khách hàng</h2>
            <div className="src-thread">
              {detail.messages.length === 0 ? (
                <p style={{ margin: 0, fontSize: 13, opacity: 0.72 }}>Chưa có tin nhắn.</p>
              ) : (
                detail.messages.map((msg) => {
                  const mine = msg.senderRole === "STAFF";
                  return (
                    <div key={msg.id} className={`src-msg${mine ? " is-mine" : ""}`}>
                      <div className="src-msg-meta">
                        <strong>{mine ? msg.senderName || "Nhân viên" : detail.customerName || "Khách hàng"}</strong>
                        <span>{formatDateTime(msg.createdAt)}</span>
                      </div>
                      {msg.body ? <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{msg.body}</p> : null}
                      {msg.imageUrls.length > 0 ? (
                        <div className="src-msg-photos">
                          {msg.imageUrls.map((raw, idx) => {
                            const src = toSourcingImageProxyUrl(raw);
                            return src ? (
                              // eslint-disable-next-line @next/next/no-img-element -- message image
                              <img key={`${raw}-${idx}`} src={src} alt="" />
                            ) : null;
                          })}
                        </div>
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>

            {canHandle && detail.status !== "CLOSED" ? (
              <form onSubmit={onSendMessage} className="src-form">
                <textarea
                  className="src-textarea"
                  value={msgText}
                  onChange={(e) => setMsgText(e.target.value)}
                  placeholder="Phản hồi khách hàng..."
                  disabled={busy}
                />
                {msgPhotos.length > 0 ? (
                  <div className="src-photo-list">
                    {msgPhotos.map((raw, idx) => {
                      const src = toSourcingImageProxyUrl(raw);
                      return (
                        <div key={`${raw}-${idx}`} className="src-photo-chip">
                          {/* eslint-disable-next-line @next/next/no-img-element -- uploaded preview */}
                          {src ? <img src={src} alt="" /> : null}
                          <button type="button" className="src-photo-remove" onClick={() => setMsgPhotos((prev) => prev.filter((_, i) => i !== idx))}>×</button>
                        </div>
                      );
                    })}
                  </div>
                ) : null}
                <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
                  <label className="secondary btn-sm" style={{ cursor: "pointer" }}>
                    {uploadingMsg ? "Đang tải..." : "+ Đính kèm ảnh"}
                    <input
                      type="file"
                      accept="image/png,image/jpeg"
                      multiple
                      style={{ display: "none" }}
                      disabled={uploadingMsg || busy}
                      onChange={(e) => void uploadMultiple(e.target.files, setUploadingMsg, (urls) => setMsgPhotos((prev) => [...prev, ...urls].slice(0, 4)))}
                    />
                  </label>
                  <button type="submit" className="primary btn-sm" disabled={busy || uploadingMsg || (!msgText.trim() && msgPhotos.length === 0)}>
                    Gửi tin nhắn
                  </button>
                </div>
              </form>
            ) : null}
          </section>
        </div>
      ) : null}
    </AdminShellB>
  );
}
