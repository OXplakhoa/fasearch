import test from "node:test";
import assert from "node:assert/strict";
import {
  formatIct, ictToIso, isoToIct, itemSalePrice, itemsPayload, itemsTotals, normalizeAdminCampaign, normalizeAdminItem, percentSalePrice,
  rowErrors, rowSalePrice, salePhase, shiftIctDays, slugify, validateCampaignForm,
} from "../src/lib/sale-admin.ts";
import { campaignInfoBody, campaignItemsBody } from "../src/lib/server/sale-admin-validation.ts";
import { campaignInfoChanged, campaignItemsChanged, canCloseCampaignEditor } from "../src/app/quan-tri/chien-dich-sale/editor-draft.ts";

const C = { active: true, startsAt: "2026-11-20T00:00:00+07:00", endsAt: "2026-11-30T23:59:00+07:00" };

test("phase: upcoming, live, ended, off", () => {
  assert.equal(salePhase(C, Date.parse("2026-11-19T23:59:59+07:00")), "UPCOMING");
  assert.equal(salePhase(C, Date.parse("2026-11-20T00:00:00+07:00")), "LIVE");
  assert.equal(salePhase(C, Date.parse("2026-11-30T23:58:59+07:00")), "LIVE");
  assert.equal(salePhase(C, Date.parse("2026-11-30T23:59:00+07:00")), "ENDED");
  assert.equal(salePhase({ ...C, active: false }, Date.parse("2026-11-25T00:00:00+07:00")), "OFF");
  assert.equal(salePhase({ ...C, active: false }, Date.parse("2026-12-05T00:00:00+07:00")), "ENDED");
});

test("sale price rounds to 1.000 VND like the BE", () => {
  assert.equal(percentSalePrice(650000, 30), 455000);
  assert.equal(percentSalePrice(299000, 25), 224000); // 224250
  assert.equal(percentSalePrice(399000, 33), 267000); // 267330
  assert.equal(percentSalePrice(10500, 50), 5000); // 5250 -> 5000
  assert.equal(percentSalePrice(11000, 50), 6000); // 5500 half up
  assert.equal(percentSalePrice(0, 50), 0);
  assert.equal(itemSalePrice(650000, 0, null), null);
  assert.equal(itemSalePrice(650000, 91, null), null);
  assert.equal(itemSalePrice(650000, null, 199000), 199000);
});

test("ICT conversion is independent of the browser zone", () => {
  assert.equal(isoToIct("2026-11-20T00:00:00+07:00"), "2026-11-20T00:00");
  assert.equal(isoToIct("2026-11-19T17:00:00Z"), "2026-11-20T00:00");
  assert.equal(ictToIso("2026-11-30T23:59"), "2026-11-30T23:59:00+07:00");
  assert.equal(ictToIso("2026-02-30T10:00"), null);
  assert.equal(ictToIso(""), null);
  assert.equal(shiftIctDays("2026-11-30T23:59", 1), "2026-12-01T23:59");
  assert.equal(shiftIctDays("2026-11-30T23:59", 7), "2026-12-07T23:59");
  assert.equal(formatIct("2026-11-19T17:00:00Z"), "20/11/2026 00:00");
});

test("slugify strips Vietnamese diacritics", () => {
  assert.equal(slugify("Black Friday 2026"), "black-friday-2026");
  assert.equal(slugify("  Đại hạ giá — Cuối năm!  "), "dai-ha-gia-cuoi-nam");
  assert.equal(slugify("***"), "");
});

test("campaign form validation", () => {
  const ok = { name: "BF", nameEn: "BF", slug: "bf-2026", startsAt: "2026-11-20T00:00", endsAt: "2026-11-30T23:59", active: true };
  assert.deepEqual(validateCampaignForm(ok), {});
  assert.ok(validateCampaignForm({ ...ok, endsAt: "2026-11-20T00:00" }).endsAt);
  assert.ok(validateCampaignForm({ ...ok, endsAt: "2026-11-19T00:00" }).endsAt);
  assert.ok(validateCampaignForm({ ...ok, slug: "Bad Slug" }).slug);
  assert.ok(validateCampaignForm({ ...ok, name: " " }).name);
  assert.ok(validateCampaignForm({ ...ok, startsAt: "" }).startsAt);
});

const row = (o = {}) => ({ productId: 1, productName: "A", price: 650000, imageUrl: null, percent: "30", fixedPrice: null, quota: "", sold: 0, ...o });

test("row validation: percent 1..90, quota >= sold", () => {
  assert.deepEqual(rowErrors(row()), {});
  assert.ok(rowErrors(row({ percent: "" })).percent);
  assert.ok(rowErrors(row({ percent: "0" })).percent);
  assert.ok(rowErrors(row({ percent: "91" })).percent);
  assert.deepEqual(rowErrors(row({ percent: "", fixedPrice: 199000 })), {});
  assert.ok(rowErrors(row({ percent: "", fixedPrice: 0 })).fixed);
  assert.ok(rowErrors(row({ percent: "", fixedPrice: 999999999 })).fixed);
  assert.deepEqual(rowErrors(row({ quota: "10", sold: 10 })), {});
  assert.match(rowErrors(row({ quota: "9", sold: 10 })).quota, /10/);
  assert.ok(rowErrors(row({ quota: "0" })).quota);
  assert.equal(rowSalePrice(row()), 455000);
  assert.equal(rowSalePrice(row({ percent: "", fixedPrice: 199000 })), 199000);
});

