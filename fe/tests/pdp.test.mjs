import assert from "node:assert/strict";
import test, { describe } from "node:test";
import {
  cartStockAlertText,
  cartUnitForCategory,
  isStockShortageFailure,
  remainingForSku,
} from "../src/lib/pdp-cart-stock.ts";
import { CommerceError, STOCK_OUT_MESSAGE } from "../src/lib/customer-commerce.ts";
import { axisLabel, isColorValue, isPlaceholder, isSizeValue, resolveSelection } from "../src/lib/variant-select.ts";
import { startQuantityHold } from "../src/lib/quantity-hold.ts";

describe("PDP cart-stock helpers", () => {
  test("unit is pairs only for shoes", () => {
    assert.equal(cartUnitForCategory("Giày"), "đôi");
    assert.equal(cartUnitForCategory("Giày thể thao"), "đôi");
    assert.equal(cartUnitForCategory("Áo"), "sản phẩm");
    assert.equal(cartUnitForCategory(null), "sản phẩm");
    assert.equal(cartUnitForCategory(undefined), "sản phẩm");
  });

  test("remainingForSku clamps, goes negative when cart exceeds stock, and stays null without stock", () => {
    assert.equal(remainingForSku(6, 6), 0);
    assert.equal(remainingForSku(6, 2), 4);
    assert.equal(remainingForSku(0, 0), 0);
    assert.equal(remainingForSku(6, 7), -1);
    assert.equal(remainingForSku(null, 0), null);
    assert.equal(remainingForSku(undefined, 3), null);
  });

  test("detects only the normalized stock-shortage messages", () => {
    assert.equal(isStockShortageFailure(new CommerceError(STOCK_OUT_MESSAGE, 400)), true);
    assert.equal(isStockShortageFailure(new CommerceError("Chỉ còn 2 sản phẩm cho lựa chọn này — bạn giảm số lượng rồi thử lại nhé.", 400)), true);
    assert.equal(isStockShortageFailure(new CommerceError("Hết hàng", 400, "INSUFFICIENT_STOCK")), true);
    assert.equal(isStockShortageFailure(new CommerceError("INSUFFICIENT_STOCK", 400)), true);
    assert.equal(isStockShortageFailure(new CommerceError("Không thêm được vào giỏ. Thử lại.", 400)), false);
    assert.equal(isStockShortageFailure(new Error("boom")), false);
    assert.equal(isStockShortageFailure(null), false);
  });

  test("alert text names size, stock and the full cart", () => {
    assert.equal(cartStockAlertText({ size: "41", available: 6, inCart: 6, unit: "đôi" }), "Size 41 chỉ còn 6 đôi và giỏ của bạn đã có đủ 6 rồi.");
    assert.equal(cartStockAlertText({ size: "M", available: 2, inCart: 2, unit: "sản phẩm" }), "Size M chỉ còn 2 sản phẩm và giỏ của bạn đã có đủ 2 rồi.");
    assert.equal(cartStockAlertText({ size: "41", available: 6, inCart: 2, unit: "đôi" }), "Size 41 chỉ còn 6 đôi — bạn giảm số lượng rồi thử lại nhé.");
    assert.equal(cartStockAlertText({ size: null, available: 1, inCart: 1, unit: "sản phẩm" }), "Lựa chọn này chỉ còn 1 sản phẩm và giỏ của bạn đã có đủ 1 rồi.");
  });
});

