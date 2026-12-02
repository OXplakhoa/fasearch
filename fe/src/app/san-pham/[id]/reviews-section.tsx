"use client";
import { CustomerAuthLink } from "@/components/customer-auth/customer-auth-link";
import { sourceT } from "@/i18n/translate";
import { useT } from "@/i18n/provider";
import type { Translator } from "@/i18n/translate";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  FIT_LABEL,
  ReviewError,
  deleteReview,
  fetchMyReviewState,
  fetchReviewSummary,
  fetchReviews,
  notifyReviewsChanged,
  submitReview,
  type ReviewEligibility,
  type ReviewItem,
  type ReviewSummary,
  type SizeFit,
} from "@/lib/review-client";
import { Stars } from "./stars";

const PAGE_SIZE = 5;
const SORTS: Array<{ value: string; label: string }> = [
  { value: "newest", label: "Mới nhất" },
  { value: "rating_desc", label: "Sao cao nhất" },
  { value: "rating_asc", label: "Sao thấp nhất" },
];
const FITS: SizeFit[] = ["NHO", "VUA", "RONG"];

function formatDate(iso: string, t: Translator): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString(t.locale, { day: "2-digit", month: "2-digit", year: "numeric" });
}

function RatingInput({ value, onChange, labelledBy }: { value: number; onChange: (n: number) => void; labelledBy: string }) {
  const t = useT();
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  const LABELS = ["", t("Rất tệ"), t("Chưa tốt"), t("Bình thường"), t("Tốt"), t("Tuyệt vời")];
  return (
    <div className="pdStarInput" role="radiogroup" aria-labelledby={labelledBy} onMouseLeave={() => setHover(0)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} sao`}
          className={"pdStarBtn" + (n <= shown ? " is-on" : "")}
          tabIndex={value === n || (value === 0 && n === 1) ? 0 : -1}
          onMouseEnter={() => setHover(n)}
          onClick={() => onChange(n)}
          onKeyDown={(event) => {
            if (event.key === "ArrowRight" || event.key === "ArrowUp") { event.preventDefault(); onChange(Math.min(5, (value || 0) + 1)); }
            if (event.key === "ArrowLeft" || event.key === "ArrowDown") { event.preventDefault(); onChange(Math.max(1, (value || 2) - 1)); }
          }}
        >
          <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true" focusable="false"><path d="M12 2.8l2.78 5.9 6.42.8-4.72 4.45 1.22 6.4L12 17.2l-5.7 3.15 1.22-6.4L2.8 9.5l6.42-.8L12 2.8Z" /></svg>
        </button>
      ))}
      <span className="pdStarWord" aria-live="polite">{t.text(LABELS[shown] ?? "")}</span>
    </div>
  );
}

function ReviewForm({
  productId,
  initial,
  onSaved,
  onCancel,
}: {
  productId: number;
  initial: ReviewItem | null;
  onSaved: () => void;
  onCancel?: () => void;
}) {
  const t = useT();
  const uid = useId();
  const [rating, setRating] = useState(initial?.rating ?? 0);
  const [title, setTitle] = useState(initial?.title ?? "");
  const [body, setBody] = useState(initial?.body ?? "");
  const [fit, setFit] = useState<SizeFit | null>(initial?.sizeFit ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (rating < 1) { setError(t("Vui lòng chọn số sao trước khi gửi.")); return; }
    setBusy(true);
    setError("");
    try {
      await submitReview(productId, { rating, title: title.trim(), body: body.trim(), sizeFit: fit }, Boolean(initial));
      onSaved();
    } catch (failure) {
      setError(failure instanceof Error ? t.error(failure) : t("Không gửi được đánh giá. Thử lại."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="pdForm" onSubmit={submit} noValidate>
      <h3>{initial ? t("Chỉnh sửa đánh giá của bạn") : t("Viết đánh giá")}</h3>
      <div className="pdField">
        <span id={`${uid}-r`} className="pdLabel">{t("Bạn chấm sản phẩm mấy sao?")}</span>
        <RatingInput value={rating} onChange={setRating} labelledBy={`${uid}-r`} />
      </div>
      <div className="pdField">
        <span className="pdLabel" id={`${uid}-f`}>{t("Kích cỡ có vừa không?")}{" "}<em>{t("(không bắt buộc)")}</em></span>
        <div className="pdChips" role="group" aria-labelledby={`${uid}-f`}>
          {FITS.map((value) => (
            <button key={value} type="button" className="pdChip" aria-pressed={fit === value} onClick={() => setFit(fit === value ? null : value)}>
              {t.text(FIT_LABEL[value])}
            </button>
          ))}
        </div>
      </div>
      <div className="pdField">
        <label className="pdLabel" htmlFor={`${uid}-t`}>{t("Tiêu đề")}{" "}<em>{t("(không bắt buộc)")}</em></label>
        <input id={`${uid}-t`} className="pdInput" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("Ví dụ: Vải mát, form đẹp")} autoComplete="off" />
      </div>
      <div className="pdField">
        <label className="pdLabel" htmlFor={`${uid}-b`}>{t("Nhận xét của bạn")}{" "}<em>{t("(không bắt buộc)")}</em></label>
        <textarea id={`${uid}-b`} className="pdInput pdTextarea" maxLength={2000} rows={4} value={body} onChange={(e) => setBody(e.target.value)} placeholder={t("Chất vải, đường may, cảm giác khi mặc…")} />
        <span className="pdCount" aria-hidden="true">{body.length}/2000</span>
      </div>
      {error ? <p className="pdFormError" role="alert">{t.text(error)}</p> : null}
      <div className="pdFormActions">
        <button className="cat-button cat-primary" type="submit" disabled={busy}>{busy ? t("Đang gửi…") : initial ? t("Lưu thay đổi") : t("Gửi đánh giá")}</button>
        {onCancel ? <button className="cat-button" type="button" onClick={onCancel} disabled={busy}>{t("Hủy")}</button> : null}
      </div>
    </form>
  );
}

function ReviewCard({ review, mine, onEdit, onDelete }: { review: ReviewItem; mine?: boolean; onEdit?: () => void; onDelete?: () => void }) {
  const t = useT();
  return (
    <li className="pdReview">
      <div className="pdReviewTop">
        <Stars value={review.rating} size={15} label={t("{0} trên 5 sao", [review.rating])} />
        {review.title ? <strong className="pdReviewTitle">{review.title}</strong> : null}
      </div>
      {review.body ? <p className="pdReviewBody">{review.body}</p> : null}
      <p className="pdReviewMeta">
        <span>{mine ? t("Bạn") : review.authorName}</span>
        <span aria-hidden="true">·</span>
        <time dateTime={review.createdAt}>{formatDate(review.createdAt, t)}</time>
        {review.verifiedPurchase ? <span className="pdVerified">{t("Đã mua hàng")}</span> : null}
        {review.sizeFit ? <span className="pdFitPill">Size: {t.text(FIT_LABEL[review.sizeFit])}</span> : null}
        {mine && review.hidden ? <span className="pdHidden">{t("Đang bị ẩn")}</span> : null}
      </p>
      {review.replyBody && !(mine && review.hidden) ? (
        <div className="pdReply">
          <p className="pdReplyLabel">{t("Phản hồi từ FaSearch")}{review.repliedAt ? <> · <time dateTime={review.repliedAt}>{formatDate(review.repliedAt, t)}</time></> : null}</p>
          <p className="pdReplyText">{review.replyBody}</p>
        </div>
      ) : null}
      {mine ? (
        <p className="pdReviewActions">
          <button type="button" className="cat-text-button" onClick={onEdit}>{t("Sửa")}</button>
          <button type="button" className="cat-text-button" onClick={onDelete}>{t("Xóa")}</button>
        </p>
      ) : null}
    </li>
  );
}

export function ReviewsSection({ productId }: { productId: number; productName?: string }) {
  const t = useT();
  const [summary, setSummary] = useState<ReviewSummary | null>(null);
  const [summaryError, setSummaryError] = useState("");
  const [filter, setFilter] = useState<number | null>(null);
  const [sort, setSort] = useState("newest");
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [page, setPage] = useState(0);
  const [last, setLast] = useState(true);
  const [total, setTotal] = useState(0);
  const [listState, setListState] = useState<"loading" | "ready" | "error">("loading");
  const [more, setMore] = useState(false);
  const [me, setMe] = useState<ReviewEligibility | null | undefined>(undefined); // undefined = đang tải, null = chưa đăng nhập
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const reqRef = useRef(0);

  const loadSummary = useCallback(() => {
    fetchReviewSummary(productId)
      .then((value) => { setSummary(value); setSummaryError(""); })
      .catch((error: unknown) => setSummaryError(error instanceof Error ? sourceT.error(error) : sourceT("Không tải được đánh giá.")));
  }, [productId]);

  const loadMe = useCallback(() => {
    fetchMyReviewState(productId).then(setMe).catch(() => setMe(null));
  }, [productId]);

  const loadFirstPage = useCallback((rating: number | null, order: string) => {
    const my = ++reqRef.current;
    fetchReviews(productId, { rating, sort: order, page: 0, size: PAGE_SIZE })
      .then((result) => {
        if (reqRef.current !== my) return;
        setItems(result.content);
        setPage(result.pageNumber);
        setLast(result.last);
        setTotal(result.totalElements);
        setListState("ready");
      })
      .catch(() => { if (reqRef.current === my) setListState("error"); });
  }, [productId]);

  useEffect(() => { loadSummary(); loadMe(); }, [loadSummary, loadMe]);

  // Deep link from an order line: ?review=1 opens the form, ?review=edit opens the edit form.
  const deepLinked = useRef(false);
  useEffect(() => {
    if (deepLinked.current || me === undefined) return;
    const flag = new URLSearchParams(window.location.search).get("review");
    if (!flag) { deepLinked.current = true; return; }
    deepLinked.current = true;
    if (flag === "edit" && me?.myReview) void Promise.resolve().then(() => setEditing(true));
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "off";
    requestAnimationFrame(() => {
      const section = document.getElementById("danh-gia");
      section?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
      section?.focus({ preventScroll: true });
    });
  }, [me]);
  useEffect(() => { loadFirstPage(filter, sort); }, [filter, sort, loadFirstPage]);

  const pickFilter = (value: number | null) => { setFilter(value); setListState("loading"); };
  const pickSort = (value: string) => { setSort(value); setListState("loading"); };
  const retryList = () => { setListState("loading"); loadFirstPage(filter, sort); };

  async function loadMore() {
    if (more || last) return;
    setMore(true);
    try {
      const result = await fetchReviews(productId, { rating: filter, sort, page: page + 1, size: PAGE_SIZE });
      setItems((current) => {
        const known = new Set(current.map((r) => r.id));
        return [...current, ...result.content.filter((r) => !known.has(r.id))];
      });
      setPage(result.pageNumber);
      setLast(result.last);
    } catch {
      setListState("error");
    } finally {
      setMore(false);
    }
  }

  function afterChange(message: string) {
    setEditing(false);
    setConfirmDelete(false);
    setNotice(message);
    loadSummary();
    loadMe();
    loadFirstPage(filter, sort);
    notifyReviewsChanged(productId);
  }

  async function remove() {
    try {
      await deleteReview(productId);
      afterChange(t("Đã xóa đánh giá của bạn."));
    } catch (failure) {
      setNotice(failure instanceof ReviewError ? t.error(failure) : t("Không xóa được đánh giá. Thử lại."));
      setConfirmDelete(false);
    }
  }

  const count = summary?.count ?? 0;
  const maxBar = Math.max(1, ...Object.values(summary?.distribution ?? {}));
  const fitTotal = summary?.fitCount ?? 0;
  const fitPct = (key: SizeFit) => (fitTotal ? Math.round(((summary?.fit[key] ?? 0) / fitTotal) * 100) : 0);
  const fitVerdictText = summary?.fitVerdict
    ? summary.fitVerdict === "VUA" ? t("Đa số khách thấy vừa") : summary.fitVerdict === "NHO" ? t("Hơi nhỏ, cân nhắc lên 1 size") : t("Hơi rộng, cân nhắc xuống 1 size")
    : null;
  const mine = me?.myReview ?? null;

  return (
    <section className="pdReviews" id="danh-gia" aria-labelledby="pd-reviews-title" tabIndex={-1}>
      <div className="pdSectionHead">
        <h2 id="pd-reviews-title">{t("Đánh giá sản phẩm")}</h2>
      </div>

      {summaryError ? <p className="cat-status cat-error" role="alert">{t.text(summaryError)}</p> : null}

      <div className="pdReviewGrid">
        <div className="pdSummaryCard" aria-label={t("Tổng quan đánh giá")}>
          <div className="pdBig">
            <span className="pdBigNum">{count ? summary!.average.toFixed(1) : "–"}</span>
            <div>
              <Stars value={count ? summary!.average : 0} size={20} />
              <p className="pdBigCount">{count ? t("{0} đánh giá", [count.toLocaleString("vi-VN")]) : t("Chưa có đánh giá")}</p>
            </div>
          </div>
          <ul className="pdBars" aria-label={t("Phân bố số sao")}>
            {[5, 4, 3, 2, 1].map((star) => {
              const n = summary?.distribution[String(star)] ?? 0;
              return (
                <li key={star}>
                  <button type="button" className="pdBarRow" aria-pressed={filter === star} disabled={n === 0} onClick={() => pickFilter(filter === star ? null : star)} aria-label={t("{0} sao: {1} đánh giá{2}", [star, n, filter === star ? t(", đang lọc") : ""])}>
                    <span className="pdBarStar">{star} <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path d="M12 2.8l2.78 5.9 6.42.8-4.72 4.45 1.22 6.4L12 17.2l-5.7 3.15 1.22-6.4L2.8 9.5l6.42-.8L12 2.8Z" /></svg></span>
                    <span className="pdBarTrack"><span className="pdBarFill" style={{ width: `${(n / maxBar) * 100}%` }} /></span>
                    <span className="pdBarNum">{n}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          {fitTotal >= 5 && fitVerdictText ? <div className="pdFit" aria-label={t("Cảm nhận về kích cỡ")}>
            <p className="pdFitTitle">{t("Kích cỡ")}</p>
            <div className="pdFitMeter" role="img" aria-label={t("Hơi nhỏ {0}%, vừa vặn {1}%, hơi rộng {2}%", [fitPct("NHO"), fitPct("VUA"), fitPct("RONG")])}>
              {fitTotal ? FITS.filter((key) => (summary?.fit[key] ?? 0) > 0).map((key) => <span key={key} className={`pdFitSeg pdFit-${key}`} style={{ flexGrow: summary?.fit[key] ?? 0 }} />) : <span className="pdFitSeg pdFit-empty" />}
            </div>
            <div className="pdFitLegend" aria-hidden="true">
              {FITS.map((key) => <span key={key}>{t.text(FIT_LABEL[key])}: {summary?.fit[key] ?? 0}</span>)}
            </div>
            <p className="pdFitVerdict">{t.text(fitVerdictText)}</p>
          </div> : null}
        </div>

        <div className="pdReviewMain">
          {notice ? <p className="cat-readonly-note flash-in" role="status" data-fresh>{t.text(notice)}</p> : null}

          {me === undefined ? null : me === null ? (
            <p className="pdGate">
              <CustomerAuthLink className="cat-text-button">{t("Đăng nhập")}</CustomerAuthLink> {t("để viết đánh giá.")}</p>
          ) : me.alreadyReviewed && mine ? (
            editing ? (
              <ReviewForm productId={productId} initial={mine} onSaved={() => afterChange(t("Đã cập nhật đánh giá của bạn."))} onCancel={() => setEditing(false)} />
            ) : (
              <div className="pdMine">
                <p className="pdMineHead">{t("Bạn đã đánh giá sản phẩm này.")}</p>
                <ul className="pdReviewList">
                  <ReviewCard review={mine} mine onEdit={() => { setEditing(true); setNotice(""); }} onDelete={() => setConfirmDelete(true)} />
                </ul>
                {confirmDelete ? (
                  <p className="pdConfirm" role="alertdialog" aria-label={t("Xác nhận xóa đánh giá")}>
                    {t("Xóa đánh giá này?")}<button type="button" className="cat-button" onClick={remove}>{t("Xóa đánh giá")}</button>
                    <button type="button" className="cat-text-button" onClick={() => setConfirmDelete(false)}>{t("Giữ lại")}</button>
                  </p>
                ) : null}
              </div>
            )
          ) : me.canReview ? (
            <ReviewForm productId={productId} initial={null} onSaved={() => afterChange(t("Cảm ơn bạn! Đánh giá của bạn đã được đăng."))} />
          ) : me.reason === "NOT_PURCHASED" ? (
            <p className="pdGate">{t("Bạn có thể đánh giá sản phẩm sau khi đơn hàng được giao thành công.")}</p>
          ) : null}

          <div className="pdToolbar">
            <div className="pdChips" role="group" aria-label={t("Lọc theo số sao")}>
              <button type="button" className="pdChip" aria-pressed={filter === null} onClick={() => pickFilter(null)}>{t("Tất cả")}{count ? ` (${count})` : ""}</button>
              {[5, 4, 3, 2, 1].map((star) => {
                const n = summary?.distribution[String(star)] ?? 0;
                return (
                  <button key={star} type="button" className="pdChip" aria-pressed={filter === star} disabled={n === 0 && filter !== star} onClick={() => pickFilter(filter === star ? null : star)}>
                    {star} {t.count("sao", star)}{n ? ` (${n})` : ""}
                  </button>
                );
              })}
            </div>
            <label className="pdSort">
              <span>{t("Sắp xếp")}</span>
              <select value={sort} onChange={(e) => pickSort(e.target.value)}>
                {SORTS.map((s) => <option key={s.value} value={s.value}>{t.text(s.label)}</option>)}
              </select>
            </label>
          </div>

          {listState === "loading" ? (
            <ul className="pdReviewList" aria-busy="true" aria-label={t("Đang tải đánh giá")}>
              {[0, 1, 2].map((i) => <li key={i} className="pdReview pdSkeleton" aria-hidden="true"><span /><span /><span /></li>)}
            </ul>
          ) : listState === "error" ? (
            <div className="cat-status cat-error" role="alert">
              {t("Không tải được đánh giá.")}{" "}
              <button type="button" className="cat-text-button" onClick={retryList}>{t("Thử lại")}</button>
            </div>
          ) : items.length === 0 ? (
            <div className="pdEmpty">
              <svg viewBox="0 0 48 48" width="44" height="44" aria-hidden="true" focusable="false"><path d="M24 6l5.4 11.5 12.6 1.6-9.3 8.7 2.4 12.5L24 34l-11.1 6.3 2.4-12.5L6 19.1l12.6-1.6L24 6Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /></svg>
              <p className="pdEmptyTitle">{filter ? t("Chưa có đánh giá {0} sao", [filter]) : t("Chưa có đánh giá nào")}</p>
              <p className="pdEmptyText">{filter ? t("Thử bỏ bộ lọc để xem các đánh giá khác.") : t("Hãy là người đầu tiên chia sẻ cảm nhận sau khi nhận hàng.")}</p>
              {filter ? <button type="button" className="cat-text-button" onClick={() => pickFilter(null)}>{t("Xem tất cả đánh giá")}</button> : null}
            </div>
          ) : (
            <>
              <p className="pdListCount" role="status">{t("Hiển thị")}{" "}{items.length}/{total} {" "}{t.count("đánh giá", total)}{filter ? ` (${t("{0} sao", [filter])})` : ""}</p>
              <ul className="pdReviewList">
                {items.map((review) => <ReviewCard key={review.id} review={review} />)}
              </ul>
              {!last ? (
                <button type="button" className="cat-button pdMore" onClick={loadMore} disabled={more}>{more ? t("Đang tải…") : t("Xem thêm đánh giá")}</button>
              ) : null}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
