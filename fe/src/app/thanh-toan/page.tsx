"use client";
import { CustomerAuthLink } from "@/components/customer-auth/customer-auth-link";
import { sourceT } from "@/i18n/translate";
import { useT } from "@/i18n/provider";
import { tierBreakdown } from "@/lib/tier-breakdown";

import Link from "next/link";
import { LocationPicker, type DeliveryLocation } from "@/components/customer-commerce/location-picker";
import { AddressFields } from "@/components/customer-commerce/address-autocomplete";
import { addressAreaChanged, addressRules, composeAddress, emptyAddress, readSavedAddress, type AddressDraft } from "@/lib/vietnam-address/address";
import { PaymentCards, PointsToggle, VoucherPicker, etaLabel, variantLabel } from "@/components/customer-commerce/checkout-parts";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StorefrontShell } from "@/components/storefront/storefront-shell";
import { useCustomerCart } from "@/components/customer-commerce/customer-cart-provider";
import { useCart } from "@/components/storefront/storefront-client";
import { demoCheckoutCart } from "@/lib/customer-cart-mode";
import {
  guestLineKey,
  isCartItemOutOfStock,
  readGuestSelection,
  prunePurchasedSkus,
  readSignedInSelection,
  reconcileSelection,
  sameSnapshot,
  writeSignedInSelection,
} from "@/components/customer-commerce/cart-selection";
import { BUY_NOW_PARAM, buyNowQtyMismatch, clearBuyNowIntent, parseBuyNowParam, readBuyNowIntent, resolveBuyNowScope } from "@/components/customer-commerce/buy-now";
import { ProductLineImage } from "@/components/customer-commerce/product-line-image";
import { createCustomerOrder, fetchCustomerOrder, fetchShippingQuote, quoteCustomerCart } from "@/lib/customer-commerce-client";
import { createStripeCheckout, createVnpayCheckout, fetchPaymentAttempt } from "@/lib/customer-payments-client";
import { isLivePayAttempt, parsePayAttemptHint, hidesCheckoutEmptyStates, repayProviders, showPendingOrderLink } from "@/lib/order-payment-mode";
import { getSelfProfile, customerFullName } from "@/lib/customer-profile-client";
import { fetchPublicOffers } from "@/lib/offers-client";
import type { PublicOffer } from "@/lib/offers";
import { CART_SKU_UNAVAILABLE_CODE, CommerceError, formatMoney, calculateCartWeightGram, type CustomerCartQuote } from "@/lib/customer-commerce";
import { newOperationKey } from "@/lib/commerce";
import { vatIncluded } from "@/lib/vat";
import { FieldMessage, RequiredMark, phoneFieldError, useFieldErrors } from "@/components/ui/form-field";
import { PhoneInput } from "@/components/ui/phone-input";
import { AnimatedNumber } from "@/components/ui/animated-number";
import "@/components/customer-commerce/commerce.css";
import "@/components/customer-commerce/checkout.css";

const QUOTE_DEBOUNCE_MS = 300;
const SHIPPING_DEBOUNCE_MS = 400;
const INVALID_VOUCHER_CODES = new Set(["4101", "4102", "4103", "4104", "4105", "4106"]);

type Quote = import("@/lib/customer-commerce").ShippingQuote & { key: string };
type CartQuoteState = { quote: CustomerCartQuote; cartSignature: string; code: string; pointsOn: boolean };

export default function CheckoutPage() {
  const t = useT();
  return <Suspense fallback={<StorefrontShell active="/thanh-toan" themed palette="customer" header="customer" footer="none"><div className="commercePage"><p className="commerce-status" role="status">{t("Đang tải thanh toán…")}</p></div></StorefrontShell>}><CheckoutPageContent /></Suspense>;
}

