"use client";

import { CustomerAuthLink } from "@/components/customer-auth/customer-auth-link";
import type { CSSProperties, Ref } from "react";
import { useT } from "@/i18n/provider";
import type { Translator } from "@/i18n/translate";
import { searchAi, type AiSearchMode } from "@/lib/ai-client";
import { checkImageDimensions, toPhotoKind, type PhotoKind } from "@/lib/ai-full";
import { parseAiResults, type AiHit } from "@/lib/ai-search";
import { AI_REQUEST_TIMEOUT_MS, aiErrorMessage } from "@/lib/ai-handoff";
import "./ai-search-shared.css";

/* ---------- Shared AI Icons & Indicators ---------- */

export function AiSearchIcon({ size = 19 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <circle cx="8.8" cy="8.8" r="5.8" />
      <path d="m13.2 13.2 4 4" />
    </svg>
  );
}

export function AiUploadIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M10 13V3m-4 4 4-4 4 4M3 12v5h14v-5" />
    </svg>
  );
}

export function AiSquiggleIcon() {
  return (
    <span className="ai-squiggle-icon" aria-hidden="true">
      <svg className="ai-squiggle-track" width="36" height="20" viewBox="0 0 36 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" focusable="false">
        <path d="M0 10 C2 5.5, 4 5.5, 6 10 C8 14.5, 10 14.5, 12 10 C14 5.5, 16 5.5, 18 10 C20 14.5, 22 14.5, 24 10 C26 5.5, 28 5.5, 30 10 C32 14.5, 34 14.5, 36 10" />
      </svg>
    </span>
  );
}

/* ---------- Viewfinder scan (signature of AI search) ----------
 * Bốn góc ngắm khóa vào vùng kết quả + một vạch quét citron chạy dọc trong lúc
 * chờ. Chỉ transform/opacity; vòng lặp chỉ tồn tại khi đang tìm (unmount khi xong). */

export function AiScanOverlay() {
  return (
    <span className="ai-scan-overlay" aria-hidden="true">
      <span className="ai-scan-frame" />
      <span className="ai-scan-line" />
    </span>
  );
}

/* ---------- Shared Skeleton Grid ---------- */

export function AiSkeletonGrid({ count = 8, className }: { count?: number; className?: string }) {
  return (
    <div className="ai-scan-stage">
    <AiScanOverlay />
    <div className={`pgGrid ai-results-grid ai-skeleton-grid${className ? ` ${className}` : ""}`} aria-hidden="true">
      {Array.from({ length: count }, (_, idx) => (
        <div
          key={idx}
          className="ai-skel-card"
          style={{ "--skel-i": idx } as CSSProperties}
        >
          <div className="ai-skel-media" />
          <div className="ai-skel-body">
            <span className="ai-skel-bone ai-skel-brand" />
            <span className="ai-skel-title">
              <span className="ai-skel-bone ai-skel-name-1" />
              <span className="ai-skel-bone ai-skel-name-2" />
            </span>
            <span className="ai-skel-bone ai-skel-price" />
          </div>
        </div>
      ))}
    </div>
    </div>
  );
}

/* ---------- Shared Reference Thumbnail with Citron Scan Line ---------- */

