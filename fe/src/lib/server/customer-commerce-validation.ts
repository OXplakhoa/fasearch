import { DEFAULT_WEIGHT_PER_ITEM_GRAM } from "../customer-commerce.ts";
import type { DemoQuoteItem } from "../customer-cart-mode.ts";
import { isVnPhone } from "../phone-vn.ts";
export type CheckoutBodyResult =
  | { ok: true; body: Record<string, unknown> }
  | { ok: false; message: string; status: number; code: string };

const invalid = (message: string, code = "INVALID_REQUEST"): CheckoutBodyResult => ({ ok: false, message, status: 400, code });

export const MAX_SELECTED_SKUS = 200;
export const MAX_SHIPPING_QUOTE_QUANTITY = 999;
export const MAX_SHIPPING_QUOTE_WEIGHT_GRAM = MAX_SHIPPING_QUOTE_QUANTITY * DEFAULT_WEIGHT_PER_ITEM_GRAM;

export type SelectedSkusResult =
  | { ok: true; selectedSkuIds: number[] | undefined }
  | { ok: false; message: string; status: number; code: string };

export function parseSelectedSkuIds(raw: unknown): SelectedSkusResult {
  if (raw === undefined || raw === null) return { ok: true, selectedSkuIds: undefined };
  if (!Array.isArray(raw)) {
    return { ok: false, message: "Danh sách sản phẩm đã chọn chưa hợp lệ.", status: 400, code: "INVALID_SELECTED_SKUS" };
  }
  if (raw.length === 0) {
    return { ok: false, message: "Vui lòng chọn ít nhất một sản phẩm để thanh toán.", status: 400, code: "EMPTY_SELECTION" };
  }
  if (raw.length > MAX_SELECTED_SKUS) {
    return { ok: false, message: "Danh sách sản phẩm đã chọn vượt quá giới hạn.", status: 400, code: "INVALID_SELECTED_SKUS" };
  }
  const seen = new Set<number>();
  const out: number[] = [];
  for (const item of raw) {
    if (typeof item !== "number" || !Number.isSafeInteger(item) || item < 1) {
      return { ok: false, message: "Mã sản phẩm đã chọn không hợp lệ.", status: 400, code: "INVALID_SELECTED_SKUS" };
    }
    if (!seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return { ok: true, selectedSkuIds: out };
}

export function parseDemoQuoteItems(body: Record<string, unknown>):
  | { ok: true; demoItems?: DemoQuoteItem[] }
  | { ok: false; message: string; status: number; code: string } {
  const raw = body.demoItems;
  if (raw === undefined) return { ok: true };
  const bad = {
    ok: false,
    message: "Danh sách sản phẩm đã chọn chưa hợp lệ.",
    status: 400,
    code: "INVALID_SELECTED_SKUS",
  } as const;
  if (body.selectedSkuIds != null || !Array.isArray(raw) || raw.length === 0 || raw.length > MAX_SELECTED_SKUS) return bad;
  const seen = new Set<number>();
  const demoItems: DemoQuoteItem[] = [];
  for (const line of raw) {
    if (line === null || typeof line !== "object" || !("skuId" in line) || !("quantity" in line)) return bad;
    const { skuId, quantity } = line;
    if (typeof skuId !== "number" || !Number.isSafeInteger(skuId) || skuId < 1 || seen.has(skuId)) return bad;
    if (typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 1 || quantity > 999) return bad;
    seen.add(skuId);
    demoItems.push({ skuId, quantity });
  }
  return { ok: true, demoItems };
}

export function checkoutBody(body: Record<string, unknown>): CheckoutBodyResult {
  const deliveryAddress = typeof body.deliveryAddress === "string" ? body.deliveryAddress.trim() : "";
  const province = typeof body.province === "string" ? body.province.trim() : "";
  const ward = typeof body.ward === "string" ? body.ward.trim() : "";
  if (!province || !ward || province.length > 100 || ward.length > 100) {
    return invalid("Khu vực giao hàng chưa hợp lệ.", "INVALID_SHIPPING_ADDRESS");
  }
  const receiverName = typeof body.receiverName === "string" ? body.receiverName.trim() : "";
  const receiverPhone = typeof body.receiverPhone === "string" ? body.receiverPhone.trim() : "";
  const paymentMethod = typeof body.paymentMethod === "string" ? body.paymentMethod : "";
  const shippingFee = body.shippingFee;
  if (deliveryAddress.length < 5 || deliveryAddress.length > 255) return invalid("Địa chỉ giao hàng chưa hợp lệ.", "INVALID_ADDRESS");
  if (receiverName.length < 2 || receiverName.length > 100) return invalid("Tên người nhận chưa hợp lệ.", "INVALID_RECEIVER");
  if (!isVnPhone(receiverPhone)) return invalid("Số điện thoại người nhận chưa hợp lệ.", "INVALID_PHONE");
  if (paymentMethod !== "COD" && paymentMethod !== "STRIPE" && paymentMethod !== "VNPAY") return invalid("Phương thức thanh toán chưa hỗ trợ.", "UNSUPPORTED_PAYMENT");
  if (typeof shippingFee !== "number" || !Number.isFinite(shippingFee) || shippingFee < 0 || shippingFee > 10000000) return invalid("Phí giao hàng chưa hợp lệ.", "INVALID_SHIPPING_FEE");
  if (body.note !== undefined && typeof body.note !== "string") return invalid("Ghi chú chưa hợp lệ.", "INVALID_NOTE");
  const note = typeof body.note === "string" ? body.note.trim() : "";
  if (note.length > 500) return invalid("Ghi chú tối đa 500 ký tự.", "INVALID_NOTE");

  const rawCode = body.voucherCode;
  if (rawCode !== undefined && rawCode !== null && typeof rawCode !== "string") return invalid("Mã voucher chưa hợp lệ.");
  const voucherCode = typeof rawCode === "string" ? rawCode.trim().toUpperCase() : null;
  if (voucherCode && voucherCode.length > 50) return invalid("Mã voucher phải tối đa 50 ký tự.");
  const redeemedPoints = body.redeemedPoints;
  if (redeemedPoints !== undefined && (!Number.isSafeInteger(redeemedPoints) || (redeemedPoints as number) < 0 || (redeemedPoints as number) > 2_147_483_647)) return invalid("Điểm sử dụng phải là số nguyên không âm trong giới hạn cho phép.", "INVALID_REDEEMED_POINTS");
  const hasFreshness = ["quoteFingerprint", "expectedMerchandiseAmountDue", "checkoutKey"].some((key) => body[key] !== undefined);
  const hasVoucher = Boolean(voucherCode);
  const hasBenefits = hasVoucher || (typeof redeemedPoints === "number" && redeemedPoints > 0);
  let confirmation: Record<string, unknown> = {};
  if (hasFreshness || hasBenefits) {
    const fingerprint = body.quoteFingerprint;
    const due = body.expectedMerchandiseAmountDue;
    const key = body.checkoutKey;
    if (typeof fingerprint !== "string" || !/^[a-f0-9]{64}$/.test(fingerprint) || typeof due !== "number" || !Number.isFinite(due) || due < 0 || typeof key !== "string" || !key.trim() || key.length > 100) {
      return invalid("Báo giá không còn hợp lệ. Hãy báo giá lại trước khi đặt hàng.", "INVALID_QUOTE");
    }
    confirmation = { quoteFingerprint: fingerprint, expectedMerchandiseAmountDue: due, checkoutKey: key };
  }

  // Zero-due orders settle locally only; the BE rejects external attempts for them.
  if (paymentMethod !== "COD" && typeof shippingFee === "number" && typeof body.expectedMerchandiseAmountDue === "number"
    && body.expectedMerchandiseAmountDue === 0 && shippingFee === 0) {
    return invalid("Đơn 0đ chỉ thanh toán khi nhận hàng (COD).", "ZERO_DUE_ONLINE_UNSUPPORTED");
  }
  const lat = body.deliveryLatitude, lng = body.deliveryLongitude;
  if ((lat !== undefined || lng !== undefined) && (typeof lat !== "number" || typeof lng !== "number" || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180)) return invalid("Vị trí chưa hợp lệ. Hãy chọn lại ghim trên bản đồ.", "INVALID_COORDINATES");
  const selected = parseSelectedSkuIds(body.selectedSkuIds);
  if (!selected.ok) return invalid(selected.message, selected.code);
  return {
    ok: true,
    body: {
      deliveryAddress, province, ward, receiverName, receiverPhone, paymentMethod, shippingFee,
      ...(lat !== undefined ? { deliveryLatitude: lat, deliveryLongitude: lng } : {}),
      ...(note ? { note } : {}),
      ...(voucherCode ? { voucherCode } : rawCode !== undefined ? { voucherCode: null } : {}),
      ...(redeemedPoints !== undefined ? { redeemedPoints } : {}),
      ...(selected.selectedSkuIds !== undefined ? { selectedSkuIds: selected.selectedSkuIds } : {}),
      ...confirmation,
    },
  };
}

export function shippingQuoteBody(body: Record<string, unknown>): CheckoutBodyResult {
  const province = typeof body.province === "string" ? body.province.trim() : "";
  const ward = typeof body.ward === "string" ? body.ward.trim() : "";
  const district = typeof body.district === "string" ? body.district.trim() : "";
  if (!province || province.length > 100 || !(ward || district) || ward.length > 100 || district.length > 100) {
    return invalid("Khu vực giao hàng chưa hợp lệ.", "INVALID_SHIPPING_ADDRESS");
  }
  const selected = parseSelectedSkuIds(body.selectedSkuIds);
  if (!selected.ok) return invalid(selected.message, selected.code);
  const demo = parseDemoQuoteItems(body);
  if (!demo.ok) return invalid(demo.message, demo.code);

  const hasCartLines = selected.selectedSkuIds !== undefined || demo.demoItems !== undefined;
  const maxWeightGram = hasCartLines
    ? MAX_SELECTED_SKUS * MAX_SHIPPING_QUOTE_WEIGHT_GRAM
    : MAX_SHIPPING_QUOTE_WEIGHT_GRAM;
  const totalWeightGram = body.totalWeightGram;
  if (typeof totalWeightGram !== "number" || !Number.isInteger(totalWeightGram) || totalWeightGram < 1 || totalWeightGram > maxWeightGram) {
    return invalid("Tổng trọng lượng chưa hợp lệ.", "INVALID_WEIGHT");
  }

  const lat = body.deliveryLatitude, lng = body.deliveryLongitude;
  if ((lat !== undefined || lng !== undefined) && (typeof lat !== "number" || typeof lng !== "number" || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180)) {
    return invalid("Vị trí chưa hợp lệ. Hãy chọn lại ghim trên bản đồ.", "INVALID_COORDINATES");
  }
  const voucherCode = body.voucherCode;
  if (voucherCode !== undefined && (typeof voucherCode !== "string" || voucherCode.length > 50)) {
    return invalid("Mã voucher chưa hợp lệ.", "INVALID_VOUCHER");
  }
  if (body.estimateOnly !== undefined && typeof body.estimateOnly !== "boolean") {
    return invalid("Tùy chọn ước tính chưa hợp lệ.", "INVALID_REQUEST");
  }
  const estimateOnly = body.estimateOnly === true && !hasCartLines;

  return {
    ok: true,
    body: {
      province,
      ...(ward ? { ward } : {}),
      ...(district ? { district } : {}),
      // Only explicit PDP / saved-address estimates skip cart lookup and pass quantity.
      ...(estimateOnly ? {
        estimateOnly: true,
        quantity: Math.min(MAX_SHIPPING_QUOTE_QUANTITY, Math.max(1, Math.ceil(totalWeightGram / DEFAULT_WEIGHT_PER_ITEM_GRAM))),
      } : {}),
      ...(lat !== undefined ? { deliveryLatitude: lat, deliveryLongitude: lng } : {}),
      ...(voucherCode ? { voucherCode } : {}),
      ...(demo.demoItems ? { demoItems: demo.demoItems } : {}),
      ...(selected.selectedSkuIds !== undefined ? { selectedSkuIds: selected.selectedSkuIds } : {}),
    },
  };
}
