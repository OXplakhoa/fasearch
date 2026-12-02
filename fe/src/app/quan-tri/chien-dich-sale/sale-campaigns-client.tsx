"use client";

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { AdminShellB } from "@/components/admin-b/admin-shell";
import { AdminModal } from "@/components/admin-b/modal";
import { ConfirmDialog } from "@/components/admin-b/confirm-dialog";
import { PageHeader } from "@/components/admin-b/page-header";
import { ProductImage } from "@/components/admin-b/product-image";
import { TableSkeleton } from "@/components/admin-b/skeleton";
import { StatusBadge, type Tone } from "@/components/admin-b/status-badge";
import { useToast } from "@/components/admin-b/toast";
import { Pager } from "@/components/admin-b/pagination";
import { useT } from "@/i18n/provider";
import { useAdminCan, useIsDemo } from "@/components/admin-b/use-admin-role";
import { formatNumber } from "@/lib/admin-format";
import { getProduct, getProductPage, type Product } from "@/lib/admin-catalog-client";
import {
  campaignBody, createSaleCampaign, deleteSaleCampaign, listSaleCampaignPage, listSaleItems, saveSaleItems, updateSaleCampaign,
} from "./sale-admin-client";
import {
  formatIct, isFixedRow, isoToIct, itemToRow, itemsPayload, itemsTotals, PHASE_LABEL, rowErrors, rowSalePrice, salePhase, shiftIctDays, slugify,
  validateCampaignForm, type AdminSaleCampaign, type AdminSaleItem, type CampaignForm, type ItemRow, type SalePhase,
} from "./sale-admin";
import { campaignInfoChanged, campaignItemsChanged, canCloseCampaignEditor } from "./editor-draft";
import "./sale-admin.css";

const PHASE_TONE: Record<SalePhase, Tone> = { UPCOMING: "blue", LIVE: "green", ENDED: "gray", OFF: "amber" };
const PAGE_SIZE = 10;
const STATE_OPTIONS: Array<[string, string]> = [["UPCOMING", "Sắp diễn ra"], ["LIVE", "Đang diễn ra"], ["ENDED", "Đã kết thúc"], ["OFF", "Tắt"], ["ARCHIVED", "Đã lưu trữ"]];
type Totals = { sold: number; quota: number | null };
type ListState = { kind: "loading" } | { kind: "ready"; rows: AdminSaleCampaign[]; total: number } | { kind: "error"; message: string };

const msg = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

