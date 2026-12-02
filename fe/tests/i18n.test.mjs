import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { normalizeLanguage, parseLanguageCookie, routeLanguage, storefrontRoute, writeLanguageCookie, LANGUAGE_MAX_AGE, LANGUAGES } from "../src/i18n/config.ts";
import { initialLanguageMenuIndex, LANGUAGE_OPTIONS, nextLanguageMenuIndex } from "../src/i18n/language-menu.ts";
import { vi } from "../src/i18n/vi.ts";
import { en } from "../src/i18n/en.ts";
import { ja } from "../src/i18n/ja.ts";
import { errorKeys } from "../src/i18n/errors.ts";
import { createTranslator } from "../src/i18n/translate.ts";

test("language cookie defaults to Vietnamese and accepts vi, en and ja", () => {
  for (const value of [undefined, null, "", "EN", "fr", "dark", "en-US", "ja-JP"]) assert.equal(normalizeLanguage(value), "vi");
  assert.equal(normalizeLanguage("en"), "en");
  assert.equal(normalizeLanguage("ja"), "ja");
  assert.equal(parseLanguageCookie("other=en; fa-lang=en; something=vi"), "en");
  assert.equal(parseLanguageCookie("other=vi; fa-lang=ja; something=en"), "ja");
  for (const cookie of ["", "fa-lang=vi", "fa-lang=fr", "fa-language=en", "fa-lang=en=bad"]) assert.equal(parseLanguageCookie(cookie), "vi");
});

test("the selected Japanese storefront locale resolves to Vietnamese for internal routes", () => {
  for (const pathname of ["/quan-tri", "/quan-tri/don-hang", "/quan-tri/he-thong/", "/kenh-ban/pos"]) {
    assert.equal(routeLanguage("ja", storefrontRoute(pathname)), "vi");
  }
  assert.equal(routeLanguage("ja", storefrontRoute("/tai-khoan")), "ja");
  assert.equal(routeLanguage("en", storefrontRoute("/quan-tri/he-thong")), "en");
});
test("English has exactly the Vietnamese keys and matching placeholders", () => {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(vi).sort());
  for (const key of Object.keys(vi)) {
    assert.ok(en[key].trim(), key);
    assert.deepEqual([...(en[key].match(/\{\d+\}/g) ?? [])].sort(), [...(vi[key].match(/\{\d+\}/g) ?? [])].sort(), key);
  }
});
test("Japanese has exactly the English keys, nonempty values and matching placeholders", () => {
  assert.deepEqual(Object.keys(ja).sort(), Object.keys(en).sort());
  for (const [key, template] of Object.entries(en)) {
    assert.ok(ja[key].trim(), key);
    assert.deepEqual(
      [...new Set(ja[key].match(/\{\d+\}/g) ?? [])].sort(),
      [...new Set(template.match(/\{\d+\}/g) ?? [])].sort(),
      key,
    );
  }
});

