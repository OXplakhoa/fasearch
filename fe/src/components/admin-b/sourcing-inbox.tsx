"use client";

import "./f5.css";
import "./p1.css";
import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { AdminShellB } from "./admin-shell";
import { PageHeader } from "./page-header";
import { TableSkeleton } from "./skeleton";
import { useToast } from "./toast";
import { useAdminCan, useAdminRole, useIsDemo } from "./use-admin-role";
import { formatDateTime, formatNumber } from "@/lib/admin-format";
import {
  sourcingQuoteStatusText,
  sourcingStatusText,
  toSourcingImageProxyUrl,
  type SourcingRequestSummary,
} from "@/lib/sourcing";
import {
  fetchAdminSourcingSettings,
  listAdminSourcingRequests,
  SourcingApiError,
  updateAdminSourcingSettings,
} from "@/lib/sourcing-client";

const FILTERS = [
  { v: "", l: "Tất cả" },
  { v: "OPEN", l: "Đang tìm" },
  { v: "QUOTED", l: "Đã báo giá" },
  { v: "ACCEPTED", l: "Đã nhận báo giá" },
  { v: "ORDERED", l: "Đã đặt hàng" },
  { v: "CLOSED", l: "Đã đóng" },
  { v: "EXPIRED", l: "Hết hạn báo giá" },
];