export function SaleCampaignsClient() {
  const toast = useToast();
  const t = useT();
  const can = useAdminCan();
  const isDemo = useIsDemo();
  const canEdit = !isDemo && can("PRODUCT_EDIT");
  const [page, setPage] = useState(0);
  const [state, setState] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const searchTimer = useRef<number | null>(null);
  const [list, setList] = useState<ListState>({ kind: "loading" });
  const [totals, setTotals] = useState<Record<number, Totals | null>>({});
  const [now, setNow] = useState(() => Date.now());
  const [editor, setEditor] = useState<{ campaign: AdminSaleCampaign | null; tab: "info" | "items" } | null>(null);
  const [deleting, setDeleting] = useState<AdminSaleCampaign | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const seq = useRef(0);

  const load = useCallback(async () => {
    const mine = ++seq.current;
    setList((s) => (s.kind === "ready" ? s : { kind: "loading" }));
    try {
      const { rows, total } = await listSaleCampaignPage({ page, size: PAGE_SIZE, q: search, state });
      if (mine !== seq.current) return;
      setList({ kind: "ready", rows, total });
      setNow(Date.now());
      const entries = await Promise.all(rows.map(async (c): Promise<[number, Totals | null]> => {
        try {
          const t = itemsTotals((await listSaleItems(c.id)).map((i) => ({ quota: i.quota === null ? "" : String(i.quota), sold: i.sold })));
          return [c.id, { sold: t.sold, quota: t.quota }];
        } catch { return [c.id, null]; }
      }));
      if (mine === seq.current) setTotals(Object.fromEntries(entries));
    } catch (e) {
      if (mine === seq.current) setList({ kind: "error", message: msg(e, "Không tải được chiến dịch.") });
    }
  }, [page, search, state]);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  function onSearchType(value: string) {
    setSearchInput(value);
    if (searchTimer.current) window.clearTimeout(searchTimer.current);
    searchTimer.current = window.setTimeout(() => { setPage(0); setSearch(value.trim()); }, 350);
  }
  function resetFilters() {
    if (searchTimer.current) window.clearTimeout(searchTimer.current);
    setSearchInput(""); setSearch(""); setState(""); setPage(0);
  }

  async function confirmDelete() {
    if (!deleting) return;
    setDeleteBusy(true); setDeleteError("");
    try {
      await deleteSaleCampaign(deleting.id);
      toast.success("Đã xử lý chiến dịch.");
      setDeleting(null);
      void load();
    } catch (e) { setDeleteError(msg(e, "Xóa thất bại.")); } finally { setDeleteBusy(false); }
  }

  const rows = list.kind === "ready" ? list.rows : [];

  return (
    <AdminShellB active="promotions" title="Chiến dịch sale">
      <PageHeader
        title="Chiến dịch sale"
        actions={canEdit ? <button className="primary" type="button" onClick={() => setEditor({ campaign: null, tab: "info" })}>Tạo chiến dịch</button> : null}
      />
      <div className="orders-filters l3-filters" role="search">
        <div className="catalog-field live-search-field"><label htmlFor="sa-list-q">{t("Tìm chiến dịch")}</label><div className="live-search-control"><input id="sa-list-q" type="search" className="catalog-input" value={searchInput} onChange={(e) => onSearchType(e.target.value)} maxLength={100} placeholder={t("Tìm chiến dịch")} />{searchInput ? <button className="live-search-clear" type="button" onClick={() => onSearchType("")} aria-label="Xóa từ khóa">Xóa</button> : null}</div></div>
        <div className="catalog-field l3-select"><label htmlFor="sa-list-state">Trạng thái</label>
          <select id="sa-list-state" className="catalog-input" value={state} onChange={(e) => { setState(e.target.value); setPage(0); }}>
            <option value="">{t("Mọi trạng thái sale")}</option>
            {STATE_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        {searchInput || state ? <button className="secondary" type="button" onClick={resetFilters}>Đặt lại</button> : null}
      </div>
      <section aria-label="Danh sách chiến dịch sale">
        {list.kind === "loading" ? <TableSkeleton rows={4} columns={5} /> : null}
        {list.kind === "error" ? (
          <div className="order-empty" role="alert"><strong>Không tải được chiến dịch</strong><p>{list.message}</p><button className="secondary" type="button" onClick={() => void load()}>Thử lại</button></div>
        ) : null}
        {list.kind === "ready" && rows.length === 0 ? <div className="order-empty"><strong>{search || state ? t("Không tìm thấy chiến dịch.") : "Chưa có chiến dịch sale"}</strong></div> : null}
        {list.kind === "ready" && rows.length > 0 ? (
          <div className="table-scroll sticky-head review-table-scroll table-cards" tabIndex={0} aria-label="Danh sách chiến dịch sale">
            <table className="review-orders-table sa-table">
              <caption className="sr-only">Danh sách chiến dịch sale</caption>
              <thead><tr><th>Chiến dịch</th><th>Thời gian (GMT+7)</th><th>Trạng thái</th><th className="num">Sản phẩm</th><th className="num">{t("Suất đã dùng")}</th><th><span className="sr-only">Thao tác</span></th></tr></thead>
              <tbody>
                {rows.map((c) => {
                  const phase = salePhase(c, now);
                  const tot = totals[c.id];
                  return (
                    <tr key={c.id} className="row-link" onClick={(e) => { if ((e.target as HTMLElement).closest("button,a")) return; setEditor({ campaign: c, tab: "info" }); }}>
                      <td data-label="" className="cell-title"><button className="l3-rowbtn" type="button" onClick={() => setEditor({ campaign: c, tab: "info" })}>{c.name}</button><small className="l3-id">/{c.slug}</small></td>
                      <td data-label="Thời gian" className="cell-date"><span className="sa-range"><span>{formatIct(c.startsAt)}</span><span aria-hidden="true">→</span><span>{formatIct(c.endsAt)}</span></span></td>
                      <td data-label="Trạng thái"><StatusBadge status="SALE" tone={PHASE_TONE[phase]} label={c.archived ? t("Đã lưu trữ") : PHASE_LABEL[phase]} /></td>
                      <td data-label="Sản phẩm" className="num">{formatNumber(c.productCount)}{c.maxPercent > 0 ? <small className="sa-sub">tới −{c.maxPercent}%</small> : null}</td>
                      <td data-label={t("Suất đã dùng")} className="num">{tot === undefined ? <span className="sa-muted">…</span> : tot === null ? <span className="sa-muted">—</span> : <span><strong className={tot.sold > 0 ? "t-blue" : "t-gray"}>{formatNumber(tot.sold)}</strong><span className="sa-muted"> / {tot.quota === null ? t("không giới hạn") : formatNumber(tot.quota)}</span></span>}</td>
                      <td data-label="" className="sa-actions">
                        <button className="secondary btn-sm" type="button" onClick={() => setEditor({ campaign: c, tab: "items" })}>Sản phẩm</button>
                        {canEdit && c.supportsHistory && !c.archived ? <button className="secondary btn-sm sa-del" type="button" onClick={() => { setDeleteError(""); setDeleting(c); }}>Xóa</button> : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}
        {list.kind === "ready" && list.total > PAGE_SIZE ? <Pager page={page} totalPages={Math.ceil(list.total / PAGE_SIZE)} total={list.total} unit="chiến dịch" onPage={setPage} /> : null}
      </section>

      {editor ? (
        <CampaignEditor
          key={editor.campaign?.id ?? "new"}
          initial={editor.campaign}
          initialTab={editor.tab}
          canEdit={canEdit && (!editor.campaign || (editor.campaign.supportsHistory && !editor.campaign.archived))}
          onClose={() => setEditor(null)}
          onChanged={() => void load()}
        />
      ) : null}

      <ConfirmDialog
        open={deleting !== null}
        title="Xóa hoặc lưu trữ chiến dịch?"
        message={deleting ? `“${deleting.name}” sẽ được lưu trữ nếu có lịch sử bán hàng; nếu không sẽ bị xóa.` : ""}
        confirmLabel="Tiếp tục"
        tone="danger"
        busy={deleteBusy}
        error={deleteError}
        onConfirm={() => void confirmDelete()}
        onClose={() => { if (!deleteBusy) setDeleting(null); }}
      />
    </AdminShellB>
  );
}

function toForm(c: AdminSaleCampaign | null): CampaignForm {
  if (!c) {
    const start = isoToIct(new Date().toISOString());
    return { name: "", nameEn: "", slug: "", startsAt: start, endsAt: shiftIctDays(start, 7), active: true };
  }
  return { name: c.name, nameEn: c.nameEn, slug: c.slug, startsAt: isoToIct(c.startsAt), endsAt: isoToIct(c.endsAt), active: c.active };
}

type CampaignTab = "info" | "items";
const CAMPAIGN_TABS: CampaignTab[] = ["info", "items"];

function CampaignEditor({ initial, initialTab, canEdit, onClose, onChanged }: { initial: AdminSaleCampaign | null; initialTab: CampaignTab; canEdit: boolean; onClose: () => void; onChanged: () => void }) {
  const toast = useToast();
  const t = useT();
  const id = useId();
  const infoTab = useRef<HTMLButtonElement>(null);
  const itemsTab = useRef<HTMLButtonElement>(null);
  const focusNewItems = useRef(false);
  const [campaign, setCampaign] = useState<AdminSaleCampaign | null>(initial);
  const [tab, setTab] = useState<CampaignTab>(initial ? initialTab : "info");
  const [itemsOpened, setItemsOpened] = useState(Boolean(initial && initialTab === "items"));
  const [dirtyInfo, setDirtyInfo] = useState(false);
  const [dirtyItems, setDirtyItems] = useState(false);
  const [busy, setBusy] = useState(false);
  const campaignId = campaign?.id;

  useEffect(() => {
    if (focusNewItems.current && campaignId !== undefined) {
      focusNewItems.current = false;
      itemsTab.current?.focus();
    }
  }, [campaignId]);

  function selectTab(next: CampaignTab) {
    setTab(next);
    if (next === "items") setItemsOpened(true);
  }

  function navigateTabs(event: KeyboardEvent<HTMLButtonElement>) {
    let next: CampaignTab;
    switch (event.key) {
      case "Home": next = "info"; break;
      case "End": next = "items"; break;
      case "ArrowLeft":
      case "ArrowRight": next = tab === "info" ? "items" : "info"; break;
      default: return;
    }
    event.preventDefault();
    selectTab(next);
    (next === "info" ? infoTab : itemsTab).current?.focus();
  }

  function close() {
    if (canCloseCampaignEditor({ busy, dirtyInfo, dirtyItems, confirmDiscard: () => window.confirm(t("Bỏ các thay đổi chưa lưu?")) })) onClose();
  }

  return (
    <AdminModal
      open
      title={campaign ? campaign.name : "Tạo chiến dịch"}
      size="lg"
      busy={busy}
      onClose={close}
    >
      {campaign ? (
        <div className="l3-tabs" role="tablist" aria-label={t("Chiến dịch")}>
          {CAMPAIGN_TABS.map((key) => (
            <button
              key={key}
              ref={key === "info" ? infoTab : itemsTab}
              id={`${id}-tab-${key}`}
              type="button"
              role="tab"
              tabIndex={tab === key ? 0 : -1}
              aria-selected={tab === key}
              aria-controls={`${id}-panel-${key}`}
              onClick={() => selectTab(key)}
              onKeyDown={navigateTabs}
            >
              {key === "info" ? t("Thông tin") : <>{t("Sản phẩm")} <span className="l3-tab-count">{campaign.productCount}</span></>}
            </button>
          ))}
        </div>
      ) : null}
      <div hidden={tab !== "info"} role={campaign ? "tabpanel" : undefined} id={`${id}-panel-info`} aria-labelledby={campaign ? `${id}-tab-info` : undefined} tabIndex={campaign ? 0 : undefined}>
        <InfoForm
          campaign={campaign}
          canEdit={canEdit}
          busy={busy}
          onCancel={close}
          onBusy={setBusy}
          onDirty={setDirtyInfo}
          onSaved={(c, created) => {
            setCampaign(c);
            toast.success(created ? "Đã tạo chiến dịch." : "Đã lưu chiến dịch.");
            onChanged();
            if (created) {
              focusNewItems.current = true;
              selectTab("items");
            }
          }}
        />
      </div>
      {campaign ? (
        <div hidden={tab !== "items"} role="tabpanel" id={`${id}-panel-items`} aria-labelledby={`${id}-tab-items`} tabIndex={0}>
          {itemsOpened ? (
            <ItemsEditor
              campaign={campaign}
              canEdit={canEdit}
              busy={busy}
              onBusy={setBusy}
              onDirty={setDirtyItems}
              onSaved={(c) => { setCampaign(c); toast.success("Đã lưu sản phẩm."); onChanged(); }}
            />
          ) : null}
        </div>
      ) : null}
    </AdminModal>
  );
}

function InfoForm({ campaign, canEdit, busy, onCancel, onBusy, onDirty, onSaved }: {
  campaign: AdminSaleCampaign | null;
  canEdit: boolean;
  busy: boolean;
  onCancel: () => void;
  onBusy: (busy: boolean) => void;
  onDirty: (dirty: boolean) => void;
  onSaved: (campaign: AdminSaleCampaign, created: boolean) => void;
}) {
  const [savedForm, setSavedForm] = useState(() => toForm(campaign));
  const [form, setForm] = useState(savedForm);
  const [slugTouched, setSlugTouched] = useState(Boolean(campaign));
  const [touched, setTouched] = useState(false);
  const [issue, setIssue] = useState("");
  const errors = validateCampaignForm(form);
  const show = touched ? errors : {};

  function set(patch: Partial<CampaignForm>) {
    const next = { ...form, ...patch };
    setForm(next);
    onDirty(campaignInfoChanged(next, savedForm));
  }

  async function submit() {
    if (!canEdit || busy) return;
    setTouched(true);
    if (Object.keys(errors).length) return;
    onBusy(true); setIssue("");
    try {
      const body = campaignBody(form, campaign ? { description: campaign.description, descriptionEn: campaign.descriptionEn } : undefined);
      const saved = campaign ? await updateSaleCampaign(campaign.id, body) : await createSaleCampaign(body);
      const next = toForm(saved);
      setSavedForm(next);
      setForm(next);
      setSlugTouched(true);
      setTouched(false);
      onDirty(false);
      onSaved(saved, !campaign);
    } catch (e) { setIssue(msg(e, "Lưu thất bại.")); } finally { onBusy(false); }
  }

  const err = (k: keyof typeof errors) => (show[k] ? <small className="sa-err" role="alert">{show[k]}</small> : null);
  return (
    <form className="catalog-form sa-form" noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <div className="sa-grid2">
        <div className="catalog-field">
          <label htmlFor="sa-name">Tên chiến dịch *</label>
          <input id="sa-name" className="catalog-input" value={form.name} maxLength={150} disabled={!canEdit || busy} aria-invalid={show.name ? true : undefined}
            onChange={(e) => set({ name: e.target.value, ...(slugTouched ? {} : { slug: slugify(e.target.value) }) })} />
          {err("name")}
        </div>
        <div className="catalog-field">
          <label htmlFor="sa-name-en">Tên tiếng Anh *</label>
          <input id="sa-name-en" className="catalog-input" value={form.nameEn} maxLength={150} disabled={!canEdit || busy} aria-invalid={show.nameEn ? true : undefined} onChange={(e) => set({ nameEn: e.target.value })} />
          {err("nameEn")}
        </div>
      </div>
      <div className="catalog-field">
        <label htmlFor="sa-slug">Slug *</label>
        <input id="sa-slug" className="catalog-input" value={form.slug} maxLength={100} disabled={!canEdit || busy} aria-invalid={show.slug ? true : undefined}
          onChange={(e) => { setSlugTouched(true); set({ slug: e.target.value.toLowerCase() }); }} />
        {err("slug")}
      </div>
      <div className="sa-grid2">
        <div className="catalog-field">
          <label htmlFor="sa-start">Bắt đầu (GMT+7) *</label>
          <input id="sa-start" className="catalog-input" type="datetime-local" step={60} value={form.startsAt} disabled={!canEdit || busy} aria-invalid={show.startsAt ? true : undefined} onChange={(e) => set({ startsAt: e.target.value })} />
          {err("startsAt")}
        </div>
        <div className="catalog-field">
          <label htmlFor="sa-end">Kết thúc (GMT+7) *</label>
          <input id="sa-end" className="catalog-input" type="datetime-local" step={60} value={form.endsAt} disabled={!canEdit || busy} aria-invalid={show.endsAt ? true : undefined} onChange={(e) => set({ endsAt: e.target.value })} />
          {err("endsAt")}
          {canEdit ? (
            <span className="sa-extend" role="group" aria-label="Kéo dài thời gian kết thúc">
              {[1, 3, 7].map((d) => <button key={d} className="secondary btn-sm" type="button" disabled={busy} onClick={() => set({ endsAt: shiftIctDays(form.endsAt, d) })}>+{d} ngày</button>)}
            </span>
          ) : null}
        </div>
      </div>
      <label className="sa-toggle">
        <input type="checkbox" role="switch" checked={form.active} disabled={!canEdit || busy} onChange={(e) => set({ active: e.target.checked })} />
        <span>Đang bật</span>
      </label>
      {issue ? <p className="catalog-error" role="alert">{issue}</p> : null}
      <div className="sa-foot">
        <button className="secondary" type="button" disabled={busy} onClick={onCancel}>Đóng</button>
        {canEdit ? <button className="primary" type="submit" disabled={busy}>{busy ? "Đang lưu…" : campaign ? "Lưu" : "Tạo chiến dịch"}</button> : null}
      </div>
    </form>
  );
}

const IMAGE_CONCURRENCY = 4;

function ItemsEditor({ campaign, canEdit, busy, onBusy, onDirty, onSaved }: { campaign: AdminSaleCampaign; canEdit: boolean; busy: boolean; onBusy: (b: boolean) => void; onDirty: (d: boolean) => void; onSaved: (c: AdminSaleCampaign) => void }) {
  const t = useT();
  const [rows, setRows] = useState<ItemRow[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const savedRows = useRef<ItemRow[]>([]);
  const [dirty, setDirty] = useState(false);
  const [issue, setIssue] = useState("");
  const [serverRowError, setServerRowError] = useState<Record<number, string>>({});
  const [checked, setChecked] = useState(false);
  const imagesLoaded = useRef<Set<number>>(new Set());

  const load = useCallback(async () => {
    setLoadError(""); setRows(null);
    try {
      const items: AdminSaleItem[] = await listSaleItems(campaign.id);
      const next = items.map((i) => itemToRow(i));
      savedRows.current = next;
      setRows(next);
      setDirty(false); onDirty(false);
    } catch (e) { setLoadError(msg(e, "Không tải được sản phẩm.")); }
  }, [campaign.id, onDirty]);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  // Product images are not part of the items payload; fetch them a few at a time.
  const ids = rows?.map((r) => r.productId).join(",") ?? "";
  useEffect(() => {
    if (!rows) return;
    const todo = rows.filter((r) => !r.imageUrl && !imagesLoaded.current.has(r.productId)).map((r) => r.productId);
    todo.forEach((id) => imagesLoaded.current.add(id));
    if (!todo.length) return;
    let cancelled = false;
    const loaded = imagesLoaded.current;
    const queue = [...todo];
    const worker = async () => {
      while (!cancelled) {
        const id = queue.shift();
        if (id === undefined) return;
        try {
          const p = await getProduct(String(id));
          if (!cancelled && p.imageUrl) setRows((cur) => cur && cur.map((r) => (r.productId === id ? { ...r, imageUrl: p.imageUrl } : r)));
        } catch { /* the placeholder stays */ }
      }
    };
    for (let i = 0; i < IMAGE_CONCURRENCY; i++) void worker();
    return () => { cancelled = true; todo.forEach((id) => loaded.delete(id)); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed by the id list, not by edits to percent or quota
  }, [ids]);

  function change(next: ItemRow[]) {
    if (busy) return;
    const changed = campaignItemsChanged(next, savedRows.current);
    setRows(next);
    setDirty(changed);
    onDirty(changed);
    setIssue("");
  }
  function patch(productId: number, p: Partial<ItemRow>) {
    setServerRowError((e) => { if (!(productId in e)) return e; const { [productId]: _gone, ...rest } = e; void _gone; return rest; });
    if (rows) change(rows.map((r) => (r.productId === productId ? { ...r, ...p } : r)));
  }
  function add(p: Product) {
    if (!rows || rows.some((r) => r.productId === p.id) || rows.filter((r) => !r.retired).length >= 200) return;
    change([...rows, { productId: p.id, productName: p.productName, price: p.price, imageUrl: p.imageUrl, itemId: null, percent: "30", fixedPrice: null, quota: "", sold: 0, retired: false }]);
  }

  async function save() {
    if (!canEdit || !rows || busy) return;
    setChecked(true);
    if (rows.some((r) => !r.retired && (rowErrors(r).percent || rowErrors(r).fixed || rowErrors(r).quota))) return;
    onBusy(true); setIssue(""); setServerRowError({});
    try {
      const saved = await saveSaleItems(campaign.id, itemsPayload(rows));
      savedRows.current = rows;
      setDirty(false); onDirty(false); setChecked(false);
      onSaved(saved);
      try {
        const fresh = await listSaleItems(campaign.id);
        const next = fresh.map((item) => itemToRow(item, rows.find((row) => row.productId === item.productId)?.imageUrl ?? null));
        savedRows.current = next;
        setRows((current) => next.map((row) => row.imageUrl ? row : {
          ...row, imageUrl: current?.find((item) => item.productId === row.productId)?.imageUrl ?? null,
        }));
      } catch {
        setIssue(t("Không tải được sản phẩm."));
      }
    } catch (e) {
      const message = msg(e, "Lưu thất bại.");
      if (/số suất/i.test(message)) {
        // Quota usage may have changed while the editor was open.
        try {
          const fresh = await listSaleItems(campaign.id);
          const soldBy = new Map(fresh.map((i) => [i.productId, i.sold]));
          const flagged: Record<number, string> = {};
          for (const r of rows) {
            const sold = soldBy.get(r.productId) ?? r.sold;
            if (r.quota.trim() !== "" && Number(r.quota) < sold) flagged[r.productId] = message;
          }
          setRows((cur) => (cur ?? []).map((r) => ({ ...r, sold: soldBy.get(r.productId) ?? r.sold })));
          setServerRowError(flagged);
          if (!Object.keys(flagged).length) setIssue(message);
        } catch { setIssue(message); }
      } else setIssue(message);
    } finally { onBusy(false); }
  }

  if (loadError) return <div className="order-empty" role="alert"><strong>Không tải được sản phẩm</strong><p>{loadError}</p><button className="secondary" type="button" onClick={() => void load()}>Thử lại</button></div>;
  if (!rows) return <TableSkeleton rows={4} columns={5} />;

  const totals = itemsTotals(rows);
  return (
    <div className="sa-items">
      {canEdit ? <ProductSearch busy={busy} taken={new Set(rows.map((r) => r.productId))} full={rows.filter((r) => !r.retired).length >= 200} onPick={add} /> : null}
      {rows.length === 0 ? <div className="order-empty"><strong>Chưa có sản phẩm</strong>{canEdit ? <p>Tìm sản phẩm ở trên để thêm vào chiến dịch.</p> : null}</div> : (
        <div className="table-scroll table-cards sa-items-scroll" tabIndex={0} role="region" aria-label={t("Sản phẩm trong chiến dịch")}>
          <table className="review-orders-table sa-items-table">
            <caption className="sr-only">{t("Sản phẩm trong chiến dịch")}</caption>
            <thead><tr><th>Sản phẩm</th><th className="num">Giá gốc</th><th className="num">Mức giảm</th><th className="num">Giá sale</th><th className="num">Số suất</th><th className="num">{t("Suất đã dùng")}</th>{canEdit ? <th><span className="sr-only">Xóa</span></th> : null}</tr></thead>
            <tbody>
              {rows.map((r) => {
                const e = rowErrors(r);
                const showInputs = canEdit && !r.retired;
                const sale = rowSalePrice(r);
                const quotaError = (checked ? e.quota : (r.quota.trim() !== "" && Number(r.quota) < r.sold ? e.quota : undefined)) ?? serverRowError[r.productId];
                const percentError = checked ? e.percent : undefined;
                const fixedError = checked ? e.fixed : undefined;
                return (
                  <tr key={r.productId} className={r.retired ? "sa-retired" : undefined}>
                    <td data-label="" className="cell-title"><span className="sa-prod"><ProductImage src={r.imageUrl} alt={r.productName} /><span><strong>{r.productName}</strong><small className="l3-id">#{r.productId}{r.retired ? " · Đã ngừng" : ""}</small></span></span></td>
                    <td data-label="Giá gốc" className="num">{formatNumber(r.price)}</td>
                    <td data-label={isFixedRow(r) ? "Giá cố định" : "Giảm %"} className="num">
                      {showInputs ? <span className="sa-mode">
                        <select disabled={busy} className="catalog-input sa-mode-select" aria-label={`${t("Giảm %")} / ${t("Giá cố định")} ${r.productName}`} value={isFixedRow(r) ? "fixed" : "percent"}
                          onChange={(ev) => patch(r.productId, ev.target.value === "fixed" ? { percent: "", fixedPrice: sale ?? Math.max(r.price - 1000, 1) } : { percent: "30", fixedPrice: null })}>
                          <option value="percent">%</option>
                          <option value="fixed">₫</option>
                        </select>
                        {isFixedRow(r) ? (
                          <input disabled={busy} className="catalog-input sa-num" inputMode="numeric" aria-label={`${t("Giá cố định (₫)")} ${r.productName}`} value={r.fixedPrice === 0 ? "" : String(r.fixedPrice)} aria-invalid={fixedError ? true : undefined}
                            onChange={(ev) => patch(r.productId, { fixedPrice: Number(ev.target.value.replace(/\D/g, "").slice(0, 13)) })} />
                        ) : (
                          <input disabled={busy} className="catalog-input sa-num" inputMode="numeric" aria-label={`Giảm % ${r.productName}`} value={r.percent} aria-invalid={percentError ? true : undefined}
                            onChange={(ev) => patch(r.productId, { percent: ev.target.value.replace(/\D/g, "").slice(0, 2) })} />
                        )}
                      </span> : isFixedRow(r) ? formatNumber(r.fixedPrice) : `${r.percent}%`}
                      {showInputs && percentError ? <small className="sa-err" role="alert">{percentError}</small> : null}
                      {showInputs && fixedError ? <small className="sa-err" role="alert">{t("Giá cố định phải thấp hơn giá bán.")}</small> : null}
                    </td>
                    <td data-label="Giá sale" className="num">{sale === null ? <span className="sa-muted">—</span> : <strong className="sa-sale">{formatNumber(sale)}</strong>}</td>
                    <td data-label="Số suất" className="num">
                      {showInputs ? <input disabled={busy} className="catalog-input sa-num" inputMode="numeric" placeholder="∞" aria-label={`Số suất ${r.productName}`} value={r.quota} aria-invalid={quotaError ? true : undefined}
                        onChange={(ev) => patch(r.productId, { quota: ev.target.value.replace(/\D/g, "").slice(0, 9) })} /> : r.quota === "" ? t("không giới hạn") : formatNumber(Number(r.quota))}
                      {showInputs && quotaError ? <small className="sa-err" role="alert">{t.text(quotaError)}</small> : null}
                    </td>
                    <td data-label={t("Suất đã dùng")} className="num"><span className={r.sold > 0 ? "t-blue" : "t-gray"}>{formatNumber(r.sold)}</span></td>
                    {canEdit ? <td data-label="" className="sa-actions"><button className="secondary btn-sm" type="button" aria-label={`${r.retired ? "Khôi phục" : "Bỏ"} ${r.productName}`} disabled={busy || (r.retired && rows.filter((x) => !x.retired).length >= 200)} onClick={() => r.itemId === null ? change(rows.filter((x) => x.productId !== r.productId)) : patch(r.productId, { retired: !r.retired })}>{r.retired ? "Khôi phục" : "Bỏ"}</button></td> : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {issue ? <p className="catalog-error" role="alert">{t.text(issue)}</p> : null}
      <div className="sa-foot sa-foot-items">
        <span className="sa-summary">{t("{0} sản phẩm · Đã dùng {1} / {2}", [formatNumber(totals.count), formatNumber(totals.sold), totals.quota === null ? t("không giới hạn") : formatNumber(totals.quota)])}</span>
        {canEdit ? <button className="primary" type="button" disabled={busy || !dirty} onClick={() => void save()}>{busy ? "Đang lưu…" : "Lưu sản phẩm"}</button> : null}
      </div>
    </div>
  );
}

function ProductSearch({ taken, full, busy, onPick }: { busy: boolean; taken: Set<number>; full: boolean; onPick: (p: Product) => void }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Product[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { void Promise.resolve().then(() => { setResults(null); setError(""); }); return; }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const page = await getProductPage(new URLSearchParams({ keyword: term, page: "0", size: "8", status: "ACTIVE" }).toString(), controller.signal);
        if (!controller.signal.aborted) { setResults(page.content); setError(""); }
      } catch (e) { if (!controller.signal.aborted) setError(msg(e, "Không tìm được sản phẩm.")); }
    }, 300);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [q]);
  return (
    <div className="sa-search">
      <div className="catalog-field live-search-field">
        <label htmlFor="sa-q">Thêm sản phẩm</label>
        <div className="live-search-control">
          <input id="sa-q" type="search" className="catalog-input" value={q} maxLength={100} placeholder="Tìm theo tên sản phẩm" autoComplete="off" onChange={(e) => setQ(e.target.value)} />
          {q ? <button className="live-search-clear" type="button" onClick={() => setQ("")} aria-label="Xóa từ khóa">Xóa</button> : null}
        </div>
      </div>
      {error ? <p className="catalog-error" role="alert">{error}</p> : null}
      {results ? (
        results.length === 0 ? <p className="sa-muted sa-none">Không có sản phẩm phù hợp.</p> : (
          <ul className="sa-results" aria-label="Kết quả tìm sản phẩm">
            {results.map((p) => {
              const has = taken.has(p.id);
              return (
                <li key={p.id}>
                  <button type="button" disabled={busy || has || full} onClick={() => onPick(p)}>
                    <ProductImage src={p.imageUrl} alt={p.productName} />
                    <span className="sa-res-name">{p.productName}</span>
                    <span className="sa-res-price">{formatNumber(p.price)}</span>
                    <span className="sa-res-act">{has ? "Đã thêm" : "Thêm"}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )
      ) : null}
    </div>
  );
}
