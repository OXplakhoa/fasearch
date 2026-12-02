"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { StorefrontShell } from "@/components/storefront/storefront-shell";
import { useT } from "@/i18n/provider";
import { fetchCollections, type Collection } from "@/lib/collections";
import { useHomeMotion } from "@/lib/home-motion";
import { CollectionCard } from "./collection-card";
import { PageGutterAmbient } from "./page-gutter-ambient";
import { THREAD_PATH, type SeasonKey } from "./season";
import "./collections.css";

type State = { status: "loading" } | { status: "error" } | { status: "ready"; items: Collection[] };

export function CollectionsIndex() {
  const t = useT();
  const { enabled: motionOn } = useHomeMotion();
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [hoveredSeason, setHoveredSeason] = useState<SeasonKey | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchCollections(controller.signal)
      .then((items) => setState({ status: "ready", items }))
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setState({ status: "error" });
        void error;
      });
    return () => controller.abort();
  }, [attempt]);

  return (
    <StorefrontShell active="/bo-suu-tap" themed palette="customer" header="customer">
      <div
        className="colPage"
        data-season={hoveredSeason ?? "default"}
        data-motion={motionOn ? "on" : "off"}
      >
        <PageGutterAmbient season={hoveredSeason ?? "default"} />
        <div className="colWrap">
          <header className="colHead">
            <svg className="colThread" viewBox="0 0 520 170" aria-hidden="true" focusable="false">
              <path d={THREAD_PATH} pathLength={100} />
            </svg>
            <div className="colHeadTitle">
              <p className="colPageKicker">{t("Bộ sưu tập theo mùa")}</p>
              <h1>{t("Bộ sưu tập")}</h1>
            </div>
            <Link className="colLink" href="/bo-suu-tap/thuong-hieu">
              <span>{t("Xem theo thương hiệu")}</span>
              <span className="colArrow" aria-hidden="true">→</span>
            </Link>
          </header>

          {state.status === "error" ? (
            <div className="colState" role="alert">
              <strong>{t("Không tải được bộ sưu tập.")}</strong>
              <button
                type="button"
                className="colBtn"
                onClick={() => {
                  setState({ status: "loading" });
                  setAttempt((n) => n + 1);
                }}
              >
                {t("Thử lại")}
              </button>
            </div>
          ) : state.status === "loading" ? (
            <ul className="colGrid" aria-busy="true">
              {[0, 1, 2, 3].map((i) => (
                <li key={i}>
                  <span className="colCard colSkel" aria-hidden="true" />
                </li>
              ))}
            </ul>
          ) : state.items.length === 0 ? (
            <p className="colState">{t("Chưa có bộ sưu tập nào.")}</p>
          ) : (
            <ul className="colGrid">
              {state.items.map((c, index) => (
                <CollectionCard key={c.id} c={c} index={index} onHoverChange={setHoveredSeason} showSeasonScene />
              ))}
            </ul>
          )}
        </div>
      </div>
    </StorefrontShell>
  );
}
