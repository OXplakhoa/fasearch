"use client";

import { useEffect, useRef, useState } from "react";
import { AdminShellB } from "@/components/admin-b/admin-shell";
import { ConfirmDialog } from "@/components/admin-b/confirm-dialog";
import { PageHeader } from "@/components/admin-b/page-header";
import { Pager } from "@/components/admin-b/pagination";
import { useAdminIdentity } from "@/components/admin-b/admin-frame";
import { CameraScanButton } from "@/components/admin-b/camera-scan";
import { CardSkeleton } from "@/components/admin-b/skeleton";
import { MembershipTierLabel } from "@/components/ui/membership-tier";
import { PhoneInput } from "@/components/ui/phone-input";
import { useT } from "@/i18n/provider";
import { tierBreakdown } from "@/lib/tier-breakdown";
import { canonicalVoucherCode, validatePointsInput } from "@/lib/benefits";
import { discountLines, formatVndContract, validateCancelReason, validateCashTender, type PosDraft, type PosQuote, type PosReceipt } from "@/lib/commerce";
import type { Paged } from "@/lib/commerce-client";
import { CommerceError } from "@/lib/customer-commerce";
import { POS_LOOKUP_PHONE, sanitizePhoneInput } from "@/lib/phone-vn";
import {
  posCancel, posCreateDraft, posFindCustomer, posGetDraft, posListDrafts, posPay, posQuote, posSearchProducts,
  type PosCustomer, type PosDraftInput, type PosProduct,
} from "@/lib/pos-client";
import { getPosDraftRequest, forgetPosDraftRequest } from "./request-key";
import "./pos.css";

type Line = { maSku: number; ten: string; soLuong: number };
type Quoted = { quote: PosQuote; voucher: string | null; points: number };

function linesOf(draft: PosDraft): Line[] {
  return draft.items.map((item) => ({ maSku: item.maSku, ten: item.tenSp ?? `SKU ${item.maSku}`, soLuong: item.soLuong }));
}

function previewChange(tender: string, due: number): number | null {
  try { return validateCashTender(tender, due) - due; }
  catch { return null; }
}

