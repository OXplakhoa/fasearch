import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  appliedBenefitsChanged,
  benefitErrorMessage,
  canonicalVoucherCode,
  discountKindLabel,
  formatVnDateTime,
  loyaltyActionLabel,
  loyaltyHistoryAmount,
  loyaltySignedPoints,
  splitPayable,
  validatePointsInput,
} from "../src/lib/benefits.ts";
import {
  RECALC_REASONS,
  ledgerTypeLabel,
  reasonLabel,
} from "../src/lib/admin-loyalty-client.ts";
import {
  fetchCurrentLoyaltyPolicy,
  fetchLoyaltyPolicy,
  fetchLoyaltyPolicyHistory,
  fetchOwnLoyalty,
  fetchOwnLoyaltyHistory,
  fetchTierList,
  openLegacyBalance,
  updateLoyaltyPolicy,
  updateTierThreshold,
} from "../src/lib/benefits-client.ts";
import { policyBody, positiveId, tierBody } from "../src/lib/server/loyalty-validation.ts";
import { envelope, jsonResponse, withFetch } from "./helpers/fetch-mock.mjs";

const TEST_LOYALTY = {
  customerId: 1, balancePoints: 120, heldPoints: 20, availablePoints: 100,
  cumulativePaidSales: 1500000, salesTierId: 2, salesTierName: "Bạc", salesTierStatus: "KNOWN",
  openingRecorded: true, policyStatus: "ENABLED", currentPolicyId: 7, currentPolicyVersion: 2,
};
const TEST_POLICY = {
  policyId: 9, version: 2, earnCurrencyPerPoint: 10000, redeemCurrencyPerPoint: 1000,
  status: "ENABLED", createdAt: "2026-11-01T00:00:00",
};

