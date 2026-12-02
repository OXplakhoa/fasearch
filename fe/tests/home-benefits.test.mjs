import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  normalizeOffers,
  normalizePublicOffer,
  offerDiscountLabel,
  offerValidityLabel,
} from "../src/lib/offers.ts";
import {
  isMotionEnabled,
  normalizeMotionPreference,
  readMotionPreference,
  writeMotionPreference,
} from "../src/lib/home-motion.ts";
import {
  THEME_CHOICES,
  THEME_CHOICE_LABELS,
  THEME_STORAGE_KEY,
  normalizeThemeChoice,
  readStoredTheme,
  resolveTheme,
  themeBootScript,
  writeStoredTheme,
} from "../src/lib/theme.ts";

describe("public offers contract", () => {
  it("keeps only offers with the fields the BE contract actually returns", () => {
    const offer = normalizePublicOffer({
      campaignId: 1,
      title: "Ưu đãi chào mừng",
      discountType: "PHAN_TRAM",
      discountValue: 10,
      conditionText: "Áp dụng cho mọi đơn hàng",
      startAt: "2026-11-01T04:26:53",
      endAt: "2026-12-02T04:26:53",
      code: "WELCOME2026",
    });
    assert.ok(offer);
    assert.equal(offer.code, "WELCOME2026");
    assert.equal("minOrder" in offer, false);
    assert.equal("maxDiscount" in offer, false);
  });

  it("drops malformed rows instead of inventing values", () => {
    assert.equal(normalizePublicOffer({ campaignId: 2, title: "Thiếu mã", discountValue: 5 }), null);
    assert.equal(normalizePublicOffer({ campaignId: 0, title: "Sai id", code: "X", discountValue: 5 }), null);
    assert.equal(normalizePublicOffer({ campaignId: 3, title: "Thiếu giá trị", code: "Y" }), null);
    assert.equal(normalizePublicOffer(null), null);
    const result = normalizeOffers([{ campaignId: 9, title: "Hợp lệ", code: "OK2026", discountValue: 12.5, discountType: "PHAN_TRAM" }, { bad: true }]);
    assert.equal(result.rawCount, 2);
    assert.equal(result.offers.length, 1);
  });

  it("labels discounts (including FREE_SHIP) and validity only from returned data", () => {
    const percent = normalizePublicOffer({ campaignId: 1, title: "A", code: "A1", discountType: "PHAN_TRAM", discountValue: 10 });
    const amount = normalizePublicOffer({ campaignId: 2, title: "B", code: "B1", discountType: "SO_TIEN", discountValue: 25000 });
    assert.equal(offerDiscountLabel(percent), "Giảm 10%");
    assert.match(offerDiscountLabel(amount), /25\.000/);
    assert.equal(offerDiscountLabel({ discountType: "FREE_SHIP", discountValue: 1 }), "Miễn phí giao hàng");
    assert.equal(offerValidityLabel(percent), null);
    assert.match(offerValidityLabel(normalizePublicOffer({ campaignId: 3, title: "C", code: "C1", discountValue: 1, endAt: "2026-12-02T04:26:53" })), /^Đến /);
  });
});

describe("home motion preference", () => {
  it("disables motion when the user turns it off or the device asks for reduced motion", () => {
    assert.equal(isMotionEnabled("auto", false), true);
    assert.equal(isMotionEnabled("auto", true), false);
    assert.equal(isMotionEnabled("off", false), false);
    assert.equal(isMotionEnabled("off", true), false);
  });

  it("normalizes stored values and survives blocked storage", () => {
    assert.equal(normalizeMotionPreference("off"), "off");
    assert.equal(normalizeMotionPreference("on"), "auto");
    assert.equal(normalizeMotionPreference(null), "auto");
    assert.equal(readMotionPreference({ getItem: () => "off" }), "off");
    assert.equal(readMotionPreference({ getItem: () => { throw new Error("blocked"); } }), "auto");
  });

  it("keeps the selected preference when storage writes fail", () => {
    const blocked = { setItem: () => { throw new Error("blocked"); }, getItem: () => "auto" };
    writeMotionPreference("off", blocked);
    assert.equal(readMotionPreference(blocked), "off");
    writeMotionPreference("auto", blocked);
    assert.equal(readMotionPreference(blocked), "auto");
    writeMotionPreference("auto", { setItem() {} });
  });
});

describe("studio theme choice & boot script", () => {
  it("defaults to system and preserves valid choices", () => {
    assert.equal(normalizeThemeChoice(undefined), "system");
    assert.equal(normalizeThemeChoice(null), "system");
    assert.equal(normalizeThemeChoice(""), "system");
    assert.equal(normalizeThemeChoice("neon"), "system");
    assert.equal(readStoredTheme(null), "system");
    assert.equal(normalizeThemeChoice("light"), "light");
    assert.equal(normalizeThemeChoice("dark"), "dark");
    assert.equal(normalizeThemeChoice("system"), "system");
  });

  it("reads/writes stored theme safely when storage is blocked", () => {
    assert.equal(readStoredTheme({ getItem: () => "dark" }), "dark");
    assert.equal(readStoredTheme({ getItem() { throw new Error("blocked"); } }), "system");

    const seen = [];
    assert.equal(writeStoredTheme("dark", { setItem: (k, v) => seen.push([k, v]) }), true);
    assert.deepEqual(seen, [[THEME_STORAGE_KEY, "dark"]]);
    assert.equal(writeStoredTheme("light", { setItem() { throw new Error("blocked"); } }), false);
  });

  it("resolves theme from choice + OS state and exposes Vietnamese labels", () => {
    assert.equal(resolveTheme("light", true), "light");
    assert.equal(resolveTheme("dark", false), "dark");
    assert.equal(resolveTheme("system", true), "dark");
    assert.equal(resolveTheme("system", false), "light");
    assert.deepEqual(THEME_CHOICES, ["system", "light", "dark"]);
    assert.equal(THEME_CHOICE_LABELS.system, "Theo thiết bị");
    assert.equal(THEME_CHOICE_LABELS.light, "Sáng");
    assert.equal(THEME_CHOICE_LABELS.dark, "Tối");
  });

  it("boot script sets data-theme before paint without embedding secrets", () => {
    const js = themeBootScript();
    assert.ok(js.includes(THEME_STORAGE_KEY));
    assert.ok(js.includes('setAttribute("data-theme"'));
    assert.ok(js.includes('setAttribute("data-theme-choice"'));
    assert.ok(js.includes("prefers-color-scheme: dark"));
    assert.ok(js.includes("try{"));
    assert.doesNotMatch(js, /password|token|secret/i);
  });
});
