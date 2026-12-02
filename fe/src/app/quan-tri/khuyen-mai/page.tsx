"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AdminShellB } from "@/components/admin-b/admin-shell";
import { AdminModal } from "@/components/admin-b/modal";
import { InfoHint } from "@/components/admin-b/info-hint";
import { PageHeader } from "@/components/admin-b/page-header";
import { TableSkeleton } from "@/components/admin-b/skeleton";
import { StatusBadge, type Tone } from "@/components/admin-b/status-badge";
import { useToast } from "@/components/admin-b/toast";
import { useAdminCan, useIsDemo } from "@/components/admin-b/use-admin-role";
import { Pager } from "@/components/admin-b/pagination";
import { formatDateTime, formatNumber } from "@/lib/admin-format";
import { addCampaignCode, createCampaign, fetchCampaign, fetchCampaigns, updateCampaign, type Campaign, type VoucherRules } from "@/lib/promotions-client";
import { useT } from "@/i18n/provider";
import { CampaignCodes } from "./campaign-codes";
import { benefitErrorMessage } from "@/lib/benefits";

type ListState =
  | { kind: "loading" }
  | { kind: "ready"; rows: Campaign[]; total: number }
  | { kind: "error"; message: string; status: number };

type StateTone = Tone;

/** dd/MM/yyyy HH:mm, không microsecond, không hậu tố múi giờ. */
const fmtDateTime = formatDateTime;
function wireDateTime(value: string): string { return value.length === 16 ? `${value}:00` : value; }
function wireTime(value: string): number { return Date.parse(`${wireDateTime(value)}+07:00`); }
/** dd/mm/yyyy hh:mm → the wire value the BE expects; null when not parseable. */
function inputToWire(value: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const day = Number(m[1]), month = Number(m[2]), year = Number(m[3]), hour = Number(m[4]), minute = Number(m[5]);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) return null;
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
  return `${m[3]}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00`;
}
function inputTime(value: string): number { const wire = inputToWire(value); return wire ? Date.parse(`${wire}+07:00`) : NaN; }
function parseSpIds(raw: string): number[] | undefined {
  const ids = raw.split(/[,\s]+/).map((s) => s.trim()).filter(Boolean).map(Number);
  if (ids.some((n) => !Number.isSafeInteger(n) || n <= 0)) return undefined;
  return ids;
}

function clockNow(): number { return Date.now(); }

function discountLabel(c: Pick<Campaign, "loaiGiam" | "giaTriGiam">): string {
  if (c.loaiGiam === "FREE_SHIP") return "Miễn phí giao hàng";
  if (c.loaiGiam === "PHAN_TRAM") return `${c.giaTriGiam}%`;
  return `${formatNumber(c.giaTriGiam)} VND`;
}

/** Hiệu lực thật tại thời điểm xem, chỉ tính từ ngày bắt đầu/kết thúc đã có. */
function campaignPhase(c: Pick<Campaign, "ngayBatDau" | "ngayKetThuc">, now: number): "upcoming" | "running" | "ended" {
  const start = wireTime(c.ngayBatDau);
  const end = wireTime(c.ngayKetThuc);
  if (Number.isFinite(end) && now > end) return "ended";
  if (Number.isFinite(start) && now < start) return "upcoming";
  return "running";
}
function effectiveStatus(c: Campaign, now: number): { label: string; tone: StateTone } {
  const phase = campaignPhase(c, now);
  if (phase === "ended") return { label: "Đã kết thúc", tone: "gray" };
  if (phase === "upcoming") return { label: "Chưa bắt đầu", tone: "blue" };
  if (c.trangThai === "TAM_DUNG") return { label: "Tạm dừng", tone: "amber" };
  return { label: "Đang chạy", tone: "green" };
}

type FormValues = { tenCtkm: string; loaiGiam: string; giaTriGiam: string; ngayBatDau: string; ngayKetThuc: string; maSpApDung: string; dieuKienApDung: string; minimumSubtotal: string; maximumDiscount: string; customerUseLimit: string; excludeSaleItems: boolean };
const EMPTY_FORM: FormValues = { tenCtkm: "", loaiGiam: "PHAN_TRAM", giaTriGiam: "", ngayBatDau: "", ngayKetThuc: "", maSpApDung: "", dieuKienApDung: "", minimumSubtotal: "", maximumDiscount: "", customerUseLimit: "", excludeSaleItems: false };