describe("benefits pure logic", () => {
  it("canonicalVoucherCode trims/uppercases and rejects empty/bad charset/overlong", () => {
    assert.equal(canonicalVoucherCode("  welcome2026 "), "WELCOME2026");
    assert.throws(() => canonicalVoucherCode("   "), /Nhập mã/);
    assert.throws(() => canonicalVoucherCode("SALE 30%"), /1–32/);
    assert.throws(() => canonicalVoucherCode("A".repeat(33)), /1–32/);
  });

  it("validatePointsInput enforces bounds and integer values", () => {
    assert.equal(validatePointsInput("", 100), 0);
    assert.equal(validatePointsInput("20", 100, { remainingMerch: 150000, giaTriDiem: 1000 }), 20);
    assert.throws(() => validatePointsInput("2.5", 100), /nguyên/);
    assert.throws(() => validatePointsInput("-1", 100), /nguyên/);
    assert.throws(() => validatePointsInput("101", 100), /khả dụng/);
    assert.throws(() => validatePointsInput("200", 500, { remainingMerch: 150000, giaTriDiem: 1000 }), /tiền hàng/);
    assert.throws(() => validatePointsInput("30", 500, { allowedMax: 20 }), /tối đa 20/);
  });

  it("loyaltySignedPoints & loyaltyHistoryAmount preserve direction and ADJUST signs", () => {
    assert.equal(loyaltySignedPoints("REDEEM", 5), -5);
    assert.equal(loyaltySignedPoints("HOLD", 5), -5);
    assert.equal(loyaltySignedPoints("EARN", 5), 5);
    assert.equal(loyaltySignedPoints("RELEASE", 5), 5);
    assert.equal(loyaltySignedPoints("OPENING", 5), 0);
    assert.equal(loyaltySignedPoints("ADJUST", -30), -30);
    assert.equal(loyaltySignedPoints("ADJUST", 12), 12);

    assert.equal(loyaltyActionLabel("RELEASE"), "Trả lại điểm tạm giữ");
    assert.equal(loyaltyActionLabel("OPENING"), "Số dư mở đầu");
    assert.equal(loyaltyActionLabel("ADJUST"), "Điều chỉnh bởi cửa hàng");

    assert.deepEqual(loyaltyHistoryAmount("EARN", 50), { text: "+50 điểm", direction: "up" });
    assert.deepEqual(loyaltyHistoryAmount("RELEASE", 20), { text: "+20 điểm", direction: "up" });
    assert.deepEqual(loyaltyHistoryAmount("HOLD", 20), { text: "−20 điểm", direction: "down" });
    assert.deepEqual(loyaltyHistoryAmount("REDEEM", 20), { text: "−20 điểm", direction: "down" });
    assert.deepEqual(loyaltyHistoryAmount("OPENING", 184), { text: "+184 điểm", direction: "flat" });
    assert.deepEqual(loyaltyHistoryAmount("ADJUST", -30), { text: "−30 điểm", direction: "down" });
    assert.deepEqual(loyaltyHistoryAmount("ADJUST", 12), { text: "+12 điểm", direction: "up" });
  });

  it("splitPayable, labels, dates, and benefitErrorMessage", () => {
    assert.equal(splitPayable(200000, 30000, 20000), 150000);
    assert.equal(splitPayable(10000, 8000, 5000), 0);
    assert.equal(discountKindLabel("PHAN_TRAM"), "theo đơn");
    assert.equal(discountKindLabel("SO_TIEN"), "cố định");

    assert.match(benefitErrorMessage(400, "VOUCHER_EXPIRED", "x"), /hết hạn/);
    assert.match(benefitErrorMessage(400, "POLICY_DISABLED", "x"), /tạm dừng/);
    assert.match(benefitErrorMessage(400, "VOUCHER_MISMATCH", "x"), /không áp dụng/);
    assert.match(benefitErrorMessage(409, "INSUFFICIENT_POINTS", "x"), /vượt quá/);
    assert.match(benefitErrorMessage(409, "4204", "x"), /vượt quá/);
    assert.match(benefitErrorMessage(409, "4206", "x"), /Chính sách đã đổi/);
    assert.match(benefitErrorMessage(409, "4208", "x"), /vừa thay đổi/);
    assert.match(benefitErrorMessage(409, null, "x"), /Kiểm tra lại giỏ hàng/);

    assert.equal(appliedBenefitsChanged("FEE2E10", 2, "FEE2E10", 2), false);
    assert.equal(appliedBenefitsChanged(null, 0, null, 0), false);
    assert.equal(appliedBenefitsChanged("OTHER", 2, "FEE2E10", 2), true);
    assert.equal(appliedBenefitsChanged("FEE2E10", 5, "FEE2E10", 2), true);
    assert.equal(appliedBenefitsChanged(null, 0, "FEE2E10", 0), true);

    assert.match(formatVnDateTime("2026-11-05T08:04:09"), /^\d{2}\/11\/2026 \d{2}:\d{2}$/);
    assert.equal(formatVnDateTime("not-a-date"), "not-a-date");
  });

  it("admin loyalty labels translate every ledger type and reason", () => {
    for (const t of ["OPENING", "HOLD", "RELEASE", "REDEEM", "EARN", "ADJUST"]) assert.notEqual(ledgerTypeLabel(t), t);
    assert.equal(reasonLabel("BOI_THUONG"), "Bồi thường");
    assert.equal(reasonLabel("TINH_LAI_DON"), "Tính lại điểm cho đơn");
    assert.equal(reasonLabel(null), null);
    assert.ok(RECALC_REASONS.ALREADY_EARNED);
  });
});

