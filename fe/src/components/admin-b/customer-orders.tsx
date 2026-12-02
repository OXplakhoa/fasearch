"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { formatDateTime } from "@/lib/admin-format";
import { ORDER_STATUS } from "@/lib/admin-reports-overview";
import { Pager } from "./pagination";
import { TableSkeleton } from "./skeleton";
import { Num, StatusBadge } from "./status-badge";

type Row = { orderId: number; orderCode: string; status: string; totalAmount: number; createdAt: string };
type Loaded = { key: string; rows: Row[]; pages: number; total: number; error: string };
const PAGE_SIZE = 5;

/** Orders of one customer, read by customer ID (not by phone or name, which can change). */
export function CustomerOrders({ customerId }: { customerId: string | number }) {
  const [page, setPage] = useState(0);
  const key = `${customerId}:${page}`;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const loading = loaded?.key !== key;

  useEffect(() => {
    const ctrl = new AbortController();
    const q = new URLSearchParams({ customerId: String(customerId), page: String(page), size: String(PAGE_SIZE) });
    fetch(`/api/admin/orders?${q}`, { cache: "no-store", signal: ctrl.signal })
      .then(async (response) => {
        const body = await response.json().catch(() => null) as { success?: boolean; message?: string; result?: { content: Row[]; totalPages: number; totalElements: number } } | null;
        if (!response.ok || !body?.success || !body.result) throw new Error(body?.message || "Không tải được đơn hàng.");
        setLoaded({ key, rows: body.result.content, pages: body.result.totalPages, total: body.result.totalElements, error: "" });
      })
      .catch((e) => { if (!ctrl.signal.aborted) setLoaded({ key, rows: [], pages: 0, total: 0, error: e instanceof Error ? e.message : "Không tải được đơn hàng." }); });
    return () => ctrl.abort();
  }, [customerId, page, key]);

  if (loaded?.error) return <div className="order-empty" role="alert"><strong>Không tải được đơn hàng</strong><p>{loaded.error}</p></div>;
  if (!loaded) return <TableSkeleton rows={3} columns={4} rowHeight={44} />;
  if (loaded.rows.length === 0) return <p className="meta">Khách hàng chưa có đơn hàng nào.</p>;
  return <>
    <div className="table-scroll table-cards" tabIndex={0} aria-label="Đơn hàng của khách" aria-busy={loading}>
      <table className="review-orders-table">
        <caption className="sr-only">Đơn hàng của khách hàng</caption>
        <thead><tr><th>Mã đơn</th><th>Ngày đặt</th><th>Trạng thái</th><th className="num">Tổng tiền</th></tr></thead>
        <tbody>{loaded.rows.map((o) => <tr key={o.orderId}>
          <td data-label="Mã đơn" className="cell-title"><Link className="pl-name" href={`/quan-tri/don-hang/${o.orderId}`}>{o.orderCode}</Link></td>
          <td data-label="Ngày đặt" className="tabnum">{formatDateTime(o.createdAt)}</td>
          <td data-label="Trạng thái"><StatusBadge status={o.status} label={ORDER_STATUS.find((s) => s.status === o.status)?.label ?? o.status} /></td>
          <td data-label="Tổng tiền" className="num"><Num money value={o.totalAmount} /></td>
        </tr>)}</tbody>
      </table>
    </div>
    {loaded.pages > 1 ? <Pager page={page} totalPages={loaded.pages} total={loaded.total} unit="đơn" busy={loading} onPage={setPage} /> : null}
  </>;
}