export function AiReferenceThumb({
  src,
  fileName,
  scanning,
  failed,
  onError,
  className,
}: {
  src: string;
  fileName: string;
  scanning: boolean;
  failed: boolean;
  onError: () => void;
  className?: string;
}) {
  const t = useT();
  if (failed) {
    return (
      <span className={`reference-thumb reference-thumb-fail${className ? ` ${className}` : ""}`} role="img" aria-label={t("Không tải được ảnh: {0}", [fileName])}>
        {t("Không tải được ảnh")}
      </span>
    );
  }
  return (
    <span className={`reference-thumb-wrap${scanning ? " is-scanning" : ""}${className ? ` ${className}` : ""}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- object URL preview */}
      <img
        className="reference-thumb"
        src={src}
        alt={t("Ảnh tham chiếu đã chọn: {0}", [fileName])}
        onError={onError}
      />
      {scanning ? <span className="reference-scan" aria-hidden="true" /> : null}
    </span>
  );
}

/* ---------- Shared 429 Guest Limit Prompt ---------- */

export function AiGuestLimitBanner({
  onBeforeNavigate,
  bannerRef,
  className,
}: {
  onBeforeNavigate?: () => void;
  bannerRef?: Ref<HTMLDivElement>;
  className?: string;
}) {
  const t = useT();
  return (
    <div ref={bannerRef} className={`ai-guest-limit${className ? ` ${className}` : ""}`} role="alert" tabIndex={-1}>
      <p>{t("Đã hết lượt tìm cho khách.")}</p>
      <CustomerAuthLink className="ai-guest-limit-cta" onClick={onBeforeNavigate}>
        {t("Đăng nhập để tìm tiếp")}
      </CustomerAuthLink>
    </div>
  );
}

/* ---------- Shared File & Request Execution Helpers ---------- */

export async function decodeCheckFile(file: File, t: Translator): Promise<void> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error(t("Ảnh này chưa đọc được. Thử ảnh JPG hoặc PNG nhé.")));
      image.src = url;
    });
    checkImageDimensions(image.naturalWidth, image.naturalHeight);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("read-failed"));
    };
    reader.onerror = () => reject(new Error("read-failed"));
    reader.readAsDataURL(file);
  });
}

export type AiSearchOutcome =
  | { kind: "done"; hits: AiHit[]; photoKind: PhotoKind | null }
  | { kind: "limit" }
  | { kind: "session"; message: string }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string }
  | { kind: "decodeError"; message: string }
  | { kind: "aborted" };

/**
 * Execute an AI search request with optional image decode check, 25s timeout,
 * and normalized status/error mapping. Caller owns the outer AbortController.
 */
export async function runAiSearchRequest({
  mode,
  body,
  decodeFile,
  controller,
  t,
}: {
  mode: AiSearchMode;
  body: BodyInit;
  decodeFile?: File | null;
  controller: AbortController;
  t: Translator;
}): Promise<AiSearchOutcome> {
  let stage: "decode" | "request" | "json" = "decode";
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  try {
    if (decodeFile) {
      await decodeCheckFile(decodeFile, t);
      if (controller.signal.aborted) return { kind: "aborted" };
    }
    stage = "request";
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, AI_REQUEST_TIMEOUT_MS);

    const response = await searchAi(mode, body, controller.signal);
    if (controller.signal.aborted) return { kind: "aborted" };

    if (response.status === 401) {
      return { kind: "session", message: t("Phiên đăng nhập đã hết. Đăng nhập lại rồi tìm tiếp.") };
    }
    if (response.status === 429) {
      return { kind: "limit" };
    }
    if (response.status === 403) {
      return { kind: "forbidden", message: t("Tài khoản của bạn không có quyền tìm bằng AI.") };
    }
    if (!response.ok) {
      let fallback = aiErrorMessage(response.status, t);
      if (response.status < 500) {
        try {
          const payload = (await response.json()) as { message?: string };
          if (payload?.message) fallback = payload.message;
        } catch {
          /* non-JSON */
        }
        if (controller.signal.aborted) return { kind: "aborted" };
      }
      return { kind: "error", message: fallback };
    }

    stage = "json";
    const payload = await response.json();
    if (controller.signal.aborted) return { kind: "aborted" };
    const hits = parseAiResults(payload);
    return { kind: "done", hits, photoKind: toPhotoKind(payload?.result?.photoKind) };
  } catch (error) {
    if (timedOut) {
      return { kind: "error", message: t("Tìm hơi lâu. Thử lại nhé.") };
    }
    if (controller.signal.aborted) return { kind: "aborted" };
    if (stage === "decode") {
      return {
        kind: "decodeError",
        message: error instanceof Error ? t.error(error) : t("Ảnh chưa hợp lệ."),
      };
    }
    return {
      kind: "error",
      message: stage === "json"
        ? t("Có trục trặc nhỏ. Thử lại sau ít phút nhé.")
        : t("Mạng đang chập chờn. Thử lại nhé."),
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
