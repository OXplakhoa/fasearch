import assert from "node:assert/strict";
import test from "node:test";
import { fetchCampaigns, normalizeCampaign } from "../src/lib/promotions-client.ts";
import { campaignBody, codeBody } from "../src/lib/server/promotions-validation.ts";
import { envelope, jsonResponse, withFetch } from "./helpers/fetch-mock.mjs";

const campaign = {
  maKm: 3,
  tenCtkm: "Mùa mới",
  loaiGiam: "PHAN_TRAM",
  giaTriGiam: 10,
  ngayBatDau: "2026-10-30T00:00:00",
  ngayKetThuc: "2026-11-30T23:59:59",
  dieuKienApDung: null,
  trangThai: "TAM_DUNG",
  phienBan: 2,
  maSpApDung: [1, 4],
  codes: [{ maVoucher: 8, maKm: 3, maCode: "SAVE10", soLuongPhatHanh: 10, daSuDung: 2, soLuongGiuCho: 1, trangThai: "ACTIVE", revision: 0 }],
  rules: { minimumSubtotal: 150000, maximumDiscount: 50000, customerUseLimit: 2, excludeSaleItems: true },
};

test("campaign response normalization preserves server-owned code usage", () => {
  assert.deepEqual(normalizeCampaign(campaign), campaign);
  assert.deepEqual(normalizeCampaign({ ...campaign, codes: [] }).codes, []);
});

test("campaign detail requires the exact code/usage snapshot rather than inventing defaults", () => {
  assert.throws(() => normalizeCampaign({ ...campaign, codes: undefined }), /trục trặc/);
  assert.throws(() => normalizeCampaign({ ...campaign, codes: [{ ...campaign.codes[0], soLuongGiuCho: undefined }] }), /trục trặc/);
});

test("campaign list parses the actual PageResponse last key and rejects missing last", async () => {
  const wirePage = { content: [campaign], pageNumber: 0, pageSize: 10, totalElements: 1, totalPages: 1, last: true };
  await withFetch(
    async () => jsonResponse(envelope(wirePage)),
    async () => {
      const page = await fetchCampaigns("page=0&size=10");
      assert.deepEqual(page, { data: [campaign], page: 0, size: 10, totalElements: 1, totalPages: 1, isLast: true });
    },
  );

  const badPage = { content: [campaign], pageNumber: 0, pageSize: 10, totalElements: 1, totalPages: 1, isLast: true };
  await withFetch(
    async () => jsonResponse(envelope(badPage)),
    async () => {
      await assert.rejects(fetchCampaigns("page=0&size=10"), (error) => error.code === "INVALID_RESPONSE");
    },
  );
});

test("campaign without rules gets the open defaults; invalid rules are rejected", () => {
  const legacy = { ...campaign };
  delete legacy.rules;
  assert.deepEqual(normalizeCampaign(legacy).rules, { minimumSubtotal: null, maximumDiscount: null, customerUseLimit: null, excludeSaleItems: false });
  assert.throws(() => normalizeCampaign({ ...campaign, rules: { ...campaign.rules, minimumSubtotal: 0 } }), /trục trặc/);
  assert.throws(() => normalizeCampaign({ ...campaign, rules: { ...campaign.rules, excludeSaleItems: "yes" } }), /trục trặc/);
});

test("campaign validation preserves HCM wall time, FREE_SHIP, and whitelists contract DTO", () => {
  const input = {
    tenCtkm: "  Giảm hè  ",
    loaiGiam: "PHAN_TRAM",
    giaTriGiam: 10,
    ngayBatDau: "2026-10-31T00:00:00",
    ngayKetThuc: "2026-11-30T23:59:59",
    maSpApDung: [7, 9],
  };
  assert.deepEqual(campaignBody({ ...input, admin: true, phienBan: 45 }, true), {
    tenCtkm: "Giảm hè",
    loaiGiam: "PHAN_TRAM",
    giaTriGiam: 10,
    ngayBatDau: input.ngayBatDau,
    ngayKetThuc: input.ngayKetThuc,
    maSpApDung: [7, 9],
  });
  assert.equal(campaignBody({ ...input, ngayBatDau: "2026-10-31T00:00:00Z" }, true), null);
  assert.equal(campaignBody({ ...input, giaTriGiam: 101 }, true), null);
  assert.deepEqual(campaignBody({ phienBan: 2, trangThai: "TAM_DUNG" }, false), { phienBan: 2, trangThai: "TAM_DUNG" });
  assert.equal(campaignBody({ trangThai: "TAM_DUNG" }, false), null);

  assert.equal(campaignBody({ ...input, tenCtkm: "Free shipping", loaiGiam: "FREE_SHIP", giaTriGiam: 1 }, true)?.loaiGiam, "FREE_SHIP");
  assert.equal(campaignBody({ phienBan: 0, loaiGiam: "FREE_SHIP", giaTriGiam: 1 }, false)?.loaiGiam, "FREE_SHIP");
});

test("code issuance validates Java-character limit and nullable positive quota", () => {
  assert.deepEqual(codeBody({ maCode: " summer10 ", soLuongPhatHanh: null }), { maCode: "SUMMER10", soLuongPhatHanh: null });
  assert.equal(codeBody({ maCode: "x".repeat(51), soLuongPhatHanh: 1 }), null);
  assert.equal(codeBody({ maCode: "VALID", soLuongPhatHanh: 0 }), null);
  assert.equal(codeBody({ maCode: "VALID" }), null);
});
