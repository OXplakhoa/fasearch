"use client";
import { sourceT } from "@/i18n/translate";
import { useT } from "@/i18n/provider";
import { MOTION_QUERY } from "@/lib/home-motion";

import { useEffect, useId, useRef, useState } from "react";
import type * as Leaflet from "leaflet";
import "leaflet/dist/leaflet.css";
import "./location-picker.css";

export type DeliveryLocation = { deliveryLatitude: number; deliveryLongitude: number };
const WAREHOUSE: [number, number] = [10.8070354, 106.6287031];
type Props = { value: DeliveryLocation | null; onChange: (value: DeliveryLocation) => void; onAddress?: (address: string) => void; mapOnly?: boolean };
type Suggestion = { placeId: string; label: string };

export function LocationPicker({ value, onChange, onAddress, mapOnly = false }: Props) {
  const t = useT();
  const id = useId();
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<Leaflet.Map | null>(null);
  const marker = useRef<Leaflet.Marker | null>(null);
  const latest = useRef({ value, onChange, t });
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [message, setMessage] = useState(mapOnly ? t("Chạm bản đồ hoặc kéo ghim tới đúng chỗ nhận hàng.") : t("Tìm địa chỉ, chạm bản đồ hoặc kéo ghim để chọn điểm giao hàng."));
  const [busy, setBusy] = useState(false);
  const searchVersion = useRef(0);
  useEffect(() => { latest.current = { value, onChange, t }; }, [value, onChange, t]);
  useEffect(() => {
    const pin = marker.current?.getElement();
    if (pin) { pin.title = t("Vị trí nhận hàng"); pin.setAttribute("aria-label", t("Vị trí nhận hàng")); }
    for (const [selector, label] of [[".leaflet-control-zoom-in", t("Thu phóng vào")], [".leaflet-control-zoom-out", t("Thu phóng ra")]]) {
      const button = container.current?.querySelector<HTMLElement>(selector);
      if (button) { button.title = label; button.setAttribute("aria-label", label); }
    }
  }, [t]);
  useEffect(() => {
    let disposed = false;
    void import("leaflet").then((L) => {
      if (disposed || !container.current) return;
      const initial = latest.current.value;
      const center: [number, number] = initial ? [initial.deliveryLatitude, initial.deliveryLongitude] : WAREHOUSE;
      const instance = L.map(container.current, { scrollWheelZoom: false, zoomControl: false }).setView(center, 14);
      map.current = instance;
      L.control.zoom({ zoomInTitle: latest.current.t("Thu phóng vào"), zoomOutTitle: latest.current.t("Thu phóng ra") }).addTo(instance);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(instance);
      const icon = L.divIcon({ className: "delivery-pin", html: '<span aria-hidden="true">●</span>', iconSize: [28, 28], iconAnchor: [14, 14] });
      const pin = L.marker(center, { draggable: true, icon, title: latest.current.t("Vị trí nhận hàng"), keyboard: true });
      if (initial) pin.addTo(instance);
      marker.current = pin;
      const select = (lat: number, lng: number) => {
        pin.setLatLng([lat, lng]).addTo(instance);
        latest.current.onChange({ deliveryLatitude: Number(lat.toFixed(6)), deliveryLongitude: Number(lng.toFixed(6)) });
      };
      instance.on("click", (e: Leaflet.LeafletMouseEvent) => select(e.latlng.lat, e.latlng.lng));
      pin.on("dragend", () => { const p = pin.getLatLng(); select(p.lat, p.lng); });
    }).catch(() => { if (!disposed) setMessage(sourceT("Không tải được bản đồ.")); });
    return () => { disposed = true; map.current?.remove(); map.current = null; marker.current = null; };
  }, []);
  useEffect(() => {
    const pin = marker.current;
    const instance = map.current;
    if (!pin || !instance) return;
    if (!value) { pin.remove(); return; }
    const p: [number, number] = [value.deliveryLatitude, value.deliveryLongitude];
    pin.setLatLng(p).addTo(instance);
    const reduceMotion = document.documentElement.dataset.motion === "off" || window.matchMedia(MOTION_QUERY).matches;
    instance.panTo(p, { animate: reduceMotion ? false : undefined });
  }, [value]);

  async function search() {
    const version = ++searchVersion.current;
    setBusy(true); setSuggestions([]);
    try {
      const r = await fetch(`/api/customer-commerce/maps/autocomplete?input=${encodeURIComponent(query)}`, { cache: "no-store" });
      const j = await r.json();
      if (version !== searchVersion.current) return;
      if (!r.ok) { setMessage(t("Tìm địa chỉ chưa khả dụng. Nhập địa chỉ giao hàng và chọn ghim trên bản đồ.")); return; }
      setSuggestions(j.result ?? []); setMessage(t("Chọn một địa chỉ gợi ý hoặc tiếp tục đặt ghim."));
    } catch { if (version === searchVersion.current) setMessage(t("Không tìm được địa chỉ. Hãy chọn ghim trên bản đồ.")); }
    finally { if (version === searchVersion.current) setBusy(false); }
  }
  async function select(s: Suggestion) {
    setBusy(true);
    try {
      const r = await fetch(`/api/customer-commerce/maps/geocode?placeId=${encodeURIComponent(s.placeId)}`, { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error();
      onChange({ deliveryLatitude: j.result.latitude, deliveryLongitude: j.result.longitude });
      onAddress?.(j.result.formattedAddress); setSuggestions([]); setQuery(s.label);
    } catch { setMessage(t("Không định vị được địa chỉ. Hãy chọn ghim trên bản đồ.")); }
    finally { setBusy(false); }
  }
  function locate() {
    if (!navigator.geolocation) { setMessage(t("Trình duyệt chưa hỗ trợ định vị; hãy đặt ghim.")); return; }
    setMessage(t("Đang lấy vị trí…"));
    navigator.geolocation.getCurrentPosition((p) => {
      if (!container.current) return;
      latest.current.onChange({ deliveryLatitude: Number(p.coords.latitude.toFixed(6)), deliveryLongitude: Number(p.coords.longitude.toFixed(6)) });
      setMessage(t("Đã lấy vị trí hiện tại. Hãy kiểm tra lại ghim trước khi lưu."));
    }, () => setMessage(t("Không lấy được vị trí. Hãy cho phép định vị hoặc tự đặt ghim.")), { timeout: 10000 });
  }
  if (mapOnly) return <section className="delivery-picker" aria-label={t("Bản đồ giao hàng")}>
    <div ref={container} className="delivery-map" aria-label={t("Bản đồ giao hàng; chạm hoặc kéo ghim để chọn vị trí")} />
    <div className="delivery-picker-actions"><button type="button" onClick={locate}>{t("Dùng vị trí hiện tại")}</button></div>
    <p role="status">{t.text(message)}</p>
  </section>;
  return <section className="delivery-picker" aria-label={t("Chọn vị trí giao hàng")}>
    <label htmlFor={`${id}-search`}>{t("Tìm vị trí giao hàng")}</label>
    <div className="delivery-picker-actions"><input id={`${id}-search`} value={query} onChange={(e) => { searchVersion.current++; setQuery(e.target.value); setSuggestions([]); setBusy(false); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (query.trim().length >= 3) void search(); } }} placeholder={t("Nhập địa chỉ để tìm")} maxLength={200} /><button type="button" disabled={busy || query.trim().length < 3} onClick={() => void search()}>{t("Tìm địa chỉ")}</button></div>
    {suggestions.length ? <ul aria-label={t("Địa chỉ gợi ý")}>{suggestions.map((s) => <li key={s.placeId}><button type="button" disabled={busy} onClick={() => void select(s)}>{s.label}</button></li>)}</ul> : null}
    <div ref={container} className="delivery-map" aria-label={t("Bản đồ giao hàng; chạm hoặc kéo ghim để chọn vị trí")} />
    <div className="delivery-picker-actions"><button type="button" onClick={locate}>{t("Dùng vị trí hiện tại")}</button></div>
    <p role="status">{t.text(message)}</p>
    {!value ? <p>{t("Phí giao hàng tính theo tỉnh/thành phố và trọng lượng.")}</p> : null}
  </section>;
}
