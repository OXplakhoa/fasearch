"use client";

import "@/components/admin-b/b8.css";
import { InfoHint } from "@/components/admin-b/info-hint";
import { ProductForm } from "@/components/admin-b/product-form";
import { MoneyInput } from "@/components/admin-b/money-input";
import { useT } from "@/i18n/provider";
import { useToast } from "@/components/admin-b/toast";
import { CardSkeleton } from "@/components/admin-b/skeleton";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AdminShellB } from "@/components/admin-b/admin-shell";
import {
  getCategories,
  getDraft,
  publishDraft,
  updateDraft,
  CatalogAdminError,
  type AdminDraft,
  type Category,
} from "@/lib/admin-catalog-client";
import { useAdminCan, useIsDemo } from "@/components/admin-b/use-admin-role";
import { buildSkuCombinations } from "@/lib/sku-combinations";
import { draftSkus, draftSnapshot, type DraftSku } from "./draft-skus";
import styles from "./draft-skus.module.css";

/**
 * Bản nháp sản phẩm mới (chưa có productId cho tới khi xuất bản).
 *
 * Dùng đúng hợp đồng BE v1: ảnh tải lên làm tăng draft.version nên phải đọc lại
 * bản nháp trước khi lưu/xuất bản; biến thể khai báo qua `variants` của bản nháp
 * (không gọi endpoint SKU legacy vì bản nháp chưa phải sản phẩm).
 */

export default function NewDraftPage() {
  const params = useParams<{ draftId: string }>();
  // Keyed by id: moving between drafts remounts and starts from the loading state.
  return <NewDraftContent key={params?.draftId ?? ""} />;
}