test("Japanese uses its own date locale and resolves every known API error", () => {
  const t = createTranslator("ja");
  assert.equal(t.locale, "ja-JP");
  for (const [code, key] of Object.entries(errorKeys)) {
    assert.equal(t.error({ code, message: "backend text" }), ja[key], code);
  }
  assert.equal(t.error({ code: "UNKNOWN", message: "backend text" }), "backend text");
  assert.equal(t.error({ code: "toString", message: "backend text" }), "backend text");
  const stock = t.text("Lựa chọn này chỉ còn 1 đôi — bạn giảm số lượng rồi thử lại nhé.");
  assert.match(stock, /1足/);
  assert.doesNotMatch(stock, /Lựa chọn này|đôi/);
});
test("switch writes only the language cookie, never theme storage or attributes", () => {
  const writes = [];
  const target = { set cookie(value) { writes.push(value); } };
  writeLanguageCookie("en", target);
  writeLanguageCookie("ja", target);
  writeLanguageCookie("vi", target);
  assert.deepEqual(writes, ["en", "ja", "vi"].map(lang => `fa-lang=${lang}; Path=/; SameSite=Lax; Max-Age=${LANGUAGE_MAX_AGE}`));
  const source = fs.readFileSync(new URL("../src/i18n/language-switch.tsx", import.meta.url), "utf8");
  assert.match(source, /router\.refresh\(\)/);
  assert.doesNotMatch(source, /localStorage|fa-theme|data-theme|location\.|\.reload\(/);
  assert.match(source, /aria-haspopup="menu"/);
  assert.match(source, /aria-expanded=\{open\}/);
  assert.match(source, /role="menu"/);
  assert.match(source, /role="menuitemradio"/);
  assert.match(source, /aria-checked=\{checked\}/);
  assert.match(source, /"Escape"/);
});
test("language menu options and keyboard navigation indices cover vi, en and ja", () => {
  assert.deepEqual(
    LANGUAGE_OPTIONS.map((item) => [item.code, item.shortLabel, item.nativeLabel]),
    [
      ["vi", "VI", "Tiếng Việt"],
      ["en", "EN", "English"],
      ["ja", "JA", "日本語"],
    ],
  );
  assert.deepEqual(LANGUAGE_OPTIONS.map((item) => item.code), [...LANGUAGES]);
  assert.equal(initialLanguageMenuIndex("ArrowDown", "ja"), 0);
  assert.equal(initialLanguageMenuIndex("ArrowUp", "vi"), 2);
  assert.equal(initialLanguageMenuIndex("current", "vi"), 0);
  assert.equal(initialLanguageMenuIndex("current", "en"), 1);
  assert.equal(initialLanguageMenuIndex("current", "ja"), 2);
  assert.equal(nextLanguageMenuIndex(0, "ArrowDown"), 1);
  assert.equal(nextLanguageMenuIndex(2, "ArrowDown"), 0);
  assert.equal(nextLanguageMenuIndex(0, "ArrowUp"), 2);
  assert.equal(nextLanguageMenuIndex(1, "ArrowUp"), 0);
  assert.equal(nextLanguageMenuIndex(1, "Home"), 0);
  assert.equal(nextLanguageMenuIndex(0, "End"), 2);
  assert.equal(nextLanguageMenuIndex(1, "Enter"), null);
});
test("labels and known error codes translate; unknown errors keep backend text", () => {
  const t = createTranslator("en");
  assert.equal(t("Giỏ hàng, {0} sản phẩm", [3]), "Cart, 3 items");
  assert.equal(t.text("Giảm 15%"), "Save 15%");
  assert.equal(createTranslator("vi").text("Save 15%"), "Giảm 15%");
  assert.equal(t.error({ code: "INVALID_CREDENTIALS", message: "backend text" }), "Incorrect username or password.");
  assert.equal(t.error({ code: "4104", message: "backend text" }), "This voucher has expired.");
  assert.equal(t.error({ code: "FUTURE_UNKNOWN", message: "Thông báo mới từ máy chủ" }), "Thông báo mới từ máy chủ");
});

test("English counts agree in templates, UI messages and separate labels", () => {
  const enT = createTranslator("en"), viT = createTranslator("vi");
  for (const [key, singular, plural] of [
    ["{0} sao", "1 star", "2 stars"],
    ["{0} đánh giá", "1 review", "2 reviews"],
    ["{0} ngày", "1 day", "2 days"],
    ["{0} điểm", "1 point", "2 points"],
    ["Giỏ hàng, {0} sản phẩm", "Cart, 1 item", "Cart, 2 items"],
    ["Đã thêm {0} món vào giỏ của bạn.", "Added 1 item to your cart.", "Added 2 items to your cart."],
  ]) {
    assert.equal(enT(key, [1]), singular);
    assert.equal(enT(key, [2]), plural);
    assert.equal(viT(key, [1]), vi[key].replace("{0}", "1"));
  }
  assert.equal(enT("{0} sao: {1} đánh giá{2}", [1, 1, enT(", đang lọc")]), "1 star: 1 review, filter active");
  assert.equal(enT("{0} sao: {1} đánh giá{2}", [5, 0, ""]), "5 stars: 0 reviews");
  assert.equal(enT("{0} đánh giá", ["1.000"]), "1.000 reviews");
  assert.equal(enT("{0} trên 5 sao", [1]), "1 out of 5 stars");
  assert.equal(enT.text("Đã thêm 1 món vào giỏ của bạn."), "Added 1 item to your cart.");
  assert.equal(enT.text("+1 điểm"), "+1 point");
  assert.equal(enT.text("−1 điểm"), "−1 point");
  assert.equal(enT("({0} đánh giá)", [1]), "(1 review)");
  assert.equal(enT("({0} đánh giá)", [12]), "(12 reviews)");
  assert.equal(enT.count("điểm khả dụng", 1), "available point");
  assert.equal(enT.count("món", 0), "items");
  assert.equal(enT.count("lượt · Lưu trên tài khoản", 1), "search · Saved to your account");
  assert.equal(enT.count("danh mục", 1), "category");
  assert.equal(enT("Xem thêm {0} hãng", [1]), "Show 1 more brand");
  assert.equal(enT("Dùng {0} điểm", [1]), "Use 1 point");
  assert.equal(enT("Dùng {0} điểm", [100]), "Use 100 points");
  assert.equal(viT.text("Added 1 item to your cart."), "Đã thêm 1 món vào giỏ của bạn.");
  assert.equal(viT.text("1 star: 1 review, filter active"), "1 sao: 1 đánh giá, filter active");
  assert.equal(enT.text("Lựa chọn này chỉ còn 1 đôi — bạn giảm số lượng rồi thử lại nhé."), "This option: only 1 pair left. Reduce the quantity and try again.");
  assert.equal(viT.count("món", 1), "món");
  assert.equal(enT.error({code:"UNKNOWN", message:"Backend: 1 stars"}), "Backend: 1 stars");
});

test("Japanese parameterized templates and stock counters render naturally", () => {
  const jaT = createTranslator("ja");
  assert.equal(jaT("({0} đánh giá)", [12]), "（12件のレビュー）");
  assert.equal(jaT("Điểm thưởng ({0})", [100]), "ポイント（100）");
  assert.equal(jaT("Dùng {0} điểm", [100]), "100ポイントを利用する");
  assert.equal(
    jaT("{0} chỉ còn {1} {2} và giỏ của bạn đã có đủ {3} rồi.", ["この選択", 2, "đôi", 2]),
    "この選択の在庫は残り2足で、すでに2足がカートに入っています。",
  );
  assert.equal(
    jaT("{0} chỉ còn {1} {2} và giỏ của bạn đã có đủ {3} rồi.", ["この選択", 2, "sản phẩm", 2]),
    "この選択の在庫は残り2点で、すでに2点がカートに入っています。",
  );
});

test("language menu key intents: Escape/Tab close, arrows/Home/End move", async () => {
  const { languageMenuKeyIntent } = await import("../src/i18n/language-menu.ts");
  assert.equal(languageMenuKeyIntent("Escape"), "close-focus");
  assert.equal(languageMenuKeyIntent("Tab"), "close");
  for (const key of ["ArrowDown", "ArrowUp", "Home", "End"]) assert.equal(languageMenuKeyIntent(key), "move");
  assert.equal(languageMenuKeyIntent("a"), null);
});