describe("benefits client adapters", () => {
  it("own loyalty maps contract balance and preserves null coverage", () =>
    withFetch(
      async (url) => {
        assert.equal(url, "/api/customer-commerce/loyalty");
        return jsonResponse(envelope(TEST_LOYALTY));
      },
      async () => {
        const me = await fetchOwnLoyalty();
        assert.equal(me.customerId, 1);
        assert.equal(me.balance.availablePoints, 100);
        assert.equal(me.balance.cumulativePaidSales, 1500000);
        assert.equal(me.balance.policyStatus, "ENABLED");

        globalThis.fetch = async () =>
          jsonResponse(
            envelope({
              ...TEST_LOYALTY,
              availablePoints: null,
              cumulativePaidSales: null,
              salesTierId: null,
              salesTierName: null,
              salesTierStatus: "HISTORY_UNKNOWN",
              openingRecorded: false,
              policyStatus: "UNCONFIGURED",
              currentPolicyId: null,
              currentPolicyVersion: null,
            }),
          );
        const unknown = await fetchOwnLoyalty();
        assert.equal(unknown.balance.availablePoints, null);
        assert.equal(unknown.balance.cumulativePaidSales, null);
        assert.equal(unknown.balance.salesTierStatus, "HISTORY_UNKNOWN");
      },
    ));

  it("history maps ledger entries and accepts empty pages", () =>
    withFetch(
      async () =>
        jsonResponse(
          envelope({
            content: [{ entryId: 1, type: "EARN", points: 120, orderId: 9, occurredAt: "2026-10-18T00:00:00" }],
            pageNumber: 0,
            pageSize: 20,
            totalElements: 1,
            totalPages: 1,
            last: true,
          }),
        ),
      async () => {
        const pg = await fetchOwnLoyaltyHistory("page=0&size=20");
        assert.deepEqual(pg.data, [{ entryId: 1, type: "EARN", points: 120, orderId: 9, occurredAt: "2026-10-18T00:00:00" }]);
        globalThis.fetch = async () =>
          jsonResponse(envelope({ content: [], pageNumber: 0, pageSize: 20, totalElements: 0, totalPages: 0, last: true }));
        assert.deepEqual((await fetchOwnLoyaltyHistory("page=0&size=20")).data, []);
      },
    ));

  it("policy adapters read current, paged history, empty list, errors, and PUT updates", () => {
    const calls = [];
    return withFetch(
      async (url, init) => {
        calls.push({ url: String(url), method: init?.method ?? "GET", body: init?.body });
        if (url === "/api/admin/loyalty/policies/current") return jsonResponse(envelope(TEST_POLICY));
        if (url === "/api/admin/loyalty/policies?page=3&size=10") {
          return jsonResponse(envelope({ content: [TEST_POLICY], pageNumber: 3, pageSize: 10, totalElements: 31, totalPages: 4, last: true }));
        }
        if (url === "/api/admin/loyalty/policies?page=0&size=20") {
          return jsonResponse(envelope({ content: [], pageNumber: 0, pageSize: 20, totalElements: 0, totalPages: 0, last: true }));
        }
        if (url === "/api/admin/loyalty/policies/3" && init?.method === "PUT") {
          return jsonResponse(envelope({ policyId: 3, version: 4, earnCurrencyPerPoint: 50000, redeemCurrencyPerPoint: 1000, status: "ENABLED", createdAt: "2026-10-18T00:00:00" }));
        }
        return jsonResponse({ success: false, message: "denied" }, 403);
      },
      async () => {
        assert.equal((await fetchCurrentLoyaltyPolicy()).policyId, 9);
        const page = await fetchLoyaltyPolicyHistory(3);
        assert.deepEqual([page.rows.length, page.totalPages, page.totalElements], [1, 4, 31]);
        assert.deepEqual(await fetchLoyaltyPolicy(), []);

        const updated = await updateLoyaltyPolicy(3, { version: 3, earnCurrencyPerPoint: 50000, redeemCurrencyPerPoint: 1000, status: "ENABLED" });
        assert.equal(updated.status, "ENABLED");
        const put = calls.find((c) => c.method === "PUT");
        assert.match(put.body, /"version":3/);
        assert.match(put.body, /"earnCurrencyPerPoint":50000/);

        globalThis.fetch = async () => jsonResponse(envelope(null));
        assert.equal(await fetchCurrentLoyaltyPolicy(), null);
        globalThis.fetch = async () => jsonResponse({ success: false, code: 404, message: "missing", result: null }, 404);
        await assert.rejects(fetchLoyaltyPolicy(), /missing/);
      },
    );
  });

  it("tier discovery, threshold update (without /api/auth/csrf), and opening balance", () => {
    const calls = [];
    return withFetch(
      async (url, init) => {
        calls.push({ url: String(url), method: init?.method ?? "GET", body: init?.body });
        if (url === "/api/admin/loyalty/tiers") {
          return jsonResponse(
            envelope([
              { tierId: 1, name: "Đồng", minimumCumulativePaidSales: null, version: 1 },
              { tierId: 3, name: "Vàng", minimumCumulativePaidSales: null, version: 0 },
            ]),
          );
        }
        if (url === "/api/admin/loyalty/tiers/3") {
          return jsonResponse(envelope({ tierId: 3, name: "Bạc", minimumCumulativePaidSales: 500000, version: 2 }));
        }
        return jsonResponse(envelope({ customerId: 5, openingRecorded: true, openingPoints: 120, entryId: 9, occurredAt: "2026-10-18T00:00:00" }));
      },
      async () => {
        const tiers = await fetchTierList();
        assert.equal(tiers.length, 2);
        assert.equal(tiers[0].name, "Đồng");
        assert.equal(tiers[1].version, 0);

        const tier = await updateTierThreshold(3, 1, 500000);
        assert.equal(tier.version, 2);
        assert.equal(calls.some((c) => c.url.endsWith("/api/auth/csrf")), false);
        const put = calls.find((c) => c.method === "PUT");
        assert.match(put.body, /"version":1/);
        assert.match(put.body, /"minimumCumulativePaidSales":500000/);

        await openLegacyBalance(5);
        const post = calls.find((c) => c.method === "POST");
        assert.match(post.body, /"customerId":5/);
      },
    );
  });
});

