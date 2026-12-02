"use client";

import { useEffect, useState } from "react";
import { Pager } from "@/components/admin-b/pagination";
import { StatusBadge } from "@/components/admin-b/status-badge";
import { useT } from "@/i18n/provider";
import { changeCodeStatus, fetchCampaignCodes, type CodeReason, type PromotionCode } from "@/lib/promotions-client";

const reasons = {
  ISSUED_IN_ERROR: "Phát hành nhầm",
  MISUSE: "Sử dụng sai",
  POLICY_CHANGE: "Đổi chính sách",
  RESOLVED: "Đã xử lý",
} as const satisfies Record<CodeReason, string>;

export function CampaignCodes({ campaignId, canManage, refresh }: { campaignId: number; canManage: boolean; refresh: number }) {
  const t = useT();
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [reload, setReload] = useState(0);
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchCampaignCodes>> | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [selected, setSelected] = useState<PromotionCode | null>(null);
  const [reason, setReason] = useState<CodeReason>("POLICY_CHANGE");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetchCampaignCodes(campaignId, page, query, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setLoadFailed(false);
      setData(result);
    }).catch(() => { if (!controller.signal.aborted) setLoadFailed(true); });
    return () => controller.abort();
  }, [campaignId, page, query, refresh, reload]);

  async function saveStatus() {
    if (!selected || busy || !canManage) return;
    setBusy(true);
    setError("");
    try {
      const updated = await changeCodeStatus(campaignId, selected, reason);
      setData((current) => current && { ...current, rows: current.rows.map((code) => code.maVoucher === updated.maVoucher ? updated : code) });
      setSelected(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("Không cập nhật được mã."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <form className="l3-code-row" onSubmit={(event) => {
        event.preventDefault();
        setPage(0);
        setQuery(input.trim());
        setReload((value) => value + 1);
      }}>
        <div className="catalog-field">
          <label htmlFor="ct-search-code">{t("Tìm mã Voucher")}</label>
          <input id="ct-search-code" className="catalog-input" maxLength={50} placeholder={t("Tìm mã Voucher")} value={input} onChange={(event) => setInput(event.target.value)} />
        </div>
        <button className="secondary" type="submit" disabled={busy}>{t("Tìm")}</button>
      </form>
      {loadFailed ? <p role="alert">{t("Không tải được mã Voucher.")} <button className="text-link" type="button" onClick={() => setReload((value) => value + 1)}>Thử lại</button></p> : null}
      {!data && !loadFailed ? <p role="status">Đang tải…</p> : null}
      {data?.rows.length === 0 ? <div className="order-empty">{t("Không tìm thấy mã Voucher.")}</div> : null}
      {data && data.rows.length > 0 ? (
        <div className="table-scroll sticky-head table-cards" tabIndex={0} aria-label={t("Mã Voucher")}>
          <table className="review-orders-table l3-table">
            <thead><tr><th>Voucher</th><th>Trạng thái</th><th className="num">Đã dùng</th><th className="num">Đang giữ</th><th className="num">Phát hành</th>{canManage ? <th><span className="sr-only">Thao tác</span></th> : null}</tr></thead>
            <tbody>{data.rows.map((code) => {
              const active = code.trangThai === "ACTIVE";
              const exhausted = code.soLuongPhatHanh !== null && code.daSuDung + code.soLuongGiuCho >= code.soLuongPhatHanh;
              const action = t(active ? "Tắt mã" : "Bật mã");
              return <tr key={code.maVoucher}>
                <td data-label="Voucher" className="cell-title"><code className="l3-code">{code.maCode}</code></td>
                <td data-label="Trạng thái"><StatusBadge status="CODE" tone={active && !exhausted ? "green" : "amber"}
                  label={t(!active ? "Đã tắt" : exhausted ? "Hết lượt" : "Đã bật")} /></td>
                <td data-label="Đã dùng" className="num">{code.daSuDung}</td>
                <td data-label="Đang giữ" className="num">{code.soLuongGiuCho}</td>
                <td data-label="Phát hành" className="num">{code.soLuongPhatHanh ?? "∞"}</td>
                {canManage ? <td data-label=""><button type="button" className="secondary btn-sm" disabled={busy} aria-label={`${action} ${code.maCode}`}
                  onClick={() => { setSelected(code); setReason(active ? "POLICY_CHANGE" : "RESOLVED"); setError(""); }}>{action}</button></td> : null}
              </tr>;
            })}</tbody>
          </table>
        </div>
      ) : null}
      {data && data.pages > 1 ? <Pager page={page} totalPages={data.pages} total={data.total} unit="Voucher" onPage={setPage} busy={busy} /> : null}
      {canManage && selected ? <form className="l3-code-row" onSubmit={(event) => { event.preventDefault(); void saveStatus(); }}>
        <div className="catalog-field">
          <label htmlFor="ct-code-reason">{t("Lý do")} · {selected.maCode}</label>
          <select id="ct-code-reason" className="catalog-input" value={reason} disabled={busy}
            onChange={(event) => {
              const value = Object.keys(reasons).find((key): key is CodeReason => key === event.target.value);
              if (value) setReason(value);
            }}>
            {Object.entries(reasons).map(([value, label]) => <option value={value} key={value}>{t(label)}</option>)}
          </select>
        </div>
        <button className="primary" type="submit" disabled={busy}>{t(selected.trangThai === "ACTIVE" ? "Tắt mã" : "Bật mã")}</button>
        <button className="secondary" type="button" disabled={busy} onClick={() => setSelected(null)}>Hủy</button>
        {error ? <p className="catalog-error" role="alert">{error}</p> : null}
      </form> : null}
    </>
  );
}
