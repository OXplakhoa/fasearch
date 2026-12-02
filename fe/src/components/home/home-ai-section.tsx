"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/i18n/provider";
import type { HomeFeedProduct } from "@/lib/home-feed";
import "./home-ai-search.css";

function HomeAiShell() {
  const t = useT();
  return (
    <div className="hmAiSpread hmAiShell">
      <div className="hmAiStage">
        <span className="hmAiMotif" aria-hidden="true">
          <svg viewBox="0 0 48 48" focusable="false" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 4H32" />
            <path d="M32 4H44" strokeDasharray="6 5" />
            <path d="M44 4V44" />
          </svg>
        </span>
        <div className="hmAiStageHead">
          <h2 className="hmAiTitle" id="hm-ai-title">{t("Thấy là tìm được.")}</h2>
          <p className="hmAiLede">{t("Thả ảnh hoặc gõ mô tả — tìm món tương tự ngay tại đây.")}</p>
        </div>
        <div className="hmAiShellBody" aria-hidden="true">
          <div className="hmAiShellRow">
            <span className="hmAiShellInput" />
            <span className="hmAiShellBtn" />
          </div>
          <div className="hmAiShellDivider" />
          <div className="hmAiShellDrop" />
        </div>
      </div>
      <div className="hmAiStarters" aria-hidden="true">
        <div className="hmAiStartersHead">
          <span className="hmAiStartersLabel">{t("Thử nhanh")}</span>
        </div>
        <div className="hmAiPhotoGrid">
          <span className="hmAiShellCard" />
          <span className="hmAiShellCard" />
          <span className="hmAiShellCard" />
        </div>
        <div className="hmAiPromptChips">
          <span className="hmAiShellChip" />
          <span className="hmAiShellChip" />
          <span className="hmAiShellChip" />
        </div>
      </div>
    </div>
  );
}

const LazyHomeAiSearch = dynamic(
  () => import("./home-ai-search").then((mod) => mod.HomeAiSearch),
  {
    ssr: false,
    loading: () => <HomeAiShell />,
  },
);

/**
 * Lightweight homepage wrapper for the interactive "Tìm bằng AI" spread.
 * Defers loading the image-normalizer, AI client, and shared search UI until
 * the section scrolls near the viewport, reserving the exact layout box to avoid CLS.
 */
export function HomeAiSection({ photos }: { photos: HomeFeedProduct[] }) {
  const [mounted, setMounted] = useState(false);
  const sectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (mounted) return;
    const node = sectionRef.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      const id = requestAnimationFrame(() => setMounted(true));
      return () => cancelAnimationFrame(id);
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setMounted(true);
          observer.disconnect();
        }
      },
      { rootMargin: "320px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [mounted]);

  return (
    <section
      className="hmAi"
      id="tim-bang-ai"
      aria-labelledby="hm-ai-title"
      ref={sectionRef}
      onPointerEnter={() => { if (!mounted) setMounted(true); }}
      onFocusCapture={() => { if (!mounted) setMounted(true); }}
    >
      {mounted ? <LazyHomeAiSearch photos={photos} /> : <HomeAiShell />}
    </section>
  );
}