export function AdminSourcingInboxClient() {
  const toast = useToast();
  const can = useAdminCan();
  const role = useAdminRole();
  const isDemo = useIsDemo();
  const isOwner = role === "OWNER";
  const canAccess = can("SOURCING_HANDLE") || can("QUOTE_APPROVE");

  const [status, setStatus] = useState("");
  const [keyword, setKeyword] = useState("");
  const [submittedKeyword, setSubmittedKeyword] = useState("");
  const [page, setPage] = useState(0);
  const [items, setItems] = useState<SourcingRequestSummary[]>([]);
  const [totalPages, setTotalPages] = useState(0);
  const [totalElements, setTotalElements] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Owner-only Deposit % setting
  const [depositPercent, setDepositPercent] = useState("50");
  const [savingSetting, setSavingSetting] = useState(false);

  const loadList = useCallback(async () => {
    if (!canAccess) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await listAdminSourcingRequests({
        status: status || undefined,
        keyword: submittedKeyword || undefined,
        page,
        size: 20,
      });
      setItems(res.content ?? []);
      setTotalPages(res.totalPages ?? 0);
      setTotalElements(res.totalElements ?? 0);
    } catch (err) {
      setError(err instanceof SourcingApiError ? err.message : "Không tải được danh sách yêu cầu tìm hàng.");
    } finally {
      setLoading(false);
    }
  }, [canAccess, status, submittedKeyword, page]);

  useEffect(() => {
    if (!canAccess) return;
    let active = true;
    listAdminSourcingRequests({
      status: status || undefined,
      keyword: submittedKeyword || undefined,
      page,
      size: 20,
    })
      .then((res) => {
        if (!active) return;
        setItems(res.content ?? []);
        setTotalPages(res.totalPages ?? 0);
        setTotalElements(res.totalElements ?? 0);
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof SourcingApiError ? err.message : "Không tải được danh sách yêu cầu tìm hàng.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [canAccess, status, submittedKeyword, page]);

  useEffect(() => {
    if (!isOwner) return;
    let active = true;
    fetchAdminSourcingSettings()
      .then((res) => {
        if (active) setDepositPercent(String(res.depositPercent));
      })
      .catch(() => { /* ignore if forbidden */ });
    return () => { active = false; };
  }, [isOwner]);

  async function onSaveDepositSetting(event: FormEvent) {
    event.preventDefault();
    if (!isOwner || isDemo) return;
    const pct = Number(depositPercent);
    if (!Number.isInteger(pct) || pct < 1 || pct > 100) {
      toast.error("Tỷ lệ đặt cọc phải là số nguyên từ 1% đến 100%.");
      return;
    }
    setSavingSetting(true);
    try {
      const res = await updateAdminSourcingSettings(pct);
      setDepositPercent(String(res.depositPercent));
      toast.success(`Đã cập nhật tỷ lệ đặt cọc mặc định: ${res.depositPercent}%.`);
    } catch (err) {
      toast.error(err instanceof SourcingApiError ? err.message : "Không lưu được cài đặt đặt cọc.");
    } finally {
      setSavingSetting(false);
    }
  }

  return (
    <AdminShellB title="Yêu cầu tìm hàng">
      <PageHeader
        title="Yêu cầu tìm hàng"
        hint="Khách hàng gửi ảnh hoặc mô tả mẫu cần tìm; nhân viên tìm nguồn hàng và soạn báo giá, người có quyền duyệt sẽ gửi báo giá chính thức."
      />

      {!canAccess ? (
        <div className="card" style={{ padding: 20 }}>
          <p style={{ margin: 0 }}>Tài khoản hiện tại không có quyền xem hộp thư tìm hàng.</p>
        </div>
      ) : null}

      {isOwner ? (
        <form
          onSubmit={onSaveDepositSetting}
          className="card"
          style={{ padding: 16, marginBottom: 16, display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12 }}
        >
          <div>
            <strong>Tỷ lệ đặt cọc mặc định (Chủ cửa hàng)</strong>
            <div style={{ fontSize: 13, opacity: 0.78 }}>Áp dụng khi khách chấp nhận báo giá (1% – 100%). Phần còn lại thu COD khi giao hàng.</div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <input
              type="number"
              min={1}
              max={100}
              className="catalog-input"
              style={{ width: 92 }}
              value={depositPercent}
              onChange={(e) => setDepositPercent(e.target.value)}
              disabled={savingSetting || isDemo}
              aria-label="Tỷ lệ đặt cọc (%)"
            />
            <span>%</span>
            <button type="submit" className="primary btn-sm" disabled={savingSetting || isDemo}>
              {savingSetting ? "Đang lưu..." : "Lưu cài đặt"}
            </button>
          </div>
        </form>
      ) : null}

      {canAccess ? (
        <>
          <form
            className="orders-filters"
            onSubmit={(e) => {
              e.preventDefault();
              setSubmittedKeyword(keyword.trim());
              setPage(0);
            }}
          >
            <input
              type="search"
              className="catalog-input"
              placeholder="Mã yêu cầu, mô tả, tên/SĐT khách..."
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              style={{ minWidth: 240 }}
              aria-label="Tìm yêu cầu tìm hàng"
            />
            <button type="submit" className="secondary btn-sm">Tìm</button>
            <div className="status-pills" role="group" aria-label="Lọc trạng thái">
              {FILTERS.map((f) => (
                <button
                  key={f.v || "all"}
                  type="button"
                  className={`status-pill${status === f.v ? " active" : ""}`}
                  aria-pressed={status === f.v}
                  onClick={() => {
                    setStatus(f.v);
                    setPage(0);
                  }}
                >
                  {f.l}
                </button>
              ))}
            </div>
          </form>

          {error ? <p className="src-error" role="alert" style={{ marginTop: 12 }}>{error}</p> : null}

          <div className="card" style={{ marginTop: 12 }}>
            {loading ? (
              <TableSkeleton rows={6} />
            ) : items.length === 0 ? (
              <div style={{ padding: 24, textAlign: "center" }}>Chưa có yêu cầu tìm hàng phù hợp.</div>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Mã</th>
                      <th>Khách hàng</th>
                      <th>Yêu cầu</th>
                      <th>Trạng thái</th>
                      <th>Báo giá</th>
                      <th>Tin nhắn</th>
                      <th>Cập nhật</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((item) => {
                      const thumb = toSourcingImageProxyUrl(item.primaryPhotoUrl);
                      return (
                        <tr key={item.id}>
                          <td>
                            <Link href={`/quan-tri/yeu-cau-tim-hang/${item.id}`} style={{ fontWeight: 700 }}>
                              {item.requestCode}
                            </Link>
                          </td>
                          <td>
                            <div>{item.customerName || "Khách hàng"}</div>
                            <div style={{ fontSize: 12, opacity: 0.72 }}>{item.contactPhone || item.contactEmail || ""}</div>
                          </td>
                          <td>
                            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                              {thumb ? (
                                // eslint-disable-next-line @next/next/no-img-element -- proxied customer upload
                                <img src={thumb} alt={item.requestCode} style={{ width: 42, height: 48, objectFit: "cover", borderRadius: 4 }} />
                              ) : null}
                              <div style={{ maxWidth: 320 }}>
                                <div style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.description}</div>
                                <div style={{ fontSize: 12, opacity: 0.72 }}>
                                  {[item.sizeWish ? `Size ${item.sizeWish}` : "", item.colorWish ? `Màu ${item.colorWish}` : "", item.budgetVnd ? `${formatNumber(item.budgetVnd)} đ` : ""].filter(Boolean).join(" · ")}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td>{sourcingStatusText(item.status)}</td>
                          <td>
                            {item.latestQuotePriceVnd ? (
                              <div>
                                <div>{formatNumber(item.latestQuotePriceVnd)} đ</div>
                                <div style={{ fontSize: 12, opacity: 0.72 }}>
                                  {item.latestQuoteStatus ? sourcingQuoteStatusText(item.latestQuoteStatus) : ""}
                                </div>
                              </div>
                            ) : (
                              <span>—</span>
                            )}
                          </td>
                          <td>{item.messageCount}</td>
                          <td>{formatDateTime(item.updatedAt)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 12 }}>
            <span style={{ fontSize: 13 }}>Tổng: {formatNumber(totalElements)} yêu cầu</span>
            {totalPages > 1 ? (
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" className="secondary btn-sm" disabled={page <= 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>
                  Trước
                </button>
                <span style={{ fontSize: 13, alignSelf: "center" }}>{page + 1} / {totalPages}</span>
                <button type="button" className="secondary btn-sm" disabled={page + 1 >= totalPages} onClick={() => setPage((p) => p + 1)}>
                  Sau
                </button>
              </div>
            ) : null}
          </div>
        </>
      ) : null}
    </AdminShellB>
  );
}
