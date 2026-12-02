"use client";
import { sourceT } from "@/i18n/translate";
import { useT } from "@/i18n/provider";
import { useEffect, useState } from "react";
import ac from "@/components/account/account-cards.module.css";
import { PriceTag } from "@/components/storefront/price-tag";
import { LocationPicker, type DeliveryLocation } from "@/components/customer-commerce/location-picker";
import { AddressFields } from "@/components/customer-commerce/address-autocomplete";
import { addressAreaChanged, addressFields, addressRules, composeAddress, emptyAddress, readSavedAddress } from "@/lib/vietnam-address/address";
import "@/components/customer-commerce/commerce.css";
import "@/components/customer-commerce/checkout.css";
import { getSelfProfile, updateSelfProfile, customerFullName, type CustomerProfile } from "@/lib/customer-profile-client";
import { fetchShippingQuote } from "@/lib/customer-commerce-client";
import { calculateCartWeightGram, type ShippingQuote } from "@/lib/customer-commerce";
import { useFieldErrors } from "@/components/ui/form-field";

export default function AddressesPage() {
  const t = useT();
  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [address, setAddress] = useState(emptyAddress);
  const [location, setLocation] = useState<DeliveryLocation | null>(null);
  const [quote, setQuote] = useState<ShippingQuote | null>(null);
  const [quoteError, setQuoteError] = useState(false);
  const [message, setMessage] = useState(t("Đang tải địa chỉ…"));
  const [saveError, setSaveError] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    getSelfProfile(c.signal).then(async (p) => {
      const saved = await readSavedAddress(p.address);
      if (c.signal.aborted) return;
      setProfile(p); setAddress(saved); setMessage(""); setLoadFailed(false);
      if (p.deliveryLatitude != null && p.deliveryLongitude != null) setLocation({ deliveryLatitude: p.deliveryLatitude, deliveryLongitude: p.deliveryLongitude });
    }).catch((e) => { if (!c.signal.aborted) { setMessage(sourceT.error(e) || sourceT("Không tải được hồ sơ.")); setLoadFailed(true); } });
    return () => c.abort();
  }, []);
  const { province, ward } = address;
  useEffect(() => {
    if (!location || !province || !ward) return;
    const c = new AbortController();
    const timer = setTimeout(() => {
      fetchShippingQuote(province.name, { ward: ward.name }, calculateCartWeightGram(1), c.signal, location, undefined, undefined, undefined, true)
        .then((next) => {
          if (!c.signal.aborted) {
            setQuote(next);
            setQuoteError(false);
          }
        })
        .catch(() => { if (!c.signal.aborted) setQuoteError(true); });
    }, 300);
    return () => { clearTimeout(timer); c.abort(); };
  }, [location, province, ward]);
  const v = useFieldErrors(addressFields, addressRules(address, t), (field) => `delivery-${field}`);

  function changeLocation(next: DeliveryLocation | null) {
    setLocation(next);
    setQuote(null);
    setQuoteError(false);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const composed = composeAddress(address);
    if (!v.validate()) { setSaveError(""); return; }
    if (!composed || busy) return;
    setBusy(true); setMessage(""); setSaveError(""); setLoadFailed(false);
    try {
      setProfile(await updateSelfProfile({ address: composed, ...(location ?? { clearDeliveryLocation: true }) }));
      setMessage(t("Đã lưu địa chỉ."));
    }
    catch (err) { setSaveError(err instanceof Error ? t.error(err) : t("Không lưu được địa chỉ.")); }
    finally { setBusy(false); }
  }
  const isOk = message.startsWith(t("Đã lưu"));
  return (
    <div className={ac.page}>
      <section className={ac.card} aria-labelledby="addr-recipient">
        <div className={ac.head}>
          <h2 id="addr-recipient" className={ac.title}>{t("Người nhận hàng")}</h2>
        </div>
        {profile ? (
          <p className={ac.meta}><strong style={{ color: "var(--st-ink)" }}>{customerFullName(profile)}</strong> · {profile.phoneNumber}</p>
        ) : (
          <div className={ac.skeleton} role="status" />
        )}
      </section>

      <section className={ac.card} aria-labelledby="addr-address">
        <div className={ac.head}>
          <h2 id="addr-address" className={ac.title}>{t("Vị trí giao hàng")}</h2>
        </div>
        {profile ? (
          <form onSubmit={save} className={`${ac.form} fa-form`} noValidate>
            <AddressFields id="delivery" value={address} validation={v} onChange={(next) => {
              if (addressAreaChanged(address, next)) changeLocation(null);
              setAddress(next); setSaveError(""); setMessage("");
            }} />
            <div className="commercePage diaChiFlat">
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
            </div>
            {quote ? (
              <p className={ac.meta} aria-live="polite">
                {quote.distanceKm != null
                  ? <>{quote.distanceKm.toLocaleString("vi-VN")} km · {quote.method === "google" ? t("Theo tuyến đường") : t("Ước tính")}</>
                  : t("Tính theo khu vực")}
                {" · "}<PriceTag value={quote.shippingFee} /> {t("/ kiện đến 2 kg. Phí cuối cùng được tính khi thanh toán.")}</p>
            ) : null}
            {quoteError ? <p className={ac.meta} role="status">{t("Không tải được phí giao hàng.")}</p> : null}
            <div className={ac.actions}>
              <button className={ac.primary} type="submit" disabled={busy}>{busy ? t("Đang lưu…") : t("Lưu địa chỉ")}</button>
            </div>
          </form>
        ) : null}
      </section>

      {saveError ? (
        <p className={ac.alert} role="alert">{t.text(saveError)}</p>
      ) : null}
      {message ? (
        loadFailed ? <p className={ac.alert} role="alert">{t.text(message)}</p>
        : isOk ? <p className={ac.notice} role="status">{t.text(message)}</p>
        : <p className={ac.meta} role="status" aria-live="polite">{t.text(message)}</p>
      ) : null}
    </div>
  );
}
