import type { CampaignForm, ItemRow } from "./sale-admin";

export function campaignInfoChanged(form: CampaignForm, saved: CampaignForm): boolean {
  return form.name.trim() !== saved.name.trim()
    || form.nameEn.trim() !== saved.nameEn.trim()
    || form.slug !== saved.slug
    || form.startsAt !== saved.startsAt
    || form.endsAt !== saved.endsAt
    || form.active !== saved.active;
}

export function campaignItemsChanged(rows: ItemRow[], saved: ItemRow[]): boolean {
  return rows.length !== saved.length || rows.some((row, index) => {
    const previous = saved[index];
    const sameNumber = (a: string, b: string) => a === b || (a !== "" && b !== "" && Number(a) === Number(b));
    return row.productId !== previous.productId
      || row.retired !== previous.retired
      || row.fixedPrice !== previous.fixedPrice
      || !sameNumber(row.percent, previous.percent)
      || !sameNumber(row.quota, previous.quota);
  });
}

export function canCloseCampaignEditor({ busy, dirtyInfo, dirtyItems, confirmDiscard }: {
  busy: boolean;
  dirtyInfo: boolean;
  dirtyItems: boolean;
  confirmDiscard: () => boolean;
}): boolean {
  return !busy && (!(dirtyInfo || dirtyItems) || confirmDiscard());
}