test("payload: unlimited quota is omitted, fixed price kept", () => {
  const p = itemsPayload([row(), row({ productId: 2, quota: "40" }), row({ productId: 3, percent: "", fixedPrice: 199000 })]);
  assert.deepEqual(p.items[0], { productId: 1, percentOff: 30 });
  assert.deepEqual(p.items[1], { productId: 2, percentOff: 30, quota: 40 });
  assert.deepEqual(p.items[2], { productId: 3, salePrice: 199000 });
  assert.ok(campaignItemsBody(p));
});

test("totals: any unlimited row makes the quota unlimited", () => {
  assert.deepEqual(itemsTotals([{ quota: "10", sold: 3 }, { quota: "5", sold: 1 }]), { count: 2, sold: 4, quota: 15 });
  assert.deepEqual(itemsTotals([{ quota: "10", sold: 3 }, { quota: "", sold: 0 }]), { count: 2, sold: 3, quota: null });
  assert.deepEqual(itemsTotals([]), { count: 0, sold: 0, quota: 0 });
});

test("normalizers drop malformed rows", () => {
  assert.equal(normalizeAdminCampaign({ id: 1 }), null);
  const c = normalizeAdminCampaign({ id: 1, slug: "a", name: "A", startsAt: C.startsAt, endsAt: C.endsAt, active: false, productCount: 3, maxPercent: 50 });
  assert.equal(c.active, false);
  assert.equal(c.nameEn, "A");
  assert.equal(normalizeAdminItem({ productId: 1 }), null);
  const i = normalizeAdminItem({ itemId: 9, productId: 1, productName: "A", price: 100, salePrice: 70, percentOff: 30, quota: 5, sold: 2 });
  assert.equal(i.quota, 5);
  assert.equal(normalizeAdminItem({ productId: 1, productName: "A", price: 100, salePrice: 70 }).percentOff, null);
});

test("BFF bodies are allowlisted", () => {
  const info = { slug: "bf", name: "BF", nameEn: "BF", startsAt: C.startsAt, endsAt: C.endsAt, active: false, evil: 1 };
  assert.deepEqual(campaignInfoBody(info), { slug: "bf", name: "BF", nameEn: "BF", startsAt: C.startsAt, endsAt: C.endsAt, active: false });
  assert.equal(campaignInfoBody({ ...info, slug: "Bad" }), null);
  assert.equal(campaignInfoBody({ ...info, startsAt: "2026-11-20T00:00:00" }), null);
  assert.equal(campaignItemsBody({ items: [{ productId: 1, percentOff: 30 }, { productId: 1, percentOff: 20 }] }), null);
  assert.equal(campaignItemsBody({ items: [{ productId: 1, percentOff: 95 }] }), null);
  assert.equal(campaignItemsBody({ items: [{ productId: 1, percentOff: 30, salePrice: 5 }] }), null);
  assert.equal(campaignItemsBody({ items: [{ productId: 1 }] }), null);
  assert.equal(campaignItemsBody({ items: [{ productId: 1, percentOff: 30, quota: 0 }] }), null);
  assert.deepEqual(campaignItemsBody({ items: [] }), { items: [] });
});

test("campaign close checks both drafts, skips confirmation when clean, and blocks during saves", () => {
  const savedInfo = { name: "Sale", nameEn: "Sale", slug: "sale", startsAt: "2026-11-29T09:00", endsAt: "2026-12-01T09:00", active: true };
  const savedItems = [{ productId: 3, percent: "20", quota: "", fixedPrice: null, retired: false, sold: 0 }];
  assert.equal(campaignInfoChanged({ ...savedInfo, name: "  Sale " }, savedInfo), false);
  assert.equal(campaignItemsChanged([{ ...savedItems[0], sold: 1, imageUrl: "photo", percent: "020" }], savedItems), false);
  const editedInfo = { ...savedInfo, active: false };
  const editedItems = [{ ...savedItems[0], quota: "25" }];
  let prompts = 0;
  const dismiss = ({ busy = false, dirtyInfo = false, dirtyItems = false, discard = false } = {}) =>
    canCloseCampaignEditor({ busy, dirtyInfo, dirtyItems, confirmDiscard: () => { prompts += 1; return discard; } });

  const dirtyInfo = campaignInfoChanged(editedInfo, savedInfo);
  const dirtyItems = campaignItemsChanged(editedItems, savedItems);
  assert.equal(dismiss({ dirtyInfo }), false);
  assert.equal(dismiss({ dirtyItems, discard: true }), true);
  assert.equal(dismiss({ busy: true, dirtyInfo, dirtyItems }), false);
  assert.equal(dismiss({
    dirtyInfo: campaignInfoChanged(editedInfo, { ...editedInfo }),
    dirtyItems: campaignItemsChanged(editedItems, [...editedItems]),
  }), true);
  assert.equal(prompts, 2);
});
