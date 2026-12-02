"use client";

import { useEffect, useState } from "react";
import { etaLabel } from "@/components/customer-commerce/checkout-parts";
import { useT } from "@/i18n/provider";
import { calculateCartWeightGram, formatMoney, type ShippingQuote } from "@/lib/customer-commerce";
import { fetchShippingQuote } from "@/lib/customer-commerce-client";
import { getSelfProfile } from "@/lib/customer-profile-client";
import { readSavedAddress } from "@/lib/vietnam-address/address";

type QuoteAddress = {
  province: string;
  ward: string;
  location: { deliveryLatitude: number; deliveryLongitude: number } | null;
};

export function DeliveryEstimate({ quantity }: { quantity: number }) {
  const t = useT();
  const [address, setAddress] = useState<QuoteAddress | null>(null);
  const [estimate, setEstimate] = useState<{ address: QuoteAddress; quantity: number; quote: ShippingQuote } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void getSelfProfile(signal).then(async (profile) => {
      const { province, ward } = await readSavedAddress(profile.address);
      if (signal.aborted || !province || !ward) return;
      const { deliveryLatitude, deliveryLongitude } = profile;
      setAddress({
        province: province.name,
        ward: ward.name,
        location: deliveryLatitude == null || deliveryLongitude == null ? null : { deliveryLatitude, deliveryLongitude },
      });
    }).catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!address) return;
    const controller = new AbortController();
    const { signal } = controller;
    void fetchShippingQuote(address.province, { ward: address.ward }, calculateCartWeightGram(quantity), signal, address.location, undefined, undefined, undefined, true)
      .then((quote) => { if (!signal.aborted) setEstimate({ address, quantity, quote }); })
      .catch(() => {});
    return () => controller.abort();
  }, [address, quantity]);

  const quote = estimate?.address === address && estimate.quantity === quantity ? estimate.quote : null;
  return (
    <p className="pdDeliveryEstimate" aria-live="polite">
      {quote ? <>
        {quote.estimatedDays ? <span>{t("Giao dự kiến trong {0}", [etaLabel(quote.estimatedDays, t)])}</span> : null}
        <span>{t("Phí giao hàng")} {formatMoney(quote.shippingFee)}</span>
      </> : null}
    </p>
  );
}
