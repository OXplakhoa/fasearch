"use client";

import { useCallback, useEffect, useState } from "react";
import { useT } from "@/i18n/provider";
import { useToast } from "./toast";
import { ConfirmDialog } from "./confirm-dialog";
import {
  acceptAllAttributes, acceptAttribute, aiBadge, changedAttributes, draftFromAttributes, enqueueAllTranslations,
  enqueueEnrichment, enqueueTranslation, getProductAttributes, getTaxonomy, getTranslations, saveProductAttributes,
  saveTranslation, toggleDraftValue,
  type AttributeDraft, type ProductAttributes, type ProductTranslations, type TaxonomyAttribute, type TranslationEntry,
} from "@/lib/admin-enrichment-client";
import "./enrich.css";

type Tab = "attributes" | "translations";

/** Edit-page panel: catalog attributes ("AI gợi ý") and EN/JA translations of one product. */
export function ProductEnrichment({ productId, canEdit }: { productId: string; canEdit: boolean }) {
  const t = useT();
  const [tab, setTab] = useState<Tab>("attributes");
  return (
    <section className="form-card en-panel" aria-label={t("Thuộc tính & bản dịch")}>
      <div className="en-tabs" role="tablist">
        <button className="secondary btn-sm" type="button" role="tab" aria-selected={tab === "attributes"} onClick={() => setTab("attributes")}>{t("Thuộc tính")}</button>
        <button className="secondary btn-sm" type="button" role="tab" aria-selected={tab === "translations"} onClick={() => setTab("translations")}>{t("Bản dịch")}</button>
      </div>
      {tab === "attributes" ? <AttributesTab productId={productId} canEdit={canEdit} /> : <TranslationsTab productId={productId} canEdit={canEdit} />}
    </section>
  );
}

function jobLine(t: ReturnType<typeof useT>, status?: string | null, error?: string | null) {
  if (!status) return "";
  if (status === "PENDING") return error ? t("Đang chờ AI: chưa cấu hình khóa Gemini") : t("Đang chờ AI");
  if (status === "RUNNING") return t("AI đang xử lý");
  if (status === "FAILED") return t("AI lỗi, thử lại sau");
  return "";
}

function AttributesTab({ productId, canEdit }: { productId: string; canEdit: boolean }) {
  const t = useT();
  const toast = useToast();
  const [taxonomy, setTaxonomy] = useState<TaxonomyAttribute[] | null>(null);
  const [data, setData] = useState<ProductAttributes | null>(null);
  const [draft, setDraft] = useState<AttributeDraft>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const apply = useCallback((next: ProductAttributes) => { setData(next); setDraft(draftFromAttributes(next.attributes)); }, []);
  useEffect(() => {
    const c = new AbortController();
    Promise.all([getTaxonomy(c.signal), getProductAttributes(productId, c.signal)])
      .then(([tax, attrs]) => { if (!c.signal.aborted) { setTaxonomy(tax.attributes); apply(attrs); } })
      .catch((e) => { if (!c.signal.aborted) setError(e instanceof Error ? e.message : t("Không tải được thuộc tính.")); });
    return () => c.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productId]);

  async function run(action: () => Promise<ProductAttributes | unknown>, done: string) {
    if (busy) return;
    setBusy(true);
    try {
      const result = await action();
      if (result && typeof result === "object" && "attributes" in result) apply(result as ProductAttributes);
      toast.success(done);
    } catch (e) { toast.error(e instanceof Error ? e.message : t("Không lưu được.")); }
    finally { setBusy(false); }
  }

  if (error) return <p className="catalog-error" role="alert">{error}</p>;
  if (!taxonomy || !data) return <p className="en-status" role="status">{t("Đang tải…")}</p>;
  const saved = draftFromAttributes(data.attributes);
  const changes = changedAttributes(saved, draft);
  const hasAi = data.attributes.some((a) => a.source === "AI");
  const job = jobLine(t, data.enrichmentJobStatus, data.enrichmentJobError);
  return (
    <div>
      {taxonomy.map((attr) => {
        const badge = aiBadge(data.attributes, attr.code);
        const picked = draft[attr.code] ?? [];
        return (
          <div className="en-attr" key={attr.code}>
            <div className="en-attr-head">
              <span>{attr.viLabel}</span>
              {badge ? <span className="badge info">{t("AI gợi ý")}{badge.percent !== null ? ` ${badge.percent}%` : ""}</span> : null}
              {badge && canEdit ? (
                <button className="secondary btn-sm" type="button" disabled={busy || changes.some((c) => c.attributeCode === attr.code)}
                  onClick={() => run(() => acceptAttribute(productId, attr.code), t("Đã duyệt"))}>{t("Duyệt")}</button>
              ) : null}
            </div>
            <div className="en-chips">
              {attr.values.map((v) => (
                <button className="en-chip" type="button" key={v.valueCode} aria-pressed={picked.includes(v.valueCode)} disabled={!canEdit || busy}
                  onClick={() => setDraft((d) => toggleDraftValue(d, attr, v.valueCode))}>{v.viLabel}</button>
              ))}
            </div>
          </div>
        );
      })}
      <div className="en-actions">
        {canEdit ? (
          <>
            <button className="primary btn-sm" type="button" disabled={busy || !changes.length}
              onClick={() => run(() => saveProductAttributes(productId, changes), t("Đã lưu"))}>{t("Lưu thuộc tính")}</button>
            <button className="secondary btn-sm" type="button" disabled={busy || !hasAi || changes.length > 0}
              onClick={() => run(() => acceptAllAttributes(productId), t("Đã duyệt"))}>{t("Duyệt tất cả")}</button>
            <button className="secondary btn-sm" type="button" disabled={busy}
              onClick={() => run(() => enqueueEnrichment(productId), t("Đã xếp hàng"))}>{t("Gợi ý bằng AI")}</button>
          </>
        ) : null}
        {job ? <span className="en-status" role="status">{job}</span> : null}
      </div>
    </div>
  );
}