describe("loyalty BFF validation", () => {
  it("new policy defaults to DISABLED and updates require valid version and status", () => {
    assert.deepEqual(policyBody({ earnCurrencyPerPoint: 50000, redeemCurrencyPerPoint: 1000, injectedRole: "ADMIN" }, true), {
      earnCurrencyPerPoint: 50000, redeemCurrencyPerPoint: 1000, status: "DISABLED",
    });
    assert.deepEqual(policyBody({ version: 2, earnCurrencyPerPoint: 50000.25, redeemCurrencyPerPoint: 1000, status: "ENABLED" }, false), {
      earnCurrencyPerPoint: 50000.25, redeemCurrencyPerPoint: 1000, status: "ENABLED", version: 2,
    });
    for (const body of [
      { version: 0, earnCurrencyPerPoint: 1, redeemCurrencyPerPoint: 1, status: "DISABLED" },
      { version: 1, earnCurrencyPerPoint: 1, redeemCurrencyPerPoint: 1.001, status: "DISABLED" },
      { version: 1, earnCurrencyPerPoint: 0, redeemCurrencyPerPoint: 1, status: "DISABLED" },
      { version: 1, earnCurrencyPerPoint: 1, redeemCurrencyPerPoint: 1, status: "AUTO" },
    ]) assert.equal(policyBody(body, false), null);
  });

  it("tier writes accept version 0 and positive versions with nonnegative currency threshold", () => {
    assert.deepEqual(tierBody({ version: 0, minimumCumulativePaidSales: 0 }), { version: 0, minimumCumulativePaidSales: 0 });
    assert.deepEqual(tierBody({ version: 3, minimumCumulativePaidSales: 2500000.5 }), { version: 3, minimumCumulativePaidSales: 2500000.5 });
    assert.equal(tierBody({ version: 1, minimumCumulativePaidSales: -1 }), null);
    assert.equal(tierBody({ version: 1.5, minimumCumulativePaidSales: 1 }), null);
    assert.equal(tierBody({ version: 1, minimumCumulativePaidSales: 1.234 }), null);
  });

  it("path ids reject zero, leading-zero, unsafe, and nonnumeric values", () => {
    assert.equal(positiveId("42"), 42);
    for (const value of ["0", "01", "-1", "1.5", "9007199254740992", "admin"]) assert.equal(positiveId(value), null);
  });
});
