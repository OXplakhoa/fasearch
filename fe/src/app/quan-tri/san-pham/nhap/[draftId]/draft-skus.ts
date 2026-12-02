import { draftVariantsOf, type AdminDraft, type AdminDraftVariant } from "@/lib/admin-catalog-client";

export type DraftSku = AdminDraftVariant & { skuId: number | null };
export type SnapshotSku = DraftSku & { skuId: number; canHide: boolean };

function records(value: unknown): Record<string, unknown>[] {
  const items: unknown[] = Array.isArray(value) ? value : [];
  return items.filter((item): item is Record<string, unknown> =>
    typeof item === "object" && item !== null && !Array.isArray(item));
}

function skuIdOf(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : null;
}

export function draftSkus(draft: AdminDraft): DraftSku[] {
  const rows = records(draft.variants);
  return draftVariantsOf({ ...draft, variants: rows }).map((row, index) => ({
    ...row,
    skuId: skuIdOf(rows[index].skuId),
  }));
}

export function draftSnapshot(draft: AdminDraft): SnapshotSku[] {
  const rows = records(draft.variantSnapshot);
  return draftVariantsOf({ ...draft, variants: rows }).flatMap((row, index) => {
    const skuId = skuIdOf(rows[index].skuId);
    return skuId === null ? [] : [{ ...row, skuId, canHide: rows[index].canHide === true }];
  });
}