export default function PosPage() {
  const t = useT();
  const identity = useAdminIdentity();
  const writable = Boolean(identity && !identity.isDemo);
  const [draft, setDraft] = useState<PosDraft | null>(null);
  const [drafts, setDrafts] = useState<Paged<PosDraft> | null>(null);
  const [page, setPage] = useState(0);
  const [listVersion, refreshList] = useState(0);
  const [listError, setListError] = useState("");
  const [q, setQ] = useState("");
  const [products, setProducts] = useState<PosProduct[] | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [editing, setEditing] = useState(false);
  const [phone, setPhone] = useState("");
  const [customer, setCustomer] = useState<PosCustomer | null>(null);
  const [quoted, setQuoted] = useState<Quoted | null>(null);
  const [voucher, setVoucher] = useState("");
  const [points, setPoints] = useState("");
  const [tender, setTender] = useState("");
  const [receipt, setReceipt] = useState<PosReceipt | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);

  const canChangeCart = writable && (!draft || editing);
  const quote = quoted?.quote;
  const benefitsChanged = quoted && (voucher.trim().toUpperCase() !== (quoted.voucher ?? "") || Number(points) !== quoted.points);
  const due = quote?.tongThanhToan;
  const quoteTier = tierBreakdown(quote, t).merchandise;
  const receiptTier = tierBreakdown(receipt, t).merchandise;
  const cashChange = due !== undefined && due > 0 ? previewChange(tender, due) : null;

  useEffect(() => {
    const controller = new AbortController();
    posListDrafts(page, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      if (page > 0 && !result.data.length) { setPage(Math.max(0, result.totalPages - 1)); return; }
      setDrafts(result);
      setListError("");
    }).catch((failure: unknown) => {
      if (!controller.signal.aborted) setListError(failure instanceof Error ? failure.message : "Không tải được nháp POS.");
    });
    return () => controller.abort();
  }, [page, listVersion]);

  function reloadDrafts() { refreshList((version) => version + 1); }

  function clearQuote() {
    setQuoted(null);
    setTender("");
  }

  function loadDraft(next: PosDraft | null) {
    setDraft(next);
    setLines(next ? linesOf(next) : []);
    setEditing(false);
    setVoucher("");
    setPoints("");
    clearQuote();
    setPhone(sanitizePhoneInput(next?.customerPhone ?? "", "pos-lookup"));
    setCustomer(next?.maKh && next.customerPhone
      ? { maKh: next.maKh, hoTen: next.customerName ?? "", sdt: next.customerPhone } : null);
  }

  async function run(action: () => Promise<void>, fallback: string) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try { await action(); }
    catch (failure) {
      if (failure instanceof CommerceError && (failure.status === 404 || failure.status === 409)) reloadDrafts();
      setError(failure instanceof Error ? failure.message : fallback);
    }
    finally { pending.current = false; setBusy(false); }
  }

  function search(term = q) {
    void run(async () => { setProducts((await posSearchProducts(term.trim())).data); }, "Tìm hàng thất bại.");
  }

  function addProduct(product: PosProduct) {
    setReceipt(null);
    setLines((current) => current.some((line) => line.maSku === product.maSku)
      ? current.map((line) => line.maSku === product.maSku ? { ...line, soLuong: Math.min(999, line.soLuong + 1) } : line)
      : [...current, { maSku: product.maSku, ten: product.tenSp, soLuong: 1 }]);
    clearQuote();
  }

  function changePhone(value: string) {
    setPhone(value);
    if (customer && value !== sanitizePhoneInput(customer.sdt, "pos-lookup")) {
      setCustomer(null);
      setPoints("");
      clearQuote();
    }
  }

  function lookupCustomer() {
    void run(async () => {
      const result = await posFindCustomer(phone);
      if (!result) { setError("Không tìm thấy khách theo số điện thoại này."); return; }
      setCustomer(result);
      setPhone(result.sdt);
      setPoints("");
      clearQuote();
    }, "Tìm khách thất bại.");
  }

  function saveAndQuote() {
    if (!writable || !identity || lines.some((line) => line.soLuong < 1)) return;
    void run(async () => {
      const code = voucher.trim() ? canonicalVoucherCode(voucher) : null;
      const amount = validatePointsInput(points, customer?.diemTichLuy ?? Number.MAX_SAFE_INTEGER);
      let active = draft;
      clearQuote();
      if (!active || editing) {
        const input: PosDraftInput = {
          customerPhone: customer?.sdt,
          replacesDraftId: editing ? draft?.maDonHang : undefined,
          items: lines.map(({ maSku, soLuong }) => ({ maSku, soLuong })),
        };
        const request = await getPosDraftRequest(identity.id, input);
        active = await posCreateDraft(input, request.key);
        forgetPosDraftRequest(request);
        reloadDrafts();
        if (active.trangThai !== "DRAFT") throw new Error("Nháp POS đã đóng hoặc hết hạn.");
        setDraft(active);
        setEditing(false);
      }
      const next = await posQuote(active.maDonHang, { voucherCode: code, diemSuDung: amount });
      setQuoted({ quote: next, voucher: code, points: amount });
    }, "Không lấy được báo giá POS.");
  }

  function pay() {
    if (!writable || !draft || !quoted || benefitsChanged) return;
    void run(async () => {
      const amountPaid = quoted.quote.tongThanhToan === 0 ? 0 : validateCashTender(tender, quoted.quote.tongThanhToan);
      try {
        const paid = await posPay(draft.maDonHang, {
          amountPaid, quoteFingerprint: quoted.quote.quoteFingerprint, voucherCode: quoted.voucher, redeemedPoints: quoted.points,
        });
        setReceipt(paid);
        loadDraft(null);
        reloadDrafts();
      } catch (failure) {
        if (failure instanceof CommerceError && failure.code === "4107") clearQuote();
        throw failure;
      }
    }, "Thu tiền thất bại.");
  }

  function cancelDraft() {
    if (!writable || !draft) return;
    void run(async () => {
      validateCancelReason(reason);
      await posCancel(draft.maDonHang, reason.trim());
      setCancelling(false);
      loadDraft(null);
      reloadDrafts();
    }, "Hủy nháp thất bại.");
  }

  function resume(id: number) {
    void run(async () => {
      loadDraft(await posGetDraft(id));
      setReceipt(null);
    }, "Không mở được nháp POS.");
  }

  const title = t("Bán tại quầy");
  return (
    <AdminShellB title={title}>
      <div className="pos-screen">
        <PageHeader title={title} actions={lines.length ? <a className="secondary pos-cart-jump" href="#pos-cart">{t("Giỏ tại quầy")}</a> : null} />
        {error && !cancelling ? <p className="catalog-error" role="alert">{t.text(error)}</p> : null}
        <div className="pos-grid">
          <div className="pos-column">
            <section className="form-card">
              <h2>{t("Tìm hàng POS")}</h2>
              <form role="search" className="pos-row" onSubmit={(event) => { event.preventDefault(); search(); }}>
                <input className="catalog-input pos-grow" aria-label={t("Mã vạch, SKU hoặc tên sản phẩm")} placeholder={t("Mã vạch, SKU hoặc tên sản phẩm")}
                  value={q} onChange={(event) => setQ(event.target.value)} maxLength={100} />
                <CameraScanButton disabled={busy} onCode={(code) => { setQ(code); search(code); }} />
                <button className="secondary" disabled={busy || !q.trim()}>{t("Tìm")}</button>
              </form>
              {products?.length === 0 ? <p className="meta" role="status">{t("Không tìm thấy sản phẩm.")}</p> : null}
              {products?.map((product) => (
                <div className="pos-item" key={product.maSku}>
                  <div className="pos-grow">
                    <strong>{product.tenSp}</strong>
                    <p className="meta">{[`SKU ${product.maSku}`, product.mauSac, product.kichCo].filter(Boolean).join(" · ")}</p>
                    <p className="meta">{formatVndContract(product.donGia)}{product.soLuongKhaDung != null ? ` · ${t("Có sẵn {0}", [product.soLuongKhaDung])}` : ""}</p>
                  </div>
                  {canChangeCart ? <button className="secondary" type="button" disabled={busy || product.soLuongKhaDung === 0} onClick={() => addProduct(product)}>{t("Thêm")}</button> : null}
                </div>
              ))}
            </section>

            {writable ? <section className="form-card">
              <h2>{t("Khách hàng")}</h2>
              {canChangeCart ? <form className="pos-row" onSubmit={(event) => { event.preventDefault(); lookupCustomer(); }}>
                <PhoneInput format="pos-lookup" className="catalog-input pos-grow" aria-label={t("Số điện thoại")} placeholder={t("Số điện thoại")} value={phone}
                  onValueChange={changePhone} />
                <button className="secondary" disabled={busy || !POS_LOOKUP_PHONE.test(phone)}>{t("Tìm khách")}</button>
                {customer ? <button type="button" className="secondary" disabled={busy} onClick={() => { setCustomer(null); setPhone(""); setPoints(""); clearQuote(); }}>{t("Chọn khách lẻ")}</button> : null}
              </form> : null}
              <p className="meta">{customer ? `${customer.hoTen} · ${customer.sdt}` : t("Khách lẻ")}</p>
              {customer?.diemTichLuy != null || quote?.availablePoints != null ? (
                <p className="meta">{t("Điểm khả dụng {0}", [(quote?.availablePoints ?? customer?.diemTichLuy)?.toLocaleString(t.locale)])}{customer?.tenHang ? <> · <MembershipTierLabel name={customer.tenHang} /></> : null}</p>
              ) : null}
            </section> : null}

            <section className="form-card">
              <h2>{t("Nháp POS")}</h2>
              {listError ? <div className="pos-row"><p className="catalog-error" role="alert">{t.text(listError)}</p><button type="button" className="secondary" onClick={reloadDrafts}>{t("Thử lại")}</button></div> : null}
              {!drafts && !listError ? <CardSkeleton height={54} /> : null}
              {drafts?.data.length === 0 ? <p className="meta">{t("Chưa có nháp POS.")}</p> : null}
              {drafts?.data.map((item) => (
                <div className="pos-item" key={item.maDonHang}>
                  <strong className="pos-grow">#{item.maDonHang} <small className="meta">{t("{0} dòng hàng", [item.items.length])}</small></strong>
                  <button className="secondary" type="button" disabled={busy || editing || (!draft && lines.length > 0) || draft?.maDonHang === item.maDonHang}
                    onClick={() => resume(item.maDonHang)}>{t("Mở nháp")}</button>
                </div>
              ))}
              {drafts && drafts.totalPages > 1 ? <Pager page={drafts.page} totalPages={drafts.totalPages} total={drafts.totalElements} unit={t("nháp")} onPage={setPage} busy={busy || page !== drafts.page} /> : null}
            </section>
          </div>

          <div className="pos-column">
            <section className="form-card" id="pos-cart" tabIndex={-1}>
              <h2>{t("Giỏ tại quầy")}{draft ? ` #${draft.maDonHang}` : ""}</h2>
              {!lines.length ? <p className="meta">{t("Giỏ trống")}</p> : null}
              {lines.map((line) => {
                const price = quote?.items.find((item) => item.skuId === line.maSku);
                return (
                  <div className="pos-item" key={line.maSku}>
                    <div className="pos-grow">
                      <strong>{line.ten}</strong>
                      <p className="meta">SKU {line.maSku} · {t("SL {0}", [line.soLuong])}</p>
                      {price ? <p className="pos-price">
                        {price.originalUnitPrice != null && price.originalUnitPrice > price.unitPrice ? <del>{formatVndContract(price.originalUnitPrice)}</del> : null}
                        <strong>{formatVndContract(price.unitPrice)}</strong>
                      </p> : null}
                    </div>
                    {canChangeCart ? <>
                      <input className="catalog-input pos-qty" type="number" inputMode="numeric" min={1} max={999} value={line.soLuong || ""}
                        aria-label={t("Số lượng SKU {0}", [line.maSku])} disabled={busy}
                        onChange={(event) => { const qty = Math.min(999, Math.max(0, Math.trunc(Number(event.target.value)))); setLines((current) => current.map((item) => item.maSku === line.maSku ? { ...item, soLuong: qty } : item)); clearQuote(); }} />
                      <button type="button" className="secondary" disabled={busy} onClick={() => { setLines((current) => current.filter((item) => item.maSku !== line.maSku)); clearQuote(); }}>{t("Xóa")}</button>
                    </> : null}
                  </div>
                );
              })}
              {writable ? <>
                <div className="pos-row">
                  {draft && !editing ? <>
                    <button type="button" className="secondary" disabled={busy} onClick={() => { setEditing(true); clearQuote(); }}>{t("Sửa nháp")}</button>
                    <button type="button" className="secondary" disabled={busy} onClick={() => { setReason(""); setError(""); setCancelling(true); }}>{t("Hủy nháp")}</button>
                  </> : editing || lines.length ? <button type="button" className="secondary" disabled={busy} onClick={() => loadDraft(draft)}>{t("Bỏ thay đổi")}</button> : null}
                </div>
                <div className="pos-fields">
                  <label className="catalog-field"><span>{t("Mã voucher")}</span><input className="catalog-input" maxLength={32} value={voucher} disabled={busy} onChange={(event) => setVoucher(event.target.value)} /></label>
                  {customer ? <label className="catalog-field"><span>{t("Điểm sử dụng")}</span><input className="catalog-input" inputMode="numeric" value={points} disabled={busy} onChange={(event) => setPoints(event.target.value)} /></label> : null}
                </div>
                <button className="secondary" type="button" disabled={busy || !lines.length || lines.some((line) => line.soLuong < 1)} onClick={saveAndQuote}>
                  {editing ? t("Thay nháp và báo giá") : t("Lấy báo giá")}
                </button>
                {quote ? <>
                  <dl className="pos-totals">
                    <div><dt>{t("Tạm tính")}</dt><dd>{formatVndContract(quote.tongTienHang)}</dd></div>
                    {quoteTier ? <div><dt>{quoteTier.label}</dt><dd>−{formatVndContract(quoteTier.amount)}</dd></div> : null}
                    {quote.giamVoucher > 0 ? <div><dt>{t("Giảm voucher")}</dt><dd>−{formatVndContract(quote.giamVoucher)}</dd></div> : null}
                    {quote.giamDiem > 0 ? <div><dt>{t("Giảm từ điểm")}</dt><dd>−{formatVndContract(quote.giamDiem)}</dd></div> : null}
                    <div className="pos-due"><dt>{t("Phải thu")}</dt><dd>{formatVndContract(quote.tongThanhToan)}</dd></div>
                  </dl>
                  <form className="pos-row pos-payment" onSubmit={(event) => { event.preventDefault(); pay(); }}>
                    {due === 0 ? null : <label className="catalog-field pos-grow"><span>{t("Tiền khách đưa")}</span><input className="catalog-input" inputMode="numeric" value={tender} disabled={busy} onChange={(event) => setTender(event.target.value)} /></label>}
                    <button className="primary" disabled={busy || Boolean(benefitsChanged)}>{due === 0 ? t("Ghi nhận đơn 0 đ") : t("Thu tiền mặt")}</button>
                  </form>
                  {cashChange !== null ? <p className="meta pos-change" role="status">{t("Tiền thối {0}", [formatVndContract(cashChange)])}</p> : null}
                </> : null}
              </> : null}
            </section>

            {receipt ? <section className="form-card pos-receipt">
              <h2>{t("Hóa đơn POS")} #{receipt.maHoaDon}</h2>
              <p className="meta">{t("Đơn #{0}", [receipt.maDonHang])}</p>
              {receipt.items?.map((line) => <div className="pos-item" key={line.maSku}>
                <div className="pos-grow"><strong>{line.tenSpSnapshot}</strong><p className="meta">SKU {line.maSku} · {t("SL {0}", [line.soLuong])}</p></div>
                <strong>{formatVndContract(line.tongDong)}</strong>
              </div>)}
              <dl className="pos-totals">
                {receiptTier ? <div><dt>{receiptTier.label}</dt><dd>−{formatVndContract(receiptTier.amount)}</dd></div> : null}
                {discountLines({ ...receipt, giamGia: receipt.giamGia - (receipt.tierDiscount ?? 0) }).map((line) => <div key={line.label}><dt>{t.text(line.label)}</dt><dd>{line.amount === null ? "—" : `−${formatVndContract(line.amount)}`}</dd></div>)}
                <div className="pos-due"><dt>{t("Đã thu tiền mặt")}</dt><dd>{formatVndContract(receipt.tongThanhToan)}</dd></div>
                <div><dt>{t("Tiền thối")}</dt><dd>{formatVndContract(receipt.tienThua)}</dd></div>
              </dl>
              {receipt.earnedPoints !== null ? <p className="meta">{t("Điểm tích lũy {0}", [receipt.earnedPoints.toLocaleString(t.locale)])}</p> : null}
              <button className="secondary" type="button" onClick={() => window.print()}>{t("In hóa đơn")}</button>
            </section> : null}
          </div>
        </div>
      </div>
      <ConfirmDialog open={cancelling} title={t("Hủy nháp POS?")} confirmLabel={t("Hủy nháp")} tone="danger" busy={busy} error={t.text(error)}
        onConfirm={cancelDraft} onClose={() => { setCancelling(false); setError(""); }}>
        <label className="catalog-field"><span>{t("Lý do hủy")}</span><textarea className="catalog-input" maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} /></label>
      </ConfirmDialog>
    </AdminShellB>
  );
}
