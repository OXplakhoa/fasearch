"use client";
import Link from "next/link";
import { useCallback, useEffect, useId, useState } from "react";
import { AdminShellB } from "@/components/admin-b/admin-shell";
import { ConfirmDialog } from "@/components/admin-b/confirm-dialog";
import { PageHeader } from "@/components/admin-b/page-header";
import { Pager } from "@/components/admin-b/pagination";
import { StatusBadge } from "@/components/admin-b/status-badge";
import { TableSkeleton } from "@/components/admin-b/skeleton";
import { useAdminCan, useIsDemo } from "@/components/admin-b/use-admin-role";
import { useToast } from "@/components/admin-b/toast";
import { useT } from "@/i18n/provider";
import { DEMO_READ_ONLY_TOOLTIP } from "@/lib/demo-guard";
import { formatDateTime } from "@/lib/admin-format";
import { fetchAdminReviews, removeReviewReply, saveReviewReply, setReviewHidden, type AdminReview } from "@/lib/review-client";
import { Stars } from "@/app/san-pham/[id]/stars";
import "@/components/admin-b/r1.css";
import "@/components/admin-b/rv.css";

const FILTERS: Array<{ key: string; hidden: boolean | null; label: string }> = [
  { key: "all", hidden: null, label: "Tất cả" },
  { key: "visible", hidden: false, label: "Đang hiển thị" },
  { key: "hidden", hidden: true, label: "Đang ẩn" },
];

function ReplyEditor({ review, locked, onSaved }: { review: AdminReview; locked: boolean; onSaved: (next: AdminReview) => void }) {
  const t = useT();
  const toast = useToast();
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(review.replyBody ?? "");
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const lock = locked ? { disabled: true, title: DEMO_READ_ONLY_TOOLTIP, "data-demo-tooltip": DEMO_READ_ONLY_TOOLTIP } : {};

  async function save() {
    if (busy || locked || !text.trim()) return;
    setBusy(true);
    try {
      const next = await saveReviewReply(review.id, text.trim());
      onSaved({ ...review, ...next });
      setOpen(false);
      toast.success(t("Đã lưu phản hồi."));
    } catch (failure) {
      toast.error(failure instanceof Error ? t.error(failure) : t("Không lưu được phản hồi."));
    } finally { setBusy(false); }
  }
  async function remove() {
    if (busy || locked) return;
    setBusy(true);
    try {
      const next = await removeReviewReply(review.id);
      onSaved({ ...review, ...next, replyBody: null, repliedAt: null });
      setConfirmRemove(false);
      setText("");
      toast.success(t("Đã xóa phản hồi."));
    } catch (failure) {
      toast.error(failure instanceof Error ? t.error(failure) : t("Không xóa được phản hồi."));
    } finally { setBusy(false); }
  }

  return (
    <div className="rv-reply">
      {review.replyBody && !open ? (
        <div className="rv-reply-box">
          <p className="rv-reply-label">{t("Phản hồi từ FaSearch")}{review.repliedAt ? <time dateTime={review.repliedAt}> · {formatDateTime(review.repliedAt)}</time> : null}</p>
          <p className="rv-reply-text">{review.replyBody}</p>
        </div>
      ) : null}
      {open ? (
        <div className="rv-reply-form">
          <label htmlFor={uid} className="rv-reply-label">{t("Phản hồi từ FaSearch")}</label>
          <textarea id={uid} maxLength={1000} rows={3} value={text} onChange={(e) => setText(e.target.value)} disabled={busy} />
          <div className="rv-reply-foot">
            <span aria-hidden="true">{text.length}/1000</span>
            <button type="button" className="secondary" disabled={busy} onClick={() => { setOpen(false); setText(review.replyBody ?? ""); }}>{t("Hủy")}</button>
            <button type="button" className="primary" {...lock} disabled={locked || busy || !text.trim()} aria-busy={busy} onClick={() => void save()}>{busy ? t("Đang lưu…") : t("Lưu phản hồi")}</button>
          </div>
        </div>
      ) : (
        <div className="rv-actions">
          <button type="button" className="secondary" onClick={() => { setText(review.replyBody ?? ""); setOpen(true); }}>{review.replyBody ? t("Sửa phản hồi") : t("Phản hồi")}</button>
          {review.replyBody ? <button type="button" className="secondary" {...lock} onClick={() => setConfirmRemove(true)}>{t("Xóa phản hồi")}</button> : null}
        </div>
      )}
      <ConfirmDialog open={confirmRemove} title={t("Xóa phản hồi?")} confirmLabel={t("Xóa phản hồi")} tone="danger" busy={busy} onClose={() => setConfirmRemove(false)} onConfirm={() => void remove()} />
    </div>
  );
}