function CheckoutPageContent() {
  const t = useT();
  const router = useRouter();
  const { cart: accountCart, authState, loading, error: cartError, refresh: refreshCart } = useCustomerCart();
  const demo = authState === "demo";
  const canCheckout = demo || authState === "authenticated";
  const demoLines = useCart("demo");
  const cart = useMemo(() => demo ? demoCheckoutCart(demoLines) : accountCart, [demo, demoLines, accountCart]);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState(emptyAddress);
  const [location, setLocation] = useState<DeliveryLocation | null>(null);
  const [note, setNote] = useState("");
  // Có đủ thông tin từ hồ sơ thì thu gọn thành thẻ tóm tắt; khách chỉ bấm "Sửa" khi cần.
  const [editing, setEditing] = useState(true);
  const [noteOpen, setNoteOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const touched = useRef(false);
  const addressTouched = useRef(false);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteBusy, setQuoteBusy] = useState(false);
  const [quoteError, setQuoteError] = useState("");
  const searchParams = useSearchParams();
  const initialVoucher = (searchParams.get("voucher") ?? "").trim().toUpperCase();
  // "Mua ngay": ?mua-ngay=<sku> giới hạn lần thanh toán này vào đúng một dòng; lựa chọn đã lưu của giỏ không đổi.
  const buyNowSku = parseBuyNowParam(searchParams.get(BUY_NOW_PARAM));
  const [buyNowIntent] = useState(() => readBuyNowIntent());
  const [appliedCode, setAppliedCode] = useState(initialVoucher);
  const [autoVoucherChecked, setAutoVoucherChecked] = useState(Boolean(initialVoucher));
  const [rejectedAutoCodes, setRejectedAutoCodes] = useState<ReadonlySet<string>>(() => new Set());
  const manualVoucher = useRef(Boolean(initialVoucher));
  const [pointsOn, setPointsOn] = useState(false);
  const [cartQuote, setCartQuote] = useState<CartQuoteState | null>(null);
  const [voucherBusy, setVoucherBusy] = useState(false);
  const [voucherError, setVoucherError] = useState("");
  const [offers, setOffers] = useState<PublicOffer[]>([]);
  const [offersState, setOffersState] = useState<"loading" | "ready" | "error">("loading");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [skuUnavailable, setSkuUnavailable] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [method, setMethod] = useState<"COD" | "STRIPE" | "VNPAY">("COD");
  const [createdOrderId, setCreatedOrderId] = useState<number | null>(null);
  const [redirecting, setRedirecting] = useState<"pay" | "order" | null>(null);
  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => { if (event.persisted) setRedirecting(null); };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);
  const [pendingOrderId, setPendingOrderId] = useState<number | null>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const pending = useRef(false);
  const quoteReq = useRef(0);
  const voucherReq = useRef(0);
  const checkoutAttempt = useRef<{ signature: string; key: string } | null>(null);
  const refreshedUnavailableCart = useRef<string | null>(null);

  const { selectedItems, selectedSkuIds, selectedQty, selectedSubtotal, reconciledSelection, buyNowScope } = useMemo(() => {
    const allItems = cart?.items ?? [];
    const allSkus = allItems.map((item) => item.skuId);
    const selectableSkus = allItems.filter((item) => !isCartItemOutOfStock(item)).map((item) => item.skuId);
    const localSelection = demo ? readGuestSelection("demo") : null;
    const stored = demo
      ? localSelection && {
          selected: allSkus.filter((skuId) => localSelection.selected.includes(guestLineKey({ id: 0, skuId }))),
          known: allSkus.filter((skuId) => localSelection.known.includes(guestLineKey({ id: 0, skuId }))),
        }
      : readSignedInSelection();
    // Mua ngay: đúng một dòng hoặc không gì cả — không bao giờ rơi về các dòng khác của giỏ.
    const scope = resolveBuyNowScope(buyNowSku, selectableSkus, buyNowIntent);
    const snap = scope.kind === "none" ? reconcileSelection(allSkus, selectableSkus, stored) : null;
    const picked = new Set(scope.kind === "line" ? [scope.skuId] : snap?.selected ?? []);
    const items = allItems.filter((item) => picked.has(item.skuId));
    return {
      selectedItems: items,
      selectedSkuIds: items.map((item) => item.skuId),
      selectedQty: items.reduce((sum, item) => sum + item.quantity, 0),
      selectedSubtotal: items.reduce((sum, item) => sum + item.totalPrice, 0),
      reconciledSelection: snap,
      buyNowScope: scope,
    };
  }, [cart?.items, demo, buyNowSku, buyNowIntent]);
  const qtyMismatch = buyNowQtyMismatch(buyNowScope, buyNowIntent, buyNowScope.kind === "line" ? selectedItems[0]?.quantity : null);

  useEffect(() => {
    // Back from Stripe/VNPay: point to the order still waiting for payment.
    if (authState !== "authenticated") { void Promise.resolve().then(() => setPendingOrderId(null)); return; }
    let hint: ReturnType<typeof parsePayAttemptHint> = null;
    try { hint = parsePayAttemptHint(sessionStorage.getItem("fasearch:pay-attempt")); } catch { /* storage unavailable */ }
    if (!hint) return;
    const { attemptId } = hint;
    let live = true;
    const forget = () => { try { sessionStorage.removeItem("fasearch:pay-attempt"); } catch { /* storage unavailable */ } };
    fetchPaymentAttempt(String(attemptId))
      .then(async (attempt) => {
        // Trust the server's attempt/order, not the session hint: it must still be live and the order still payable.
        if (!isLivePayAttempt(attempt)) { forget(); return; }
        const order = await fetchCustomerOrder(String(attempt.orderId));
        if (!live) return;
        if (repayProviders(order).length > 0) setPendingOrderId(attempt.orderId);
        else forget();
      })
      .catch(() => { /* best-effort hint */ });
    return () => { live = false; };
  }, [authState]);

  useEffect(() => {
    // Thanh toán thường: bỏ ý định "Mua ngay" còn sót trong tab.
    if (buyNowSku === null) clearBuyNowIntent();
  }, [buyNowSku]);

  useEffect(() => {
    if (authState !== "authenticated" || !cart || !reconciledSelection) return;
    if (!sameSnapshot(reconciledSelection, readSignedInSelection())) {
      writeSignedInSelection(reconciledSelection);
    }
  }, [authState, cart, reconciledSelection]);

  const demoItems = useMemo(
    () => demo ? selectedItems.map(({ skuId, quantity }) => ({ skuId, quantity })) : undefined,
    [demo, selectedItems],
  );
  const selectedSkusForQuote = demo ? undefined : selectedSkuIds;
  const weight = calculateCartWeightGram(selectedQty);
  const { province, ward } = address;
  const areaReady = Boolean(province && ward);
  const deliveryAddress = composeAddress(address);
  const key = `${province?.code ?? ""}|${ward?.code ?? ""}|${weight}|${JSON.stringify(location)}|${appliedCode}|${selectedSkuIds.join(",")}`;
  const cartSignature = JSON.stringify(selectedItems.map(({ skuId, quantity, unitPrice, totalPrice }) => [skuId, quantity, unitPrice, totalPrice]));
  // The server quote is the truth: it is "current" only for this exact cart, voucher and points choice.
  const shownQuote = cartQuote && cartQuote.cartSignature === cartSignature ? cartQuote : null;
  const currentCartQuote = shownQuote && shownQuote.code === appliedCode && shownQuote.pointsOn === pointsOn ? shownQuote.quote : null;
  const quoteIsCurrent = Boolean(currentCartQuote);
  const displayQuote = shownQuote?.quote ?? null;
  const shippingFresh = quote?.key === key && !quoteBusy;
  const shouldFindVoucher = canCheckout && selectedItems.length > 0 &&
    !appliedCode && !autoVoucherChecked;
  // The cart quote is authoritative for eligibility. The public list only supplies candidate codes.
  const voucherCandidates = useMemo(() => [...new Map(offers
    .filter((offer) => !rejectedAutoCodes.has(offer.code.toUpperCase()))
    .map((offer) => [offer.code.toUpperCase(), offer])).values()], [offers, rejectedAutoCodes]);
  const hasShippingOffer = voucherCandidates.some((offer) => offer.discountType === "FREE_SHIP");
  const voucherShippingFee = hasShippingOffer && shippingFresh ? quote.shippingFee : 0;
  const waitingForVoucherShipping = hasShippingOffer && !currentCartQuote?.tierFreeShipping && (!areaReady || (!shippingFresh && !quoteError));

  const recoverUnavailableSku = useCallback((failure: unknown) => {
    if (!(failure instanceof CommerceError) || failure.code !== CART_SKU_UNAVAILABLE_CODE) return false;
    setCartQuote(null);
    checkoutAttempt.current = null;
    setSkuUnavailable(true);
    if (refreshedUnavailableCart.current !== cartSignature) {
      refreshedUnavailableCart.current = cartSignature;
      void refreshCart();
    }
    return true;
  }, [cartSignature, refreshCart]);

  const dropAutoVoucher = useCallback((code: string) => {
    if (!code || manualVoucher.current) return false;
    voucherReq.current++;
    quoteReq.current++;
    setVoucherBusy(false);
    setQuoteBusy(false);
    setVoucherError("");
    setCartQuote(null);
    checkoutAttempt.current = null;
    setRejectedAutoCodes((previous) => new Set(previous).add(code));
    setAppliedCode("");
    setAutoVoucherChecked(false);
    return true;
  }, []);

  const requestCartQuote = useCallback(async (code: string, usePoints: boolean) => {
    if (!selectedItems.length) return;
    const my = ++voucherReq.current;
    setVoucherBusy(true);
    try {
      // First ask for the cap (0 points), then re-quote with the points the server allows.
      let result = await quoteCustomerCart(code || null, 0, undefined, selectedSkusForQuote, demoItems);
      if (voucherReq.current !== my) return;
      if (usePoints && result.allowedRedeemedPoints > 0) {
        result = await quoteCustomerCart(code || null, result.allowedRedeemedPoints, undefined, selectedSkusForQuote, demoItems);
        if (voucherReq.current !== my) return;
      }
      if (result.voucherCode?.toUpperCase() !== code && dropAutoVoucher(code)) return;
      setCartQuote({ quote: result, cartSignature, code, pointsOn: usePoints });
      checkoutAttempt.current = null; setError("");
    } catch (failure) {
      if (voucherReq.current !== my) return;
      if (recoverUnavailableSku(failure)) return;
      if (failure instanceof CommerceError && INVALID_VOUCHER_CODES.has(failure.code) && dropAutoVoucher(code)) return;
      const message = failure instanceof Error ? sourceT.error(failure) : sourceT("Chưa áp dụng được ưu đãi. Thử lại nhé.");
      setVoucherError(message);
      // A rejected voucher is dropped so the order can still be quoted without it.
      if (code) setAppliedCode("");
      else setCartQuote(null);
    } finally {
      if (voucherReq.current === my) setVoucherBusy(false);
    }
  }, [selectedItems.length, selectedSkusForQuote, demoItems, cartSignature, recoverUnavailableSku, dropAutoVoucher]);

  const calculate = useCallback(async () => {
    if (!province || !ward || !selectedItems.length) return null;
    const my = ++quoteReq.current;
    setQuoteBusy(true); setQuoteError("");
    try {
      const result = await fetchShippingQuote(province.name, { ward: ward.name }, weight, undefined, location, appliedCode, selectedSkusForQuote, demoItems);
      if (quoteReq.current !== my) return null;
      const next = { ...result, key };
      setQuote(next);
      return next;
    } catch (failure) {
      if (quoteReq.current !== my) return null;
      setQuote(null);
      if (recoverUnavailableSku(failure)) return null;
      if (failure instanceof CommerceError && INVALID_VOUCHER_CODES.has(failure.code) && dropAutoVoucher(appliedCode)) return null;
      setQuoteError(failure instanceof Error ? sourceT.error(failure) : sourceT("Không tính được phí giao hàng."));
      return null;
    } finally {
      if (quoteReq.current === my) setQuoteBusy(false);
    }
  }, [selectedItems.length, selectedSkusForQuote, demoItems, ward, province, weight, location, appliedCode, key, recoverUnavailableSku, dropAutoVoucher]);

  useEffect(() => {
    const controller = new AbortController();
    fetchPublicOffers(controller.signal)
      .then(({ offers: list }) => { setOffers(list); setOffersState("ready"); })
      .catch(() => { if (!controller.signal.aborted) setOffersState("error"); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (authState !== "authenticated") return;
    const c = new AbortController();
    getSelfProfile(c.signal)
      .then(async (p) => {
        if (c.signal.aborted || !p) return;
        const fullName = customerFullName(p);
        if (fullName) setName((prev) => (prev ? prev : fullName));
        if (p.phoneNumber) setPhone((prev) => (prev ? prev : p.phoneNumber));
        const saved = await readSavedAddress(p.address);
        if (c.signal.aborted || addressTouched.current) return;
        setAddress(saved);
        if (p.deliveryLatitude != null && p.deliveryLongitude != null) {
          setLocation({ deliveryLatitude: p.deliveryLatitude, deliveryLongitude: p.deliveryLongitude });
        }
        if (!touched.current && fullName && p.phoneNumber && composeAddress(saved)) setEditing(false);
      })
      .catch(() => {
        /* Best-effort prefill; never blocks checkout */
      });
    return () => c.abort();
  }, [authState]);

  useEffect(() => {
    if (!shouldFindVoucher || !currentCartQuote || offersState === "loading" || waitingForVoucherShipping) return;
    const controller = new AbortController();
    async function findBestVoucher() {
      let best: { code: string; discount: number } | null = null;
      // Cap simultaneous quote calls when many campaigns are active.
      for (let i = 0; i < voucherCandidates.length; i += 4) {
        if (controller.signal.aborted) return;
        const results = await Promise.allSettled(voucherCandidates.slice(i, i + 4).map(async ({ code }) => {
          const result = await quoteCustomerCart(code, 0, controller.signal, selectedSkusForQuote, demoItems);
          return {
            code: result.voucherCode?.toUpperCase() === code.toUpperCase() ? result.voucherCode.toUpperCase() : null,
            discount: result.voucherDiscount + (result.freeShipping && !result.tierFreeShipping ? voucherShippingFee : 0),
          };
        }));
        for (const result of results) {
          if (result.status !== "fulfilled") continue;
          const { code, discount } = result.value;
          if (code && discount > (best?.discount ?? 0)) best = { code, discount };
        }
      }
      if (controller.signal.aborted || manualVoucher.current || pending.current) return;
      setAutoVoucherChecked(true);
      if (best) setAppliedCode(best.code);
    }
    void findBestVoucher();
    return () => controller.abort();
  }, [shouldFindVoucher, currentCartQuote, offersState, waitingForVoucherShipping, voucherCandidates, voucherShippingFee, selectedSkusForQuote, demoItems]);

  // Auto re-quote (debounced) whenever cart, voucher or points choice changes.
  useEffect(() => {
    if (!selectedItems.length) return;
    const timer = window.setTimeout(() => { void requestCartQuote(appliedCode, pointsOn); }, QUOTE_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [requestCartQuote, appliedCode, pointsOn, selectedItems.length]);

  // Auto re-quote shipping when address pin / area / voucher changes.
  useEffect(() => {
    if (!selectedItems.length || !areaReady) return;
    const timer = window.setTimeout(() => { void calculate(); }, SHIPPING_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [calculate, selectedItems.length, cartSignature, areaReady]);

  // Ô nhập sai được focus trực tiếp; effect chỉ focus khối lỗi khi lỗi KHÔNG
  // gắn với một ô cụ thể (nếu không, nó sẽ cướp focus khỏi ô vừa trỏ tới).
  useEffect(() => { if (error) errorRef.current?.focus(); }, [error]);

  const v = useFieldErrors(["name", "phone", "province", "ward", "street"] as const, {
    name: () => !name.trim() && t("Vui lòng nhập tên người nhận."),
    phone: () => phoneFieldError(phone, t),
    ...addressRules(address, t),
  }, (key) => `checkout-${key}`);

  const voucherErrorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (voucherError) voucherErrorRef.current?.focus(); }, [voucherError]);

  const zeroDue = Boolean(currentCartQuote && quote && currentCartQuote.merchandiseAmountDue + quote.shippingFee <= 0);

  function resetShippingQuote() {
    quoteReq.current++;
    setQuote(null);
    setQuoteBusy(false);
    setQuoteError("");
  }

  function changeAddress(next: AddressDraft) {
    touched.current = true;
    addressTouched.current = true;
    if (addressAreaChanged(address, next)) {
      resetShippingQuote();
      setLocation(null);
    }
    setAddress(next);
  }

  function changeLocation(next: DeliveryLocation | null) {
    touched.current = true;
    addressTouched.current = true;
    if (next?.deliveryLatitude === location?.deliveryLatitude && next?.deliveryLongitude === location?.deliveryLongitude) return;
    resetShippingQuote();
    setLocation(next);
  }

  function chooseVoucher(code: string) {
    manualVoucher.current = true;
    setAutoVoucherChecked(true);
    if (code === appliedCode) return;
    voucherReq.current++;
    quoteReq.current++;
    setVoucherBusy(false);
    setQuoteBusy(false);
    setVoucherError(""); checkoutAttempt.current = null;
    setAppliedCode(code);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending.current || !selectedItems.length) return;
    // AC-04: ô sai được tô, nêu lỗi ngay dưới ô VÀ focus ô sai đầu tiên.
    if (!v.validate()) {
      setEditing(true);
      setError("");
      return;
    }
    if (!deliveryAddress || !province || !ward || shouldFindVoucher) return;
    if (!currentCartQuote) { setError(t("Giá đang được cập nhật. Thử lại sau giây lát.")); return; }
    const current = quote?.key === key ? quote : await calculate();
    if (!current) { setError(t("Không tính được phí giao hàng.")); return; }
    pending.current = true;
    setSkuUnavailable(false);
    refreshedUnavailableCart.current = null;
    setBusy(true); setError(""); setUncertain(false); setCreatedOrderId(null); setRedirecting(null);
    try {
      const totalDue = currentCartQuote.merchandiseAmountDue + current.shippingFee;
      const payMethod = totalDue === 0 ? "COD" : method;
      const checkout = {
        ...location, deliveryAddress, province: province.name, ward: ward.name, receiverName: name.trim(), receiverPhone: phone.trim(),
        paymentMethod: payMethod, shippingFee: current.shippingFee, ...(note.trim() ? { note: note.trim() } : {}),
        ...(currentCartQuote.voucherCode ? { voucherCode: currentCartQuote.voucherCode } : {}),
        redeemedPoints: currentCartQuote.redeemedPoints,
        quoteFingerprint: currentCartQuote.quoteFingerprint, expectedMerchandiseAmountDue: currentCartQuote.merchandiseAmountDue,
        selectedSkuIds,
      };
      const signature = JSON.stringify(checkout);
      const checkoutKey = checkoutAttempt.current?.signature === signature ? checkoutAttempt.current.key : newOperationKey();
      checkoutAttempt.current = { signature, key: checkoutKey };
      const order = await createCustomerOrder({ ...checkout, checkoutKey });
      writeSignedInSelection(prunePurchasedSkus(readSignedInSelection(), selectedSkuIds));
      clearBuyNowIntent();
      void refreshCart();
      setCreatedOrderId(order.orderId);
      setRedirecting(payMethod === "COD" ? "order" : "pay");
      if (payMethod === "COD") {
        router.push(`/don-hang/${order.orderId}`);
        return;
      }
      // Order created with the real paymentMethod; settlement only via a verified provider webhook.
      try {
        // One stable key per (order, provider): a retry or refresh reuses the same session.
        const payKey = `pay-order-${order.orderId}-${payMethod}`.slice(0, 100);
        const attempt = payMethod === "STRIPE"
          ? await createStripeCheckout(order.orderId, payKey)
          : await createVnpayCheckout(order.orderId, payKey);
        if (!attempt.checkoutUrl) throw new Error(t("Chưa mở được trang thanh toán. Thử lại nhé."));
        try {
          sessionStorage.setItem("fasearch:pay-attempt", JSON.stringify({ attemptId: attempt.attemptId, orderId: order.orderId, provider: payMethod }));
        } catch { /* best-effort return hint; ket-qua falls back to recent orders */ }
        window.location.assign(attempt.checkoutUrl);
      } catch (providerFailure) {
        // The order exists; never auto-retry a provider session from here.
        setRedirecting(null);
        setUncertain(true);
        setError(providerFailure instanceof Error ? providerFailure.message : t("Chưa mở được trang thanh toán. Thử lại nhé."));
      }
    } catch (failure) {
      if (recoverUnavailableSku(failure)) return;
      if (failure instanceof CommerceError && (INVALID_VOUCHER_CODES.has(failure.code) || failure.code === "4107") && dropAutoVoucher(appliedCode)) return;
      if (failure instanceof CommerceError && failure.code === "4107") {
        resetShippingQuote();
        if (!appliedCode) void calculate();
        void refreshCart();
        setCartQuote(null); checkoutAttempt.current = null;
        setVoucherError(t.error(failure)); setError("");
        setAppliedCode("");
      } else if (failure instanceof CommerceError) setError(t.error(failure));
      else {
        setUncertain(true);
        setError(t("Chưa rõ đơn đã được tạo hay chưa. Hãy mở Đơn hàng để kiểm tra trước khi đặt lại."));
      }
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  const hideEmptyStates = hidesCheckoutEmptyStates({ redirecting: redirecting !== null, createdOrderId });
  const buyNowMissing = canCheckout && cart && !hideEmptyStates && buyNowScope.kind === "missing" ? buyNowScope : null;
  const empty = canCheckout && cart && cart.items.length === 0 && !buyNowMissing && !hideEmptyStates;
  const noneSelected = canCheckout && cart && cart.items.length > 0 && selectedItems.length === 0 && !buyNowMissing && !hideEmptyStates;
  const tierMerchandise = tierBreakdown(displayQuote, t).merchandise;
  const tierShipping = tierBreakdown(quote, t).shipping;
  const savings = (displayQuote ? (displayQuote.tierDiscount ?? 0) + displayQuote.voucherDiscount + displayQuote.pointsDiscount : 0) + (quote?.shippingDiscount ?? 0);
  const total = displayQuote && quote ? displayQuote.merchandiseAmountDue + quote.shippingFee : null;
  const updating = (areaReady && shouldFindVoucher) || voucherBusy || quoteBusy || (quote !== null && quote.key !== key) || (shownQuote !== null && !currentCartQuote);
  const payLabel = method === "COD" || zeroDue ? t("Đặt hàng") : t("Đặt hàng và thanh toán");
  const itemCount = selectedQty;
  const formShown = Boolean(canCheckout && cart && selectedItems.length > 0 && !redirecting);
  return (
    <StorefrontShell active="/thanh-toan" themed palette="customer" header="customer" footer="none">
      <div className="commercePage">
        <div className="commerce-content">
          <nav className="commerce-crumbs" aria-label={t("Đường dẫn")}><Link href="/gio-hang">{t("Giỏ hàng")}</Link><span aria-hidden="true">›</span><span aria-current="page">{t("Thanh toán")}</span></nav>
          <h1 className="commerce-title">{t("Thanh toán")}</h1>
          <p className="commerce-sub">{t("Kiểm tra thông tin nhận hàng và tổng tiền trước khi đặt.")}</p>
          {skuUnavailable ? <p className="commerce-status is-error" role="alert">{t("Sản phẩm không còn bán.")}</p> : null}

          {authState === "guest" ? (
            <div className="commerce-empty"><h2>{t("Cần đăng nhập")}</h2><p>{t("Đăng nhập để xem giỏ hàng và đặt đơn của bạn.")}</p><CustomerAuthLink className="commerce-primary">{t("Đăng nhập →")}</CustomerAuthLink></div>
          ) : null}
          {authState === "checking" || (authState === "authenticated" && loading && !cart) ? <p className="commerce-status" role="status">{t("Đang tải giỏ hàng…")}</p> : null}
          {authState === "error" ? (
            <div className="commerce-empty" role="alert">
              <h2>{cartError.includes("quyền") ? t("Khu vực mua sắm dành cho khách hàng") : t("Không tải được giỏ hàng")}</h2>
              <p>{cartError.includes("quyền")
                ? t("Tài khoản của bạn hiện có vai trò Quản trị viên/Quản lý nên không thể tạo đơn hàng mua sắm. Vui lòng đăng nhập bằng tài khoản Khách hàng để thanh toán hoặc quay lại trang Quản trị.")
                : t.text(cartError)}</p>
              <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap", marginTop: 12 }}>
                {cartError.includes("quyền") ? (
                  <>
                    <Link className="commerce-primary" href="/quan-tri">{t("Đến trang Quản trị →")}</Link>
                    <CustomerAuthLink className="commerce-ghost">{t("Đăng nhập tài khoản Khách hàng")}</CustomerAuthLink>
                  </>
                ) : (
                  <Link className="commerce-ghost" href="/gio-hang">{t("Quay lại giỏ hàng")}</Link>
                )}
              </div>
            </div>
          ) : null}
          {!hideEmptyStates && showPendingOrderLink({ authenticated: authState === "authenticated", pendingOrderId, empty: Boolean(empty), noneSelected: Boolean(noneSelected), buyNowMissing: Boolean(buyNowMissing) }) ? (
            <p className="commerce-status co-inline-status" role="status" data-testid="pending-order-link" style={{ marginBottom: 16 }}>
              {t("Đang chờ thanh toán")}{" · "}
              <Link className="commerce-link" href={`/don-hang/${pendingOrderId}`}>{t("Về đơn hàng →")}</Link>
            </p>
          ) : null}
          {empty ? <div className="commerce-empty"><h2>{t("Giỏ đang trống")}</h2><p>{t("Thêm sản phẩm trước khi thanh toán.")}</p><Link className="commerce-link" href="/san-pham">{t("Xem sản phẩm →")}</Link></div> : null}
          {buyNowMissing ? (
            <div className="commerce-empty" role="alert">
              <h2>{t("Không mua ngay được sản phẩm này")}</h2>
              <p>{t("Sản phẩm không còn trong giỏ (có thể đã hết hàng hoặc đã được đặt).")}</p>
              <div style={{ display: "flex", gap: 20, alignItems: "center", flexWrap: "wrap", marginTop: 16 }}>
                {buyNowMissing.productId ? <Link className="commerce-primary" style={{ width: "auto", minWidth: 200, marginTop: 0 }} href={`/san-pham/${buyNowMissing.productId}`}>{t("Quay lại sản phẩm")}</Link> : null}
                <Link className={buyNowMissing.productId ? "commerce-ghost" : "commerce-primary"} style={buyNowMissing.productId ? undefined : { width: "auto", minWidth: 200, marginTop: 0 }} href="/gio-hang">{t("Quay lại giỏ hàng")}</Link>
              </div>
            </div>
          ) : null}
          {noneSelected ? (
            <div className="commerce-empty">
              <h2>{t("Chưa chọn sản phẩm để thanh toán")}</h2>
              <p>{t("Vui lòng chọn ít nhất một sản phẩm để thanh toán.")}</p>
              <Link className="commerce-primary" style={{ maxWidth: 260 }} href="/gio-hang">{t("Quay lại giỏ hàng")}</Link>
            </div>
          ) : null}

          {canCheckout && cart && qtyMismatch ? (
            <p className="commerce-status co-inline-status" role="status" data-testid="buy-now-qty-notice" style={{ marginBottom: 16 }}>
              {t("Giỏ đã có sẵn sản phẩm này: đơn gồm {0} sản phẩm (bạn chọn {1}).", [qtyMismatch.inOrder, qtyMismatch.picked])}{" "}
              <Link className="commerce-link" href="/gio-hang">{t("Đổi số lượng trong giỏ →")}</Link>
            </p>
          ) : null}
          {redirecting ? <p className="commerce-status" role="status">{redirecting === "order" ? t("Đang mở đơn hàng…") : t("Đang chuyển sang trang thanh toán…")}</p> : null}
          {!formShown && !redirecting && createdOrderId !== null ? (
            <>
              {error ? <p className="commerce-status is-error co-inline-status" role="alert">{t.text(error)}</p> : null}
              {uncertain ? <p className="commerce-status co-inline-status" role="alert">{t("Đơn có thể đã được tạo.")}{" "}<Link className="commerce-link" href={`/don-hang/${createdOrderId}`}>{t("Xem Đơn hàng →")}</Link></p> : (
                <p className="commerce-status co-inline-status" role="status" data-testid="created-order-link">{t("Đang chờ thanh toán")}{" · "}<Link className="commerce-link" href={`/don-hang/${createdOrderId}`}>{t("Về đơn hàng →")}</Link></p>
              )}
            </>
          ) : null}
          {formShown ? (
            <div className="checkout-grid co-grid">
              <form id="checkout-form" className="checkout-form-panel co-form fa-form" onSubmit={submit} noValidate>
                <section className="co-section" aria-labelledby="co-delivery">
                  <div className="co-head">
                    <p className="co-eyebrow">{t("01 · Giao tới")}</p>
                    <h2 id="co-delivery">{t("Thông tin nhận hàng")}</h2>
                  </div>
                  {!editing ? (
                    <div className="co-shipto">
                      <div className="co-shipto-body">
                        <p className="co-shipto-who"><b>{name}</b><span>{phone}</span></p>
                        <p className="co-shipto-addr">{deliveryAddress}</p>
                      </div>
                      <button type="button" className="co-edit" aria-label={t("Sửa thông tin nhận hàng")} onClick={() => { touched.current = true; setEditing(true); }}>{t("Sửa")}</button>
                    </div>
                  ) : (
                    <div className="co-editform">
                      <div className="checkout-grid-2">
                        <div className="checkout-field"><label htmlFor="checkout-name">{t("Họ và tên")}<RequiredMark /></label><input id="checkout-name" className="checkout-input" value={name} onChange={(e) => { touched.current = true; setName(e.target.value); }} autoComplete="name" required {...v.props("name", { required: true, messageId: "checkout-name-msg" })} /><FieldMessage id="checkout-name-msg" error={v.errors.name} /></div>
                        <div className="checkout-field"><label htmlFor="checkout-phone">{t("Số điện thoại")}<RequiredMark /></label><PhoneInput countryCode id="checkout-phone" className="checkout-input" value={phone} onValueChange={(value) => { touched.current = true; setPhone(value); }} autoComplete="tel" required {...v.props("phone", { required: true, messageId: "checkout-phone-msg" })} /><FieldMessage id="checkout-phone-msg" error={v.errors.phone} /></div>
                      </div>
                      <AddressFields id="checkout" value={address} onChange={changeAddress} validation={v} />
                      {location ? (
                        <p className="co-pinned">
                          <span aria-hidden="true">✓</span> {" "}{t("Đã ghim vị trí.")} {" "}
                          <button type="button" className="co-linkbtn" onClick={() => changeLocation(null)}>{t("Bỏ ghim")}</button>
                        </p>
                      ) : null}
                      <details className="co-map" open={mapOpen} onToggle={(e) => setMapOpen(e.currentTarget.open)}>
                        <summary>{location ? t("Chỉnh ghim trên bản đồ") : t("Ghim trên bản đồ")}</summary>
                        {mapOpen ? <LocationPicker mapOnly value={location} onChange={changeLocation} /> : null}
                      </details>
                      {name.trim() && !phoneFieldError(phone, t) && deliveryAddress ? (
                        <button type="button" className="co-done" onClick={() => setEditing(false)}>{t("Xong")}</button>
                      ) : null}
                    </div>
                  )}
                  <div className={`co-ship${quote && shippingFresh ? "" : " is-updating"}`} aria-live="polite">
                    {quote ? (
                      <>
                        <div className="co-ship-main">
                          <span className="co-ship-fee">{formatMoney(quote.shippingFee)}</span>
                          {(quote.shippingDiscount ?? 0) > 0 ? <span className="co-ship-free">FREE-SHIP −{formatMoney(quote.shippingDiscount ?? 0)}</span> : null}
                        </div>
                        <ul className="co-ship-facts">
                          {quote.distanceKm != null ? <li><b>{quote.distanceKm.toLocaleString(t.locale)} km</b> {quote.method === "google" ? t("theo tuyến đường") : t("ước tính")}</li> : <li>{t("Tính theo khu vực")}</li>}
                          {quote.estimatedDays ? <li>{t("Giao trong")} <b>{etaLabel(quote.estimatedDays, t)}</b></li> : null}
                        </ul>
                      </>
                    ) : quoteError ? <span className="co-ship-error">{t.text(quoteError)}</span> : <span className="co-muted">{quoteBusy ? t("Đang tính phí giao hàng…") : t("Nhập địa chỉ để xem phí giao hàng.")}</span>}
                  </div>
                  {noteOpen || note ? (
                    <div className="checkout-field co-note"><label htmlFor="checkout-note">{t("Ghi chú cho người giao")}</label><input id="checkout-note" className="checkout-input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder={t("Ví dụ: gọi trước khi giao, gửi bảo vệ…")} /></div>
                  ) : (
                    <button type="button" className="co-linkbtn co-note-add" onClick={() => setNoteOpen(true)}>{t("+ Thêm ghi chú cho người giao")}</button>
                  )}
                </section>

                <section className="co-section" aria-labelledby="co-offers">
                  <div className="co-head">
                    <p className="co-eyebrow">{t("02 · Ưu đãi")}</p>
                    <h2 id="co-offers">{t("Ưu đãi và điểm")}</h2>
                  </div>
                  <VoucherPicker offers={offers} offersState={offersState} appliedCode={appliedCode} busy={voucherBusy} error={voucherError} errorRef={voucherErrorRef} onApply={chooseVoucher} onClear={() => chooseVoucher("")} />
                  <PointsToggle
                    loaded={displayQuote !== null}
                    policyEnabled={displayQuote?.policyStatus === "ENABLED"}
                    available={displayQuote?.availablePoints ?? null}
                    allowed={displayQuote?.allowedRedeemedPoints ?? 0}
                    perPoint={displayQuote?.redeemCurrencyPerPoint ?? null}
                    remaining={displayQuote?.remainingMerchandiseAmount ?? 0}
                    on={pointsOn}
                    appliedDiscount={currentCartQuote?.pointsDiscount ?? displayQuote?.pointsDiscount ?? 0}
                    onToggle={(next) => { setPointsOn(next); setVoucherError(""); checkoutAttempt.current = null; }}
                  />
                </section>

                <section className="co-section" aria-labelledby="co-pay">
                  <div className="co-head">
                    <p className="co-eyebrow">{t("03 · Thanh toán")}</p>
                    <h2 id="co-pay">{t("Phương thức thanh toán")}</h2>
                  </div>
                  <PaymentCards method={method} onChange={setMethod} zeroDue={zeroDue} />
                </section>
              </form>

              <aside className="checkout-summary-panel co-summary" aria-label={t("Tóm tắt thanh toán")} aria-busy={updating}>
                <h2>{t("Đơn của bạn")}{" "}<span className="co-count">{itemCount} {" "}{itemCount === 1 ? t("cart.item") : t("món")}</span></h2>
                <ul className="co-lines">
                  {selectedItems.map((line) => {
                    const quoted = displayQuote?.items.find((item) => item.skuId === line.skuId);
                    const variant = variantLabel(line.color, line.size);
                    return (
                      <li className="co-line" key={line.skuId}>
                        <ProductLineImage className="co-line-img" src={line.imageUrl?.replace(/^\/api\/v1\/products\/images\//, "/api/catalog/product-images/")} />
                        <span className="co-line-body">
                          <span className="co-line-name">{line.productName}</span>
                          {variant ? <span className="co-line-variant">{variant}</span> : null}
                          <span className="co-line-qty">{t("Số lượng")}{" "}{line.quantity}{line.originalUnitPrice !== null && line.originalUnitPrice > line.unitPrice ? <>{" · "}<s className="co-was">{formatMoney(line.originalUnitPrice)}</s>{" "}{formatMoney(line.unitPrice)}</> : null}</span>
                        </span>
                        <strong className="co-line-price">{formatMoney(quoted?.totalPrice ?? line.totalPrice)}</strong>
                      </li>
                    );
                  })}
                </ul>

                <dl className="co-rows">
                  <div className="co-row"><dt>{t("Tạm tính")}</dt><dd>{formatMoney(displayQuote?.subTotal ?? selectedSubtotal)}</dd></div>
                  {tierMerchandise ? <div className="co-row is-save"><dt>{tierMerchandise.label}</dt><dd>−{formatMoney(tierMerchandise.amount)}</dd></div> : null}
                  {displayQuote?.voucherCode && displayQuote.voucherDiscount > 0 ? <div className="co-row is-save co-row-in"><dt>Voucher {displayQuote.voucherCode}</dt><dd>−{formatMoney(displayQuote.voucherDiscount)}</dd></div> : null}
                  {displayQuote && displayQuote.pointsDiscount > 0 ? <div className="co-row is-save co-row-in"><dt>{t("Điểm thưởng ({0})", [displayQuote.redeemedPoints.toLocaleString(t.locale)])}</dt><dd>−{formatMoney(displayQuote.pointsDiscount)}</dd></div> : null}
                  <div className="co-row">
                    <dt>{t("Phí giao hàng")}{quote?.distanceKm != null ? ` · ${quote.distanceKm.toLocaleString(t.locale)} km` : ""}</dt>
                    <dd className={quote && !shippingFresh ? "is-stale" : undefined}>
                      {tierShipping && quote ? formatMoney(quote.baseFee ?? 0) : quote ? (
                        <>
                          {(quote.shippingDiscount ?? 0) > 0 ? <s className="co-was">{formatMoney(quote.baseFee ?? 0)}</s> : null}
                          <span className={(quote.shippingDiscount ?? 0) > 0 ? "co-free" : undefined}>{quote.shippingFee === 0 ? t("Miễn phí") : formatMoney(quote.shippingFee)}</span>
                        </>
                      ) : quoteBusy ? t("Đang tính…") : "—"}
                    </dd>
                  </div>
                  {tierShipping ? <div className="co-row is-save"><dt>{tierShipping.label}</dt><dd className={shippingFresh ? undefined : "is-stale"}>−{formatMoney(tierShipping.amount)}</dd></div> : null}
                </dl>

                {savings > 0 ? <p className="co-saved">{t("Bạn tiết kiệm")}{" "}<b><AnimatedNumber value={savings} format={formatMoney} /></b></p> : null}

                <div className="checkout-total co-total">
                  <span>{t("Tổng cộng")}</span>
                  <strong className={updating ? "is-stale" : undefined}>{total !== null ? <AnimatedNumber value={total} format={formatMoney} /> : "—"}</strong>
                </div>
                {total !== null ? <p className={`co-vat${updating ? " is-stale" : ""}`}><span>{t("Đã bao gồm VAT 10%")}</span><span>{formatMoney(vatIncluded(total))}</span></p> : null}
                <p className="co-pay-note">{zeroDue || method === "COD" ? t("Thanh toán khi nhận hàng") : method === "STRIPE" ? t("Thẻ quốc tế (Stripe, thử nghiệm)") : t("VNPay (thử nghiệm)")}</p>

                {quoteError && !quote ? <p className="commerce-status is-error co-inline-status" role="alert">{t.text(quoteError)}</p> : null}
                {error ? <p ref={errorRef} tabIndex={-1} className="commerce-status is-error co-inline-status" role="alert">{t.text(error)}</p> : v.summary ? <p className="commerce-status is-error co-inline-status" role="alert">{v.summary}</p> : null}
                {uncertain ? <p className="commerce-status co-inline-status" role="alert">{t("Đơn có thể đã được tạo.")}{" "}<Link className="commerce-link" href={createdOrderId ? `/don-hang/${createdOrderId}` : "/don-hang"}>{t("Xem Đơn hàng →")}</Link></p> : null}
                <button className="commerce-primary co-submit" type="submit" form="checkout-form" disabled={busy || (deliveryAddress !== null && (updating || !quoteIsCurrent || (!shippingFresh && !quoteError)))}>
                  {busy ? (method === "COD" || zeroDue ? t("Đang đặt đơn…") : t("Đang chuyển tới trang thanh toán…")) : updating ? t("Đang cập nhật giá…") : payLabel}
                </button>
              </aside>
            </div>
          ) : null}
        </div>
      </div>
    </StorefrontShell>
  );
}