describe("variant selection", () => {
  const V = (skuId, color, size, additionalPrice = 0) => ({ skuId, productId: 1, color, size, additionalPrice });

  test("isPlaceholder flags provider sentinels and keeps real values", () => {
    assert.equal(isPlaceholder(null), true);
    assert.equal(isPlaceholder(""), true);
    assert.equal(isPlaceholder("Default Title"), true);
    assert.equal(isPlaceholder("Không xác định"), true);
    assert.equal(isPlaceholder("unknown"), true);
    assert.equal(isPlaceholder("Đen"), false);
    assert.equal(isPlaceholder("M"), false);
    assert.equal(isPlaceholder("Dù"), false);
  });

  test("resolveSelection handles sentinels, single dimensions, ambiguity, and duplicates", () => {
    const r3124 = resolveSelection([V(16094, "Default Title", "Không xác định")], "", "");
    assert.equal(r3124.colors.length, 0);
    assert.equal(r3124.sizes.length, 0);
    assert.equal(r3124.selected?.skuId, 16094);
    assert.equal(r3124.needColor, false);
    assert.equal(r3124.needSize, false);
    assert.equal(r3124.ambiguous, false);

    const rMulti = resolveSelection([V(1, "Default Title", "Không xác định"), V(2, "Default Title", "Không xác định"), V(3, "Default Title", "Không xác định")], "", "");
    assert.equal(rMulti.selected, undefined);
    assert.equal(rMulti.candidates.length, 3);
    assert.equal(rMulti.ambiguous, true);

    const r2193 = resolveSelection([V(1, null, "35"), V(2, null, "36"), V(3, null, "37")], "", "");
    assert.equal(r2193.colors.length, 0);
    assert.equal(r2193.selected, undefined);
    assert.equal(r2193.needSize, true);
    assert.equal(resolveSelection([V(1, null, "35"), V(2, null, "36")], "", "36").selected?.skuId, 2);

    const rSoleColor = resolveSelection([V(1, "Dù", "M"), V(2, "Dù", "L")], "", "");
    assert.equal(rSoleColor.effColor, "Dù");
    assert.equal(rSoleColor.needColor, false);
    assert.equal(rSoleColor.needSize, true);
    assert.equal(rSoleColor.selected, undefined);

    assert.equal(resolveSelection([V(1, "Dù", "M"), V(2, "Da", "M")], "", "").needColor, true);
    assert.equal(resolveSelection([V(7, "Dù", "M")], "", "").selected?.skuId, 7);

    const rDup = resolveSelection([V(1, "Đen", "M"), V(2, "Đen", "M")], "Đen", "M");
    assert.equal(rDup.candidates.length, 2);
    assert.equal(rDup.selected, undefined);
    assert.equal(rDup.ambiguous, false);

    assert.equal(resolveSelection([V(1, "Dù", "M"), V(2, "Dù", "L"), V(3, "Da", "M")], "Da", "M").selected?.skuId, 3);
  });

  test("axisLabel & value classifiers avoid fake Màu/Kích cỡ labels", () => {
    assert.equal(axisLabel(["Đen", "Trắng"], "color"), "Màu");
    assert.equal(axisLabel(["Xanh Navy", "Kem (Chấm Bi)"], "color"), "Màu");
    assert.equal(axisLabel(["Black", "White"], "color"), "Màu");
    assert.equal(axisLabel(["M", "L", "XL"], "size"), "Kích cỡ");
    assert.equal(axisLabel(["36", "42.5", "Freesize"], "size"), "Kích cỡ");
    assert.equal(axisLabel(["Đặt hàng trong 2 tuần (cọc 20%)", "Đặt hàng trong 1 tuần (cọc 40%)"], "color"), "Tuỳ chọn");
    assert.equal(axisLabel(["Đen", "Đặt hàng trong 1 tuần (cọc 40%)"], "color"), "Tuỳ chọn");
    assert.equal(axisLabel(["Đợt 1", "Đợt 2"], "size"), "Phiên bản");

    assert.equal(isColorValue("Trắng"), true);
    assert.equal(isColorValue("TRẮNG"), true);
    assert.equal(isColorValue("XANH DƯƠNG"), true);
    assert.equal(isColorValue("Ve chai"), true);
    assert.equal(isColorValue("Đặt hàng trong 2 tuần (cọc 20%)"), false);
    assert.equal(isColorValue("Cái"), false);
    assert.equal(isColorValue(""), false);
    assert.equal(isColorValue(null), false);

    assert.equal(isSizeValue("M"), true);
    assert.equal(isSizeValue("42.5"), true);
    assert.equal(isSizeValue("Freesize"), true);
    assert.equal(isSizeValue("Đợt 1"), false);
    assert.equal(isSizeValue("Không xác định"), false);
  });
});

describe("quantity hold repeater", () => {
  function fakeTimer() {
    let pending;
    return {
      delays: [],
      schedule(callback, delay) {
        assert.equal(pending, undefined);
        this.delays.push(delay);
        pending = callback;
        return () => { pending = undefined; };
      },
      tick() {
        const callback = pending;
        pending = undefined;
        callback?.();
      },
    };
  }

  test("waits, accelerates to a floor, and stops at the stock limit", () => {
    const clock = fakeTimer();
    let quantity = 1;
    startQuantityHold(() => ++quantity < 10, clock.schedule.bind(clock));
    assert.equal(quantity, 1);
    for (let i = 0; i < 12; i += 1) clock.tick();
    assert.equal(quantity, 10);
    assert.deepEqual(clock.delays, [400, 240, 200, 165, 135, 110, 90, 90, 90]);
  });

  test("cancellation clears pending work before and during repeats", () => {
    const clock = fakeTimer();
    let steps = 0;
    const step = () => { steps += 1; return true; };
    startQuantityHold(step, clock.schedule.bind(clock))();
    clock.tick();
    assert.equal(steps, 0);
    const stop = startQuantityHold(step, clock.schedule.bind(clock));
    clock.tick();
    stop();
    stop();
    clock.tick();
    assert.equal(steps, 1);
  });
});