function NewDraftContent() {
  const params = useParams<{ draftId: string }>();
  const draftId = Number(params?.draftId ?? "");
  const invalidId = !Number.isSafeInteger(draftId) || draftId < 1;
  const router = useRouter();
  const toast = useToast();
  const can = useAdminCan();
  const demo = useIsDemo();
  const canEdit = !demo && can("PRODUCT_EDIT");
  const canPublish = !demo && can("PRODUCT_PUBLISH");
  const [draft, setDraft] = useState<AdminDraft | null>(null);
  const [loadState, setState] = useState<"loading" | "ready" | "error">("loading");
  const [loadMessage, setMessage] = useState("");
  const state = invalidId ? "error" : loadState;
  const message = invalidId && loadMessage === "" ? "Mã Draft chưa hợp lệ." : loadMessage;
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [colors, setColors] = useState("");
  const [sizes, setSizes] = useState("");
  const [variantEdits, setVariantEdits] = useState<DraftSku[] | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const t = useT();

  const apply = useCallback((result: { fresh: AdminDraft } | { failure: unknown }) => {
    if ("fresh" in result) {
      setDraft(result.fresh);
      setVariantEdits(null);
      setState("ready");
    } else {
      setState("error");
      setMessage(result.failure instanceof Error ? result.failure.message : "Không tải được Draft.");
    }
  }, []);

  // Event handlers (after a conflict or publish) show the loading state, then refetch.
  const load = useCallback(async () => {
    if (invalidId) return;
    setState("loading");
    apply(await getDraft(draftId).then((fresh) => ({ fresh }), (failure: unknown) => ({ failure })));
  }, [apply, draftId, invalidId]);

  // The first load is an effect; state is applied from the promise callback.
  useEffect(() => {
    if (invalidId) return;
    let live = true;
    void getDraft(draftId).then((fresh) => ({ fresh }), (failure: unknown) => ({ failure })).then((result) => {
      if (live) apply(result);
    });
    return () => { live = false; };
  }, [apply, draftId, invalidId]);

  useEffect(() => {
    const controller = new AbortController();
    getCategories(controller.signal).then(setCategories).catch(() => { if (!controller.signal.aborted) setCategories([]); });
    return () => controller.abort();
  }, []);

  // Image upload and scalar saves bump the version; the form hands back the fresh draft.
  function onDraftChange(fresh: AdminDraft) {
    if (draft && JSON.stringify(draftSkus(draft)) !== JSON.stringify(draftSkus(fresh))) {
      setVariantEdits(null);
    }
    setDraft(fresh);
  }

  const savedSkus = draft ? draftSkus(draft) : [];
  const skus = variantEdits ?? savedSkus;
  const snapshot = draft ? draftSnapshot(draft) : [];
  const snapshotById = new Map(snapshot.map((sku) => [sku.skuId, sku]));
  const keptIds = new Set(skus.map((sku) => sku.skuId));
  const removed = snapshot.filter((sku) => !keptIds.has(sku.skuId));
  const legacyLinked = draft?.productId != null && !Array.isArray(draft.variantSnapshot);

  function planSkus() {
    if (!canEdit || !draft) return;
    const colorList = colors.split(",").map((v) => v.trim()).filter(Boolean);
    const sizeList = sizes.split(",").map((v) => v.trim()).filter(Boolean);
    if (!colorList.length || !sizeList.length) {
      setMessage("Nhập ít nhất một màu và một cỡ, cách nhau bằng dấu phẩy.");
      return;
    }
    const { combinations, skippedDuplicate } = buildSkuCombinations(colorList, sizeList, skus);
    setMessage("");
    if (!combinations.length) {
      setMessage(skippedDuplicate > 0 ? `Tất cả ${skippedDuplicate} tổ hợp đã có.` : "Không có tổ hợp hợp lệ.");
      return;
    }
    setVariantEdits([...skus, ...combinations.map((c) => ({ ...c, skuId: null, barcode: null, additionalPrice: 0, stock: null }))]);
    setNotice(`Đã thêm ${combinations.length} tổ hợp vào danh sách chờ lưu${skippedDuplicate ? ` (bỏ qua ${skippedDuplicate} trùng)` : ""}.`);
  }

  async function saveVariants() {
    if (!canEdit || !draft || busy) return;
    setBusy(true); setMessage(""); setNotice("");
    try {
      const fresh = await updateDraft(draft.draftId, {
        variants: skus.map((sku) => ({
          ...sku,
          stock: draft.productId != null && sku.skuId === null && !legacyLinked ? 0 : sku.stock,
        })),
        expectedVersion: draft.version,
      });
      setDraft(fresh);
      setVariantEdits(null);
      setNotice("Đã lưu biến thể vào Draft."); toast.success("Đã lưu biến thể vào Draft.");
    } catch (failure) {
      if (failure instanceof CatalogAdminError && failure.status === 409) {
        setMessage("Draft đã đổi ở nơi khác. Đã tải lại; kiểm tra rồi lưu lại.");
        await load();
        return;
      }
      setMessage(failure instanceof Error ? failure.message : "Không lưu được biến thể.");
    } finally {
      setBusy(false);
    }
  }

  async function publish() {
    if (!canPublish || !draft || busy || variantEdits !== null) return;
    setBusy(true); setMessage(""); setNotice("");
    try {
      const result = await publishDraft(draft.draftId, draft.version);
      setNotice(`Đã Publish sản phẩm #${result.productId}.`); toast.success(`Đã Publish sản phẩm #${result.productId}.`);
      if (result.productId) {
        router.replace(`/quan-tri/san-pham/${result.productId}`);
        return; // stay busy while navigating away
      }
    } catch (failure) {
      if (failure instanceof CatalogAdminError && failure.status === 409) {
        setMessage("Draft vừa thay đổi. Đã tải lại; kiểm tra rồi Publish lại.");
        await load();
        setBusy(false);
        return;
      }
      setMessage(failure instanceof Error ? failure.message : "Không Publish được.");
    }
    setBusy(false);
  }

  const name = typeof draft?.productName === "string" && draft.productName ? draft.productName : "Draft";
  const linked = typeof draft?.productId === "number" ? draft.productId : null;

  function patchSku(index: number, change: Partial<DraftSku>) {
    setVariantEdits(skus.map((row, i) => (i === index ? { ...row, ...change } : row)));
  }

  return (
    <AdminShellB active="products" title="Sản phẩm" eyebrow="Vận hành · Draft sản phẩm">
      <Link className="back-link" href="/quan-tri/san-pham/nhap">← {t("Bản nháp")}</Link>
      {state === "loading" ? <div className="form-layout"><div className="form-main"><CardSkeleton height={160} /><CardSkeleton height={220} /></div><div className="form-side"><CardSkeleton height={320} /></div></div> : null}
      {state === "error" ? <p className="catalog-error" role="alert">{message}</p> : null}

      {state === "ready" && draft ? (
        <>
          <div className="page-head pd-head">
            <div className="page-head-title pd-title">
              <h1>{name}</h1>
              <span className="badge t-gray">Draft · v{draft.version}</span>
              {linked ? <Link className="badge t-blue" href={`/quan-tri/san-pham/${linked}`}>{t("Sản phẩm")} #{linked}</Link> : null}
              <InfoHint>Draft chưa hiển thị với khách hàng. Publish để đưa lên cửa hàng và đồng bộ AI.</InfoHint>
            </div>
            <div className="page-head-actions">
              <Link className="secondary" href={`/quan-tri/san-pham/${linked ?? draft.draftId}/xem-truoc?draftId=${draft.draftId}`}>Xem trước</Link>
              {canPublish ? <button className="primary" type="button" disabled={busy || variantEdits !== null} onClick={() => void publish()}>
                {busy ? "Đang xử lý…" : variantEdits !== null ? t("Lưu biến thể để xuất bản") : "Publish"}
              </button> : null}
            </div>
          </div>
          {message ? <p className="catalog-error" role="alert">{message}</p> : null}
          {notice ? <p className="pf-image-note" role="status">{notice}</p> : null}

          {canEdit && categories.length ? <ProductForm key={`${draft.draftId}`} mode="draft" draft={draft} categories={categories} onDraftChange={onDraftChange} /> : null}

          <section className="form-card dr-variants" aria-label="Biến thể SKU của Draft">
            <div className="pd-sku-head">
              <h2>Biến thể / SKU <span className="pd-count">{skus.length}</span><InfoHint>Khai báo trong Draft; chỉ trở thành SKU khi Publish.</InfoHint></h2>
            </div>
            {canEdit ? <>
              <div className="pf-row pf-sku-add">
                <div className="catalog-field"><label htmlFor="d-colors">Màu (cách nhau bằng dấu phẩy)</label><input id="d-colors" className="catalog-input" value={colors} onChange={(e) => setColors(e.target.value)} placeholder="Đen, Trắng" maxLength={500} /></div>
                <div className="catalog-field"><label htmlFor="d-sizes">Cỡ (cách nhau bằng dấu phẩy)</label><input id="d-sizes" className="catalog-input" value={sizes} onChange={(e) => setSizes(e.target.value)} placeholder="M, L" maxLength={500} /></div>
              </div>
              <div className="pf-inline-actions">
                <button className="secondary btn-sm" type="button" onClick={planSkus} disabled={busy}>Thêm tổ hợp</button>
                <button className="primary btn-sm" type="button" onClick={() => void saveVariants()} disabled={busy} aria-disabled={busy}>Lưu biến thể vào Draft</button>
              </div>
            </> : null}
            {skus.length > 0 ? (
              <div className="table-scroll sticky-head table-cards" tabIndex={0} aria-label="Biến thể trong Draft">
                <table className="review-orders-table fit-table">
                  <thead><tr><th>Màu</th><th>Cỡ</th><th>{t("Mã vạch")}</th><th className="num">{t("Giá cộng thêm")}</th><th className="num">{t("Tồn")}</th><th><span className="sr-only">{t("Xóa")}</span></th></tr></thead>
                  <tbody>{skus.map((v, i) => {
                    const original = v.skuId === null ? undefined : snapshotById.get(v.skuId);
                    const legacyFixed = legacyLinked && v.barcode !== null && savedSkus.some((sku) => sku.barcode === v.barcode);
                    const fixed = !canEdit || original !== undefined || legacyFixed;
                    const canRemove = canEdit && !legacyFixed && original?.canHide !== false;
                    return <tr key={v.skuId ?? `draft-${i}`}>
                      <td data-label="Màu">{canEdit && !fixed ? <input className="catalog-input" aria-label={`Màu ${i + 1}`} value={v.color ?? ""} maxLength={50} onChange={(e) => patchSku(i, { color: e.target.value.trim() ? e.target.value : null })} /> : v.color ?? "Chưa có"}</td>
                      <td data-label="Cỡ">{canEdit && !fixed ? <input className="catalog-input" aria-label={`Cỡ ${i + 1}`} value={v.size ?? ""} maxLength={50} onChange={(e) => patchSku(i, { size: e.target.value.trim() ? e.target.value : null })} /> : v.size ?? "Chưa có"}</td>
                      <td data-label={t("Mã vạch")}>{canEdit && !fixed ? <input className="catalog-input" aria-label={`${t("Mã vạch")} ${i + 1}`} value={v.barcode ?? ""} maxLength={100} onChange={(e) => patchSku(i, { barcode: e.target.value.trim() ? e.target.value : null })} /> : v.barcode ?? "—"}</td>
                      <td data-label={t("Giá cộng thêm")} className="num">{canEdit ? <MoneyInput className="catalog-input" aria-label={`${t("Giá cộng thêm")} ${i + 1}`} value={String(v.additionalPrice)} onChange={(value) => patchSku(i, { additionalPrice: Number(value) >= 0 && Number.isFinite(Number(value)) ? Number(value) : 0 })} /> : v.additionalPrice}</td>
                      <td data-label={t("Tồn")} className="num">{linked && original === undefined && !legacyFixed ? t("0 khi xuất bản") : canEdit && !fixed ? <input className="catalog-input dr-stock" type="number" min={0} step={1} aria-label={`${t("Tồn")} ${i + 1}`} value={v.stock ?? ""} onChange={(e) => patchSku(i, { stock: e.target.value === "" ? null : Math.max(0, Math.trunc(Number(e.target.value))) })} /> : v.stock ?? "—"}</td>
                      <td>{canRemove ? <button type="button" className="secondary btn-sm" disabled={busy} onClick={() => setVariantEdits(skus.filter((_, index) => index !== i))}>{t("Xóa")}</button> : null}</td>
                    </tr>;
                  })}</tbody>
                </table>
              </div>
            ) : <p className="meta">Chưa có biến thể trong Draft.</p>}
            {removed.length > 0 ? (
              <ul className={styles.removed} aria-label={t("Biến thể đã bỏ")}>
                {removed.map((sku) => (
                  <li key={sku.skuId}>
                    <span>{[sku.color, sku.size, sku.barcode].filter(Boolean).join(" · ") || `#${sku.skuId}`}</span>
                    <span className={`badge ${sku.canHide ? "t-amber" : "t-gray"}`}>
                      {sku.canHide ? t("Sẽ ẩn khi đăng") : t("SKU vẫn hiển thị")}
                    </span>
                    {canEdit ? <button type="button" className="secondary btn-sm" disabled={busy} onClick={() => setVariantEdits([...skus, sku])}>{t("Hoàn tác")}</button> : null}
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        </>
      ) : null}
    </AdminShellB>
  );
}
