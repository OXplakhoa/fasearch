"use client";
import { useEffect, useState } from "react";
import { useT } from "@/i18n/provider";
import { useHomeMotion } from "@/lib/home-motion";
import { readStoredTheme, resolveTheme, writeStoredTheme } from "@/lib/theme";
import { getAccountIdentity } from "@/lib/account-identity-cache";
import ac from "@/components/account/account-cards.module.css";
import "./appearance-settings.css";

export function AppearanceSettings() {
  const t = useT();
  const [signedIn, setSignedIn] = useState(false);
  const [system, setSystem] = useState(false);
  const { preference, setPreference } = useHomeMotion();
  useEffect(() => {
    let live = true;
    getAccountIdentity().then(() => { if (live) setSignedIn(true); }).catch(() => {});
    const root = document.documentElement;
    const sync = () => { try { setSystem(readStoredTheme(window.localStorage) === "system"); } catch { setSystem(true); } };
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ["data-theme-choice"] });
    sync();
    return () => { live = false; observer.disconnect(); };
  }, []);
  function toggleSystem() {
    const root = document.documentElement;
    const next = system ? (root.getAttribute("data-theme") === "dark" ? "dark" : "light") : "system";
    try { writeStoredTheme(next, window.localStorage); } catch { /* storage unavailable */ }
    root.setAttribute("data-theme", resolveTheme(next, window.matchMedia("(prefers-color-scheme: dark)").matches));
    root.setAttribute("data-theme-choice", next);
  }
  if (!signedIn) return null;
  return <div className={ac.pageWide}><section className={`${ac.card} appearanceSettings`} aria-labelledby="appearance-title">
    <div className={ac.head}><h2 id="appearance-title" className={ac.title}>{t("Giao diện")}</h2></div>
    <div className="appearanceRow"><span id="appearance-system">{t("Theo hệ thống")}</span><button type="button" role="switch" aria-labelledby="appearance-system" aria-checked={system} onClick={toggleSystem}><span /></button></div>
    <div className="appearanceRow"><span id="appearance-motion">{t("Tắt chuyển động")}</span><button type="button" role="switch" aria-labelledby="appearance-motion" aria-checked={preference === "off"} onClick={() => setPreference(preference === "off" ? "auto" : "off")}><span /></button></div>
  </section></div>;
}