type LangDraft = { productName: string; description: string; locked: boolean };
const toDraft = (e: TranslationEntry): LangDraft => ({ productName: e.productName ?? "", description: e.description ?? "", locked: e.locked });

function TranslationsTab({ productId, canEdit }: { productId: string; canEdit: boolean }) {
  const t = useT();
  const toast = useToast();
  const [data, setData] = useState<ProductTranslations | null>(null);
  const [drafts, setDrafts] = useState<{ en: LangDraft; ja: LangDraft } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmAll, setConfirmAll] = useState(false);

  const apply = useCallback((next: ProductTranslations) => { setData(next); setDrafts({ en: toDraft(next.en), ja: toDraft(next.ja) }); }, []);
  useEffect(() => {
    const c = new AbortController();
    getTranslations(productId, c.signal)
      .then((next) => { if (!c.signal.aborted) apply(next); })
      .catch((e) => { if (!c.signal.aborted) setError(e instanceof Error ? e.message : t("Không tải được bản dịch.")); });
    return () => c.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productId]);

  async function run(action: () => Promise<unknown>, done: string) {
    if (busy) return;
    setBusy(true);
    try {
      const result = await action();
      if (result && typeof result === "object" && "viName" in result) apply(result as ProductTranslations);
      toast.success(done);
    } catch (e) { toast.error(e instanceof Error ? e.message : t("Không lưu được.")); }
    finally { setBusy(false); }
  }

  if (error) return <p className="catalog-error" role="alert">{error}</p>;
  if (!data || !drafts) return <p className="en-status" role="status">{t("Đang tải…")}</p>;
  const job = jobLine(t, data.jobStatus, data.jobError);
  const update = (lang: "en" | "ja", patch: Partial<LangDraft>) => setDrafts((d) => (d ? { ...d, [lang]: { ...d[lang], ...patch } } : d));
  return (
    <div className="en-panel">
      <div className="en-langs">
        <div className="en-lang">
          <h3>{t("Tiếng Việt")}</h3>
          <strong className="en-source">{data.viName}</strong>
          <p className="en-source">{data.viDescription ?? ""}</p>
        </div>
        {(["en", "ja"] as const).map((lang) => {
          const entry = data[lang];
          const draft = drafts[lang];
          return (
            <div className="en-lang" key={lang}>
              <h3>
                {lang === "en" ? t("Tiếng Anh") : t("Tiếng Nhật")}
                {entry.locked ? <span className="badge neutral">{t("Đã khóa")}</span> : null}
                {entry.needsReview ? <span className="badge low">{t("Cần xem lại")}</span> : null}
              </h3>
              <input className="catalog-input" value={draft.productName} disabled={!canEdit || busy} maxLength={255}
                aria-label={t("Tên sản phẩm")} onChange={(e) => update(lang, { productName: e.target.value })} />
              <textarea className="catalog-input" value={draft.description} disabled={!canEdit || busy}
                aria-label={t("Mô tả")} onChange={(e) => update(lang, { description: e.target.value })} />
              {canEdit ? (
                <>
                  <label className="en-status">
                    <input type="checkbox" checked={draft.locked} disabled={busy} onChange={(e) => update(lang, { locked: e.target.checked })} /> {t("Khóa bản dịch")}
                  </label>
                  <button className="primary btn-sm" type="button" disabled={busy}
                    onClick={() => run(() => saveTranslation(productId, lang, draft), t("Đã lưu"))}>{t("Lưu")}</button>
                </>
              ) : null}
            </div>
          );
        })}
      </div>
      {canEdit ? (
        <div className="en-actions">
          <button className="secondary btn-sm" type="button" disabled={busy}
            onClick={() => run(() => enqueueTranslation(productId), t("Đã xếp hàng"))}>{t("Dịch bằng AI")}</button>
          <button className="secondary btn-sm" type="button" disabled={busy}
            onClick={() => setConfirmAll(true)}>{t("Dịch tất cả sản phẩm")}</button>
          {job ? <span className="en-status" role="status">{job}</span> : null}
        </div>
      ) : null}
      <ConfirmDialog open={confirmAll} title={t("Dịch tất cả sản phẩm")} message={t("Xếp hàng dịch tất cả sản phẩm đang bán?")}
        confirmLabel={t("Xếp hàng")} cancelLabel={t("Hủy")} busy={busy}
        onConfirm={() => { setConfirmAll(false); void run(() => enqueueAllTranslations(), t("Đã xếp hàng")); }} onClose={() => setConfirmAll(false)} />
    </div>
  );
}