function parseRules(form: FormValues): VoucherRules | null {
  const minimum = form.minimumSubtotal.trim();
  const maximum = form.loaiGiam === "FREE_SHIP" ? "" : form.maximumDiscount.trim();
  const limit = form.customerUseLimit.trim();
  const validMoney = (value: string) => value === "" || (/^\d{1,13}(?:\.\d{1,2})?$/.test(value) && Number(value) > 0);
  if (!validMoney(minimum) || !validMoney(maximum) || (limit !== "" && (!/^\d{1,10}$/.test(limit) || Number(limit) < 1 || Number(limit) > 2_147_483_647))) return null;
  return { minimumSubtotal: minimum ? Number(minimum) : null, maximumDiscount: maximum ? Number(maximum) : null,
    customerUseLimit: limit ? Number(limit) : null, excludeSaleItems: form.excludeSaleItems };
}

function valueHint(loai: string): string {
  return loai === "PHAN_TRAM" ? "Phần trăm giảm trên giá trị đơn, tối đa 100%." : loai === "SO_TIEN" ? "Số tiền giảm cố định cho mỗi đơn, đơn vị VND." : "Miễn phí giao hàng cho đơn áp dụng; không cần nhập giá trị.";
}

/** Same fields for create and edit: name, discount and the two dates share one row. */
function CampaignFields({ prefix, form, setForm }: { prefix: string; form: FormValues; setForm: (next: FormValues) => void }) {
  const t = useT();
  return (
    <>
      <div className="catalog-field">
        <label htmlFor={`${prefix}-name`}>Tên chương trình *</label>
        <input id={`${prefix}-name`} className="catalog-input" value={form.tenCtkm} onChange={(e) => setForm({ ...form, tenCtkm: e.target.value })} />
      </div>
      <div className="l3-grid4">
        <div className="catalog-field">
          <label htmlFor={`${prefix}-type`}>Loại giảm</label>
          <select id={`${prefix}-type`} className="catalog-input" value={form.loaiGiam} onChange={(e) => setForm({ ...form, loaiGiam: e.target.value })}>
            <option value="PHAN_TRAM">% theo đơn</option>
            <option value="SO_TIEN">Tiền cố định</option>
            <option value="FREE_SHIP">Miễn phí giao hàng</option>
          </select>
        </div>
        <div className="catalog-field">
          <label htmlFor={`${prefix}-value`}>Giá trị * <InfoHint label="Giải thích giá trị">{valueHint(form.loaiGiam)}</InfoHint></label>
          <input id={`${prefix}-value`} className="catalog-input" disabled={form.loaiGiam === "FREE_SHIP"} value={form.loaiGiam === "FREE_SHIP" ? "Miễn phí giao hàng" : form.giaTriGiam} onChange={(e) => setForm({ ...form, giaTriGiam: e.target.value })} placeholder="Ví dụ: 10" inputMode="decimal" />
        </div>
        <div className="catalog-field">
          <label htmlFor={`${prefix}-start`}>Bắt đầu *</label>
          <input id={`${prefix}-start`} className="catalog-input" type="text" inputMode="numeric" placeholder="dd/mm/yyyy hh:mm" value={form.ngayBatDau} onChange={(e) => setForm({ ...form, ngayBatDau: e.target.value })} />
        </div>
        <div className="catalog-field">
          <label htmlFor={`${prefix}-end`}>Kết thúc * <InfoHint label="Giải thích thời gian">Giờ Việt Nam, nhập dạng ngày/tháng/năm giờ:phút. Sau thời điểm kết thúc, chương trình hiển thị “Đã kết thúc”.</InfoHint></label>
          <input id={`${prefix}-end`} className="catalog-input" type="text" inputMode="numeric" placeholder="dd/mm/yyyy hh:mm" value={form.ngayKetThuc} onChange={(e) => setForm({ ...form, ngayKetThuc: e.target.value })} />
        </div>
      </div>
      <div className="catalog-field">
        <label htmlFor={`${prefix}-condition`}>{t("Mô tả hiển thị")}</label>
        <input id={`${prefix}-condition`} className="catalog-input" value={form.dieuKienApDung} onChange={(e) => setForm({ ...form, dieuKienApDung: e.target.value })} maxLength={1000} />
      </div>
      <div className="l3-grid4">
        <div className="catalog-field">
          <label htmlFor={`${prefix}-minimum`}>{t("Tiền hàng áp dụng tối thiểu (₫)")}</label>
          <input id={`${prefix}-minimum`} className="catalog-input" inputMode="decimal" value={form.minimumSubtotal} onChange={(e) => setForm({ ...form, minimumSubtotal: e.target.value })} />
        </div>
        {form.loaiGiam !== "FREE_SHIP" ? <div className="catalog-field">
          <label htmlFor={`${prefix}-maximum`}>{t("Mức giảm tối đa (₫)")}</label>
          <input id={`${prefix}-maximum`} className="catalog-input" inputMode="decimal" value={form.maximumDiscount} onChange={(e) => setForm({ ...form, maximumDiscount: e.target.value })} />
        </div> : null}
        <div className="catalog-field">
          <label htmlFor={`${prefix}-limit`}>{t("Lượt dùng mỗi khách")}</label>
          <input id={`${prefix}-limit`} className="catalog-input" inputMode="numeric" value={form.customerUseLimit} onChange={(e) => setForm({ ...form, customerUseLimit: e.target.value })} />
        </div>
      </div>
      <label><input type="checkbox" checked={form.excludeSaleItems} onChange={(e) => setForm({ ...form, excludeSaleItems: e.target.checked })} /> {t("Loại trừ sản phẩm đang sale")}</label>
      <div className="catalog-field">
        <label htmlFor={`${prefix}-products`}>Mã sản phẩm áp dụng <InfoHint label="Giải thích phạm vi">Danh sách mã sản phẩm (số), cách nhau bởi dấu phẩy. Để trống nghĩa là áp dụng cho tất cả sản phẩm.</InfoHint></label>
        <input id={`${prefix}-products`} className="catalog-input" value={form.maSpApDung} onChange={(e) => setForm({ ...form, maSpApDung: e.target.value })} placeholder="Ví dụ: 101, 102 — để trống là mọi sản phẩm" />
      </div>
    </>
  );
}