export default function AdminReviewsPage() {
  const t = useT();
  const toast = useToast();
  const isDemo = useIsDemo();
  const can = useAdminCan();
  const canModerate = isDemo || can("REVIEW_MODERATE");
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState<AdminReview[]>([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [hideTarget, setHideTarget] = useState<AdminReview | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    try {
      const hidden = FILTERS.find((f) => f.key === filter)?.hidden ?? null;
      const result = await fetchAdminReviews(hidden, page, signal);
      setRows(result.content); setTotal(result.totalElements); setPages(result.totalPages); setError("");
    } catch (failure) {
      if (!signal?.aborted) setError(failure instanceof Error ? t.error(failure) : t("Không tải được đánh giá."));
    } finally { if (!signal?.aborted) setLoading(false); }
  }, [filter, page, t]);

  useEffect(() => { const c = new AbortController(); const timer = setTimeout(() => void load(c.signal), 0); return () => { clearTimeout(timer); c.abort(); }; }, [load]);

  const patch = (next: AdminReview) => setRows((current) => current.map((r) => (r.id === next.id ? { ...r, ...next } : r)));

  async function toggleHidden(review: AdminReview, hide: boolean, why?: string) {
    if (busy) return;
    setBusy(true);
    try {
      patch(await setReviewHidden(review.id, hide, why));
      setHideTarget(null); setReason("");
      toast.success(hide ? t("Đã ẩn đánh giá.") : t("Đã hiện đánh giá."));
      if (filter !== "all") void load();
    } catch (failure) {
      toast.error(failure instanceof Error ? t.error(failure) : t("Không cập nhật được đánh giá."));
    } finally { setBusy(false); }
  }

  const lock = isDemo ? { disabled: true, title: DEMO_READ_ONLY_TOOLTIP, "data-demo-tooltip": DEMO_READ_ONLY_TOOLTIP } : {};

  return (
    <AdminShellB title="Đánh giá">
      <div className="rv">
        <PageHeader title={t("Đánh giá sản phẩm")} />
        <div className="r1-pills" role="group" aria-label={t("Lọc đánh giá")}>
          {FILTERS.map((f) => (
            <button key={f.key} type="button" className={filter === f.key ? "active" : ""} aria-pressed={filter === f.key} onClick={() => { setFilter(f.key); setPage(0); }}>{t.text(f.label)}</button>
          ))}
        </div>
        {error ? <div role="alert" className="r1-error">{error}<button type="button" onClick={() => void load()}>{t("Thử lại")}</button></div> : null}
        {loading ? <TableSkeleton rows={4} columns={3} /> : rows.length === 0 && !error ? <p className="r1-empty">{t("Chưa có đánh giá phù hợp.")}</p> : (
          <ul className="rv-list">
            {rows.map((review) => (
              <li key={review.id} className={"rv-item" + (review.hidden ? " is-hidden" : "")}>
                <div className="rv-top">
                  <Stars value={review.rating} size={15} label={t("{0} trên 5 sao", [review.rating])} />
                  {review.hidden ? <StatusBadge status="HIDDEN" tone="gray" label={t("Đang ẩn")} /> : null}
                  <Link className="rv-product" href={`/san-pham/${review.productId}#danh-gia`} target="_blank">{review.productName}</Link>
                </div>
                {review.title ? <strong className="rv-title">{review.title}</strong> : null}
                {review.body ? <p className="rv-body">{review.body}</p> : null}
                <p className="rv-meta"><span>{review.authorName}</span><time dateTime={review.createdAt}>{formatDateTime(review.createdAt)}</time>{review.hidden && review.hiddenReason ? <span>{review.hiddenReason}</span> : null}</p>
                {canModerate ? <ReplyEditor review={review} locked={isDemo} onSaved={patch} /> : null}
                {canModerate ? (
                  <div className="rv-actions rv-actions-end">
                    {review.hidden
                      ? <button type="button" className="secondary" {...lock} disabled={isDemo || busy} onClick={() => void toggleHidden(review, false)}>{t("Hiện đánh giá")}</button>
                      : <button type="button" className="secondary" {...lock} disabled={isDemo || busy} onClick={() => { setHideTarget(review); setReason(""); }}>{t("Ẩn đánh giá")}</button>}
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        <Pager page={page} totalPages={pages} total={total} unit={t("đánh giá")} onPage={setPage} busy={loading} />
      </div>
      <ConfirmDialog open={!!hideTarget} title={t("Ẩn đánh giá này?")} confirmLabel={t("Ẩn đánh giá")} tone="danger" busy={busy} onClose={() => setHideTarget(null)} onConfirm={() => hideTarget && void toggleHidden(hideTarget, true, reason)}>
        <label className="r1-note">{t("Lý do")}<textarea value={reason} maxLength={255} disabled={busy} onChange={(e) => setReason(e.target.value)} /></label>
      </ConfirmDialog>
    </AdminShellB>
  );
}
