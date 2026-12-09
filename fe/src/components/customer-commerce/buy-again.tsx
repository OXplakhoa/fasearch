"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import ac from "@/components/account/account-cards.module.css";
import { useT } from "@/i18n/provider";
import { CART_SKU_UNAVAILABLE_CODE, CommerceError } from "@/lib/customer-commerce";
import { addCustomerCartItem, fetchCustomerOrder } from "@/lib/customer-commerce-client";
import { isStockShortageFailure, remainingForSku } from "@/lib/pdp-cart-stock";
import { refreshCustomerCart, setCustomerCart } from "./customer-cart-provider";

type Line = { skuId: number | null; quantity: number };
type Result = { added: number; skipped: number; interrupted: boolean };

function unavailable(failure: unknown) {
  return failure instanceof CommerceError &&
    (failure.code === CART_SKU_UNAVAILABLE_CODE || failure.status === 404);
}

async function addLine({ skuId, quantity }: { skuId: number; quantity: number }, record: (quantity: number) => void) {
  const requested = Math.min(quantity, 999);
  const add = async (amount: number) => {
    const cart = await addCustomerCartItem(skuId, amount);
    record(amount);
    setCustomerCart(cart);
    return cart.items.find((line) => line.skuId === skuId);
  };

  try {
    await add(requested);
    return;
  } catch (failure) {
    if (unavailable(failure) || (requested === 1 && isStockShortageFailure(failure))) return;
    if (!isStockShortageFailure(failure)) throw failure;
  }

  // An older order can contain more units than are available now. A rejected
  // stock check changes nothing, so try one and use the returned stock for the rest.
  try {
    const line = await add(1);
    const remaining = line ? remainingForSku(line.availableStock, line.quantity) : null;
    if (remaining !== null && remaining > 0) await add(Math.min(remaining, requested - 1));
  } catch (failure) {
    if (!unavailable(failure) && !isStockShortageFailure(failure)) throw failure;
  }
}

let reordering = false;

export function BuyAgain({ orderId, items }: { orderId: number; items?: Line[] }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const running = useRef(false);
  if (items?.length === 0 || (items && items.every((i) => i.skuId == null))) return null;

  async function reorder() {
    if (running.current) return;
    if (reordering) {
      setResult({ added: 0, skipped: 0, interrupted: true });
      return;
    }
    running.current = true;
    reordering = true;
    setBusy(true);
    setResult(null);
    const outcome: Result = { added: 0, skipped: 0, interrupted: false };
    try {
      const lines = items ?? (await fetchCustomerOrder(String(orderId))).items;
      for (const line of lines) {
        if (line.skuId == null) {
          outcome.skipped += line.quantity;
          continue;
        }
        let added = 0;
        await addLine({ skuId: line.skuId, quantity: line.quantity }, (quantity) => { added += quantity; outcome.added += quantity; });
        outcome.skipped += line.quantity - added;
      }
    } catch {
      outcome.interrupted = true;
      await refreshCustomerCart();
    } finally {
      setResult(outcome);
      setBusy(false);
      running.current = false;
      reordering = false;
    }
  }

  return (
    <>
      <button className={ac.secondary} type="button" disabled={busy} onClick={() => void reorder()}>
        {busy ? t("Đang thêm…") : t("Mua lại")}
      </button>
      <div className={ac.meta} role="status">
        {result && (
          <>
            {result.added > 0 ? <div>{t("{0} đã thêm vào giỏ", [t("{0} sản phẩm", [result.added])])}</div> : null}
            {result.skipped > 0 ? <div>{t("Đã bỏ qua {0}", [t("{0} sản phẩm", [result.skipped])])}</div> : null}
            {result.interrupted ? <div>{t("Chưa thể thêm đủ sản phẩm. Kiểm tra giỏ hàng.")}</div> : null}
            {result.added > 0 || result.interrupted ? <Link className={ac.link} href="/gio-hang">{t("Xem giỏ hàng")}</Link> : null}
          </>
        )}
      </div>
    </>
  );
}