export default function CampaignsPage() {
  const toast = useToast();
  const t = useT();
  const can = useAdminCan();
  const demo = useIsDemo();
  const canManagePromo = can("PROMOTION_MANAGE") && !demo;
  const [loai, setLoai] = useState("");
  const [trangThai, setTrangThai] = useState("");
  const [page, setPage] = useState(0);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [list, setList] = useState<ListState>({ kind: "loading" });
  const [openId, setOpenId] = useState<number | null>(null);
  const [detail, setDetail] = useState<Campaign | null>(null);
  const [detailError, setDetailError] = useState("");
  const [tab, setTab] = useState<"info" | "codes">("info");
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState<FormValues>(EMPTY_FORM);
  const [formIssue, setFormIssue] = useState("");
  const [issue, setIssue] = useState("");
  const [codeForm, setCodeForm] = useState({ maCode: "", soLuong: "" });
  const [createdCode, setCreatedCode] = useState("");
  const [codeRevision, refreshCodes] = useState(0);
  const [createdNotice, setCreatedNotice] = useState<{ maKm: number; ten: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [editBusy, setEditBusy] = useState(false);
  const [now, setNow] = useState(() => clockNow());
  const errorRef = useRef<HTMLDivElement>(null);
  const searchTimer = useRef<number | null>(null);
  // Request guards: only the newest list response, and only the detail of the campaign currently open, may land.
  const listSeq = useRef(0);
  const detailSeq = useRef(0);
  const size = 10;

  const load = useCallback(async () => {
    const seq = ++listSeq.current;
    setList({ kind: "loading" });
    try {
      const qs = new URLSearchParams({ page: String(page), size: String(size) });
      if (loai) qs.set("loai", loai);
      if (trangThai) qs.set("hieuLuc", trangThai);
      if (search) qs.set("q", search);
      const pg = await fetchCampaigns(qs.toString());
      if (seq !== listSeq.current) return;
      setList({ kind: "ready", rows: pg.data, total: pg.totalElements });
      setNow(clockNow());
    } catch (e) {
      if (seq !== listSeq.current) return;
      const st = (e as { status?: number })?.status ?? 0;
      setList({ kind: "error", message: benefitErrorMessage(st, null, e instanceof Error ? e.message : "Không tải được chương trình."), status: st });
      setTimeout(() => errorRef.current?.focus(), 0);
    }
  }, [loai, trangThai, page, search]);

  useEffect(() => {
    void Promise.resolve().then(() => load());
  }, [load]);

  function onSearchType(value: string) {
    setSearchInput(value);
    if (searchTimer.current) window.clearTimeout(searchTimer.current);
    searchTimer.current = window.setTimeout(() => { setPage(0); setSearch(value.trim()); }, 350);
  }
  function resetFilters() {
    if (searchTimer.current) window.clearTimeout(searchTimer.current);
    setSearchInput(""); setSearch(""); setLoai(""); setTrangThai(""); setPage(0);
  }
  const filtersActive = Boolean(searchInput || loai || trangThai);

  async function open(id: number, nextTab: "info" | "codes" = "info") {
    if (createdNotice && id !== createdNotice.maKm) setCreatedNotice(null);
    const seq = ++detailSeq.current;
    setOpenId(id);
    setTab(nextTab);
    setDetail(null);
    setDetailError("");
    setIssue("");
    try {
      const fetched = await fetchCampaign(id);
      if (seq !== detailSeq.current) return;
      setDetail(fetched);
      setNow(clockNow());
    } catch (e) {
      if (seq !== detailSeq.current) return;
      const st = (e as { status?: number })?.status ?? 0;
      setDetailError(benefitErrorMessage(st, null, "Không tải được chi tiết."));
    }
  }
  function closeDetail() {
    if (busy || editBusy) return;
    detailSeq.current++;
    setOpenId(null); setDetail(null); setCreatedCode(""); setIssue(""); setDetailError("");
  }

  async function submitCreate() {
    const tenCtkm = form.tenCtkm.trim();
    if (!tenCtkm) {
      setFormIssue("Nhập tên chương trình.");
      return;
    }
    const giaTriGiam = form.loaiGiam === "FREE_SHIP" ? 1 : Number(form.giaTriGiam);
    if (!Number.isFinite(giaTriGiam) || giaTriGiam <= 0) {
      setFormIssue("Giá trị giảm phải là số dương.");
      return;
    }
    if (form.loaiGiam === "PHAN_TRAM" && giaTriGiam > 100) {
      setFormIssue("Giảm theo % không vượt quá 100.");
      return;
    }
    if (!form.ngayBatDau || !form.ngayKetThuc || !Number.isFinite(inputTime(form.ngayBatDau)) || !Number.isFinite(inputTime(form.ngayKetThuc)) || inputTime(form.ngayBatDau) >= inputTime(form.ngayKetThuc)) {
      setFormIssue("Ngày bắt đầu phải trước ngày kết thúc.");
      return;
    }
    const maSpApDung = parseSpIds(form.maSpApDung);
    if (form.maSpApDung.trim() && maSpApDung === undefined) {
      setFormIssue("Mã sản phẩm áp dụng: danh sách số, cách nhau bởi dấu phẩy (để trống = tất cả).");
      return;
    }
    const rules = parseRules(form);
    if (!rules) { setFormIssue(t("Kiểm tra các giới hạn Voucher.")); return; }
    setFormIssue("");
    setBusy(true);
    try {
      const created = await createCampaign({
        tenCtkm, loaiGiam: form.loaiGiam as Campaign["loaiGiam"], giaTriGiam, rules,
        ngayBatDau: inputToWire(form.ngayBatDau) ?? form.ngayBatDau,
        ngayKetThuc: inputToWire(form.ngayKetThuc) ?? form.ngayKetThuc,
        ...(form.dieuKienApDung.trim() ? { dieuKienApDung: form.dieuKienApDung.trim() } : {}),
        ...(maSpApDung !== undefined ? { maSpApDung } : {}),
      });
      detailSeq.current++;
      setCreating(false);
      setForm(EMPTY_FORM);
      setCreatedNotice({ maKm: created.maKm, ten: created.tenCtkm });
      setOpenId(created.maKm);
      setTab("info");
      setDetailError("");
      setIssue("");
      setDetail(created);
      toast.success(`Đã tạo chương trình “${created.tenCtkm}”.`);
      load();
    } catch (e) {
      const st = (e as { status?: number })?.status ?? 0;
      setFormIssue(benefitErrorMessage(st, null, e instanceof Error ? e.message : "Tạo thất bại."));
    } finally {
      setBusy(false);
    }
  }

  async function activateCreated() {
    if (!detail || !createdNotice || busy) return;
    if (detail.maKm !== createdNotice.maKm) return;
    if (detail.trangThai !== "TAM_DUNG") {
      setCreatedNotice(null);
      return;
    }
    const seq = detailSeq.current;
    setBusy(true);
    setIssue("");
    try {
      const updated = await updateCampaign(detail.maKm, { phienBan: detail.phienBan, trangThai: "HOAT_DONG" });
      if (seq === detailSeq.current) setDetail(updated);
      setCreatedNotice(null);
      toast.success("Chương trình đã chạy.");
      load();
    } catch (e) {
      const st = (e as { status?: number })?.status ?? 0;
      setIssue(st === 409
        ? "Chương trình đã thay đổi ở phiên khác. Tải lại chi tiết rồi làm tiếp."
        : benefitErrorMessage(st, null, e instanceof Error ? e.message : "Đổi trạng thái thất bại."));
    } finally {
      setBusy(false);
    }
  }

  async function togglePause() {
    if (!detail || busy) return;
    const next: "HOAT_DONG" | "TAM_DUNG" = detail.trangThai === "TAM_DUNG" ? "HOAT_DONG" : "TAM_DUNG";
    const seq = detailSeq.current;
    setCreatedNotice(null);
    setBusy(true);
    setIssue("");
    try {
      const updated = await updateCampaign(detail.maKm, { phienBan: detail.phienBan, trangThai: next });
      if (seq === detailSeq.current) setDetail(updated);
      toast.success(next === "TAM_DUNG" ? "Đã tạm dừng chương trình." : "Chương trình chạy lại.");
      load();
    } catch (e) {
      const st = (e as { status?: number })?.status ?? 0;
      const message = st === 409
        ? "Chương trình đã thay đổi ở phiên khác. Tải lại chi tiết rồi làm tiếp."
        : benefitErrorMessage(st, null, e instanceof Error ? e.message : "Đổi trạng thái thất bại.");
      setIssue(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  async function submitCode() {
    if (!detail || busy) return;
    const maCode = codeForm.maCode.trim().toUpperCase();
    if (!maCode) {
      setIssue("Nhập Voucher.");
      return;
    }
    const soLuong = codeForm.soLuong.trim() ? Number(codeForm.soLuong) : null;
    if (soLuong !== null && (!Number.isInteger(soLuong) || soLuong <= 0)) {
      setIssue("Số lượng phát hành phải là số nguyên > 0 (để trống = không giới hạn).");
      return;
    }
    setBusy(true);
    setIssue("");
    try {
      const created = await addCampaignCode(detail.maKm, { maCode, soLuongPhatHanh: soLuong });
      setCreatedCode(`${created.maCode} (đã dùng ${created.daSuDung} · đang giữ ${created.soLuongGiuCho} / ${created.soLuongPhatHanh ?? "∞"})`);
      toast.success(`Đã phát hành Voucher ${created.maCode}.`);
      refreshCodes((revision) => revision + 1);
      setCodeForm({ maCode: "", soLuong: "" });
      load();
    } catch (e) {
      const st = (e as { status?: number })?.status ?? 0;
      setIssue(benefitErrorMessage(st, null, e instanceof Error ? e.message : "Thêm Voucher thất bại."));
    } finally {
      setBusy(false);
    }
  }

  const detailStatus = detail ? effectiveStatus(detail, now) : null;
  const rows = list.kind === "ready" ? list.rows : [];
  return (
    <AdminShellB active="promotions" title="Khuyến mãi">
      <PageHeader
        title="Khuyến mãi"
        hint="Sửa hoặc tạm dừng tạo phiên bản mới; đơn đã chốt giữ nguyên ưu đãi và phiên bản cũ. Chương trình mới mặc định tạm dừng để kiểm tra trước khi mở."
        actions={canManagePromo ? <button className="primary" type="button" onClick={() => { setFormIssue(""); setCreating(true); }}>Tạo chương trình</button> : null}
      />

      <div className="orders-filters l3-filters" role="search">
        <div className="catalog-field live-search-field"><label htmlFor="km-q">Tìm chương trình</label><div className="live-search-control"><input id="km-q" type="search" className="catalog-input" value={searchInput} onChange={(e) => onSearchType(e.target.value)} maxLength={100} placeholder="Tìm tên chương trình" />{searchInput ? <button className="live-search-clear" type="button" onClick={() => onSearchType("")} aria-label="Xóa từ khóa">Xóa</button> : null}</div></div>
        <div className="catalog-field l3-select"><label htmlFor="km-loai">Loại giảm</label>
          <select id="km-loai" className="catalog-input" value={loai} onChange={(e) => { setLoai(e.target.value); setPage(0); }}>
            <option value="">Mọi loại</option>
            <option value="PHAN_TRAM">% theo đơn</option>
            <option value="SO_TIEN">Tiền cố định</option>
            <option value="FREE_SHIP">Miễn phí giao hàng</option>
          </select>
        </div>
        <div className="catalog-field l3-select"><label htmlFor="km-status">Trạng thái</label>
          <select id="km-status" className="catalog-input" value={trangThai} onChange={(e) => { setTrangThai(e.target.value); setPage(0); }}>
            <option value="">Mọi trạng thái</option>
            <option value="DANG_CHAY">Đang chạy</option>
            <option value="TAM_DUNG">Tạm dừng</option>
            <option value="DA_KET_THUC">Đã kết thúc</option>
            <option value="CHUA_BAT_DAU">Chưa bắt đầu</option>
          </select>
        </div>
        {filtersActive ? <button className="secondary" type="button" onClick={resetFilters}>Đặt lại</button> : null}
      </div>

      <section aria-label="Danh sách chương trình">
        {list.kind === "loading" ? <TableSkeleton rows={8} columns={6} /> : null}
        {list.kind === "error" ? (
          <div ref={errorRef} tabIndex={-1} className="order-empty" role="alert">
            <strong>Không tải được chương trình</strong>
            <p>{list.message}</p>
            <button className="secondary" type="button" onClick={load}>Thử lại</button>
          </div>
        ) : null}
        {list.kind === "ready" ? (
          rows.length === 0 ? <div className="order-empty"><strong>Chưa có chương trình nào với bộ lọc hiện tại</strong><p>Thử bỏ bộ lọc hoặc tạo chương trình mới.</p></div> : (
            <div className="table-scroll sticky-head review-table-scroll table-cards" tabIndex={0} aria-label="Danh sách chương trình">
              <table className="review-orders-table l3-table">
                <caption className="sr-only">Danh sách chương trình</caption>
                <thead><tr><th>Tên chương trình</th><th className="num">Mức giảm</th><th>Bắt đầu</th><th>Kết thúc</th><th>Trạng thái</th></tr></thead>
                <tbody>
                  {rows.map((c) => {
                    const status = effectiveStatus(c, now);
                    return (
                      <tr key={c.maKm} className="row-link" onClick={(event) => { if ((event.target as HTMLElement).closest("button,a,input,select")) return; void open(c.maKm); }}>
                        <td data-label="" className="cell-title"><button className="l3-rowbtn" type="button" onClick={() => void open(c.maKm)}>{c.tenCtkm}</button><small className="l3-id">#{c.maKm}</small></td>
                        <td data-label="Mức giảm" className="num"><strong className="t-violet">{discountLabel(c)}</strong></td>
                        <td data-label="Bắt đầu" className="cell-date">{fmtDateTime(c.ngayBatDau)}</td>
                        <td data-label="Kết thúc" className="cell-date">{fmtDateTime(c.ngayKetThuc)}</td>
                        <td data-label="Trạng thái"><StatusBadge status="CAMPAIGN" tone={status.tone} label={status.label} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : null}
        {list.kind === "ready" && rows.length > 0 ? (
          <Pager page={page} totalPages={Math.ceil(list.total / size)} total={list.total} unit="chương trình" onPage={setPage} />
        ) : null}
      </section>

      <AdminModal
        open={creating}
        title="Tạo chương trình"
        size="md"
        busy={busy}
        onClose={() => { if (!busy) setCreating(false); }}
        footer={<><button className="secondary" type="button" disabled={busy} onClick={() => setCreating(false)}>Hủy</button><button className="primary" type="submit" form="ct-create-form" disabled={busy}>{busy ? "Đang tạo…" : "Tạo chương trình"}</button></>}
      >
        <form id="ct-create-form" className="catalog-form" noValidate onSubmit={(e) => { e.preventDefault(); void submitCreate(); }}>
          <CampaignFields prefix="ct" form={form} setForm={setForm} />
          {formIssue ? <p className="catalog-error" role="alert">{formIssue}</p> : null}
        </form>
      </AdminModal>

      <AdminModal
        open={openId !== null}
        title={detail ? detail.tenCtkm : `Chương trình #${openId ?? ""}`}
        size="lg"
        busy={busy || editBusy}
        onClose={closeDetail}
        headerActions={detail && canManagePromo ? <button className="secondary btn-sm" type="button" disabled={busy} onClick={togglePause}>{detail.trangThai === "TAM_DUNG" ? "Mở lại" : "Tạm dừng"}</button> : null}
        footer={<>
          <button className="secondary" type="button" disabled={busy || editBusy} onClick={closeDetail}>Đóng</button>
          {detail && tab === "info" && canManagePromo ? <button className="primary" type="submit" form="ct-edit-form" disabled={busy || editBusy}>{editBusy ? "Đang lưu…" : "Lưu phiên bản mới"}</button> : null}
        </>}
      >
        {detailError ? <div className="order-empty" role="alert"><strong>Không tải được chi tiết</strong><p>{detailError}</p>{openId !== null ? <button className="secondary" type="button" onClick={() => void open(openId, tab)}>Thử lại</button> : null}</div> : null}
        {!detail && !detailError ? <TableSkeleton rows={5} columns={2} /> : null}
        {detail && detailStatus ? <>
          <div className="l3-detail-strip">
            <StatusBadge status="CAMPAIGN" tone={detailStatus.tone} label={detailStatus.label} />
            <span className="l3-detail-meta">Mức giảm <strong className="t-violet">{discountLabel(detail)}</strong></span>
            <span className="l3-detail-meta">Phiên bản <strong>{detail.phienBan}</strong></span>
            <span className="l3-detail-meta">{t("Cài đặt chương trình")} <strong>{detail.trangThai === "HOAT_DONG" ? t("Đã bật") : t("Đã tắt")}</strong></span>
          </div>
          {createdNotice && createdNotice.maKm === detail.maKm ? (
            <div className="catalog-warning l3-notice" role="status">
              <span>Đã tạo chương trình, đang <strong>tạm dừng</strong>: Voucher sẽ báo lỗi khi khách áp dụng cho tới khi bật.</span>
              <span className="l3-notice-actions">
                <button className="secondary btn-sm" type="button" disabled={busy} onClick={activateCreated}>{busy ? "Đang bật…" : "Bật ngay"}</button>
                <button className="text-link" type="button" onClick={() => setCreatedNotice(null)}>Để sau</button>
              </span>
            </div>
          ) : detail.trangThai === "TAM_DUNG" ? (
            <div className="catalog-warning l3-notice" role="status">Chương trình đang tạm dừng: Voucher sẽ báo lỗi khi khách áp dụng. Bấm “Mở lại” trước khi giao Voucher cho khách.</div>
          ) : null}
          <div className="l3-tabs" role="tablist" aria-label="Chi tiết chương trình">
            <button type="button" role="tab" id="ct-tab-info" aria-selected={tab === "info"} aria-controls="ct-panel" onClick={() => setTab("info")}>Thông tin</button>
            <button type="button" role="tab" id="ct-tab-codes" aria-selected={tab === "codes"} aria-controls="ct-panel" onClick={() => setTab("codes")}>Voucher</button>
          </div>
          <div id="ct-panel" role="tabpanel" aria-labelledby={`ct-tab-${tab}`} className="l3-panel">
            {/* The edit form stays mounted while the codes tab is shown, so unsaved edits survive a tab switch. */}
            <div hidden={tab !== "info"}>
              <EditCampaignForm key={`${detail.maKm}:${detail.phienBan}`} campaign={detail} canEdit={canManagePromo} formId="ct-edit-form" onBusyChange={setEditBusy} onSaved={(c) => { setDetail(c); toast.success("Đã lưu phiên bản mới."); load(); }} />
            </div>
            {tab === "codes" ? (
              <>
                {canManagePromo ? <form className="l3-code-row" noValidate onSubmit={(e) => { e.preventDefault(); void submitCode(); }}>
                  <div className="catalog-field">
                    <label htmlFor="ct-code">Voucher mới <InfoHint label="Giải thích phát hành Voucher">Voucher được chuyển thành chữ in hoa; để trống số lượng nghĩa là không giới hạn.</InfoHint></label>
                    <input id="ct-code" className="catalog-input" value={codeForm.maCode} onChange={(e) => setCodeForm({ ...codeForm, maCode: e.target.value })} maxLength={50} placeholder="Ví dụ: SALE10" style={{ textTransform: "uppercase" }} />
                  </div>
                  <div className="catalog-field">
                    <label htmlFor="ct-quota">Số lượng phát hành</label>
                    <input id="ct-quota" className="catalog-input" value={codeForm.soLuong} onChange={(e) => setCodeForm({ ...codeForm, soLuong: e.target.value })} placeholder="Để trống = không giới hạn" inputMode="numeric" />
                  </div>
                  <button className="primary" type="submit" disabled={busy}>{busy ? "Đang phát hành…" : "Phát hành Voucher"}</button>
                </form> : null}
                {createdCode ? <p className="meta" role="status">Đã phát hành: <strong>{createdCode}</strong></p> : null}
                <CampaignCodes key={detail.maKm} campaignId={detail.maKm} canManage={canManagePromo} refresh={codeRevision} />
              </>
            ) : null}
            {issue ? <p className="catalog-error" role="alert">{issue}</p> : null}
          </div>
        </> : null}
      </AdminModal>
    </AdminShellB>
  );
}

function EditCampaignForm({ campaign, canEdit, formId, onBusyChange, onSaved }: { campaign: Campaign; canEdit: boolean; formId: string; onBusyChange: (busy: boolean) => void; onSaved: (c: Campaign) => void }) {
  const t = useT();
  const [form, setForm] = useState<FormValues>({ ...EMPTY_FORM, minimumSubtotal: campaign.rules.minimumSubtotal?.toString() ?? "", maximumDiscount: campaign.rules.maximumDiscount?.toString() ?? "", customerUseLimit: campaign.rules.customerUseLimit?.toString() ?? "", excludeSaleItems: campaign.rules.excludeSaleItems, tenCtkm: campaign.tenCtkm, loaiGiam: campaign.loaiGiam, giaTriGiam: String(campaign.giaTriGiam), ngayBatDau: fmtDateTime(campaign.ngayBatDau), ngayKetThuc: fmtDateTime(campaign.ngayKetThuc), dieuKienApDung: campaign.dieuKienApDung ?? "", maSpApDung: campaign.maSpApDung.join(", ") });
  const [issue, setIssue] = useState("");
  const [busy, setBusy] = useState(false);
  async function save() {
    if (busy || !canEdit) return;
    const tenCtkm = form.tenCtkm.trim();
    const giaTriGiam = form.loaiGiam === "FREE_SHIP" ? 1 : Number(form.giaTriGiam);
    const maSpApDung = parseSpIds(form.maSpApDung);
    if (!tenCtkm || !Number.isFinite(giaTriGiam) || giaTriGiam <= 0 || (form.loaiGiam === "PHAN_TRAM" && giaTriGiam > 100) || !form.ngayBatDau || !form.ngayKetThuc || !Number.isFinite(inputTime(form.ngayBatDau)) || !Number.isFinite(inputTime(form.ngayKetThuc)) || inputTime(form.ngayBatDau) >= inputTime(form.ngayKetThuc) || maSpApDung === undefined) {
      setIssue("Kiểm tra tên, mức giảm, khoảng thời gian và danh sách sản phẩm.");
      return;
    }
    const rules = parseRules(form);
    if (!rules) { setIssue(t("Kiểm tra các giới hạn Voucher.")); return; }
    setBusy(true); onBusyChange(true); setIssue("");
    try {
      onSaved(await updateCampaign(campaign.maKm, { phienBan: campaign.phienBan, tenCtkm, loaiGiam: form.loaiGiam as Campaign["loaiGiam"], giaTriGiam, ngayBatDau: inputToWire(form.ngayBatDau) ?? form.ngayBatDau, ngayKetThuc: inputToWire(form.ngayKetThuc) ?? form.ngayKetThuc, dieuKienApDung: form.dieuKienApDung, maSpApDung, rules }));
    } catch (e) {
      const st = (e as { status?: number })?.status ?? 0;
      setIssue(st === 409 ? "Chương trình đã thay đổi ở phiên khác. Tải lại chi tiết rồi sửa tiếp." : benefitErrorMessage(st, null, e instanceof Error ? e.message : "Lưu thất bại."));
    } finally { setBusy(false); onBusyChange(false); }
  }
  return (
    <form id={formId} className="catalog-form" aria-label="Sửa chương trình" noValidate onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <p className="l3-form-note">Lưu thành phiên bản mới <InfoHint label="Giải thích phiên bản">Lưu thành phiên bản mới; phiên bản đang dùng cho đơn đã chốt không đổi.</InfoHint></p>
      <fieldset className="catalog-form" disabled={!canEdit} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
        <CampaignFields prefix="ct-edit" form={form} setForm={setForm} />
      </fieldset>
      {issue ? <p className="catalog-error" role="alert">{issue}</p> : null}
    </form>
  );
}
