"use client";
import { CustomerAuthLink } from "@/components/customer-auth/customer-auth-link";
import { useT } from "@/i18n/provider";
import type { Translator } from "@/i18n/translate";

import Link from "next/link";
import { FormEvent, useEffect, useRef, useState } from "react";
import { StorefrontShell } from "@/components/storefront/storefront-shell";
import { ProductCard } from "@/components/storefront/product-card";
import { PhotoCropper } from "@/components/sourcing/photo-cropper";
import { SourcingRequestModal } from "@/components/sourcing/sourcing-request-modal";
import { readSourcingDraft, type CropRect } from "@/lib/sourcing";
import { cropImageFileInBrowser } from "@/lib/sourcing-client";
import {
  AiGuestLimitBanner,
  AiScanOverlay,
  AiSearchIcon,
  AiSkeletonGrid,
  AiSquiggleIcon,
  AiUploadIcon,
  fileToDataUrl,
  runAiSearchRequest,
} from "@/components/ai/ai-search-shared";
import { fetchCatalogProduct } from "@/lib/customer-catalog";
import { authMe, type AuthIdentity } from "@/lib/customer-auth-client";
import { recordSearchHistory } from "@/lib/customer-account-client";
import type { AiSearchMode } from "@/lib/ai-client";
import { normalizeImage } from "@/lib/image-normalize";
import {
  AI_LONG_WAIT_MS,
  AI_PENDING_KEY,
  consumeAiHandoff,
  hitToCard,
} from "@/lib/ai-handoff";
import { groupByMatch, validateQuery, type AiHit } from "@/lib/ai-search";
import {
  composedFallbackMode,
  validateComposed,
  validateImageFile,
  toPhotoKind,
  type AiMode, type PhotoKind, AI_MODES, AI_COMBINED_ENABLED, PHOTO_KINDS, PHOTO_KIND_LABELS } from "@/lib/ai-full";
import {
  AI_CHANGE_EXAMPLES,
  AI_EXAMPLES,
  AI_MODE_HINTS,
  AI_PHOTOS,
  MOCK_RESULTS,
  type AiPhoto,
  type PreviewState,
} from "./ai-fixtures";
import "./ai-page.css";

const SKELETON_COUNT = 8;

/* ---------- Media with explicit failure states ---------- */

function AiPhotoFrame({
  photo,
  className,
  eager = false,
  forceFail = false,
}: {
  photo: AiPhoto;
  className?: string;
  eager?: boolean;
  forceFail?: boolean;
}) {
  const t = useT();
  const [failed, setFailed] = useState(forceFail);
  if (failed) {
    return (
      <span className="ai-img-fail" role="img" aria-label={t("Không tải được ảnh: {0}", [photo.alt])}>
        {t("Không tải được ảnh minh họa")}</span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- ảnh Unsplash/minh họa, không qua Image optimizer
    <img
      className={className}
      src={photo.src}
      alt={t.text(photo.alt)}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}

type DoneState = {
  kind: "done";
  hits: AiHit[];
  label: string;
  mock?: boolean;
};

/** Một bộ kết quả mới → khóa mới → lưới mount lại để nhịp hiện thẻ chạy lại. */
function resultSetKey(done: DoneState): string {
  return `${done.label}|${done.hits.length}|${done.hits.slice(0, 4).map((hit) => hit.sourceId).join(",")}`;
}

type SearchState =
  | { kind: "idle" }
  | { kind: "loading"; label?: string; previous?: DoneState }
  | DoneState
  | { kind: "error"; message: string }
  | { kind: "session"; message: string }
  | { kind: "limit" }
  | { kind: "forbidden"; message: string };

type FieldError = { message: string; target: "query" | "file" } | null;

function mockHits(): AiHit[] {
  // Dạng xem thử: dữ liệu minh họa cố định, không phải sản phẩm thật.
  return MOCK_RESULTS.map((item, i) => ({
    sourceId: item.sourceId,
    score: item.score,
    productId: 990001 + i,
    name: item.title,
    brandName: null,
    price: 299000 + i * 50000,
    imageUrl: AI_PHOTOS[item.photo].src,
    colors: [],
  }));
}

function previewSearchState(preview: PreviewState | null, t: Translator): SearchState {
  if (!preview) return { kind: "idle" };
  if (preview === "pending") return { kind: "loading", label: "" };
  if (preview === "results" || preview === "imagefail") {
    return {
      kind: "done",
      hits: mockHits(),
      label: t("“Áo thun đen, dáng rộng, phối quần jeans”"),
      mock: true,
    };
  }
  if (preview === "empty") {
    return { kind: "done", hits: [], label: t("“Áo màu trắng, dáng rộng”"), mock: true };
  }
  if (preview === "error") return { kind: "error", message: t("Không thể tìm kiếm mẫu. Hãy thử lại.") };
  if (preview === "session") return { kind: "session", message: t("Phiên đăng nhập đã hết. Đăng nhập lại rồi tìm tiếp.") };
  if (preview === "forbidden") return { kind: "forbidden", message: t("Tài khoản của bạn không có quyền tìm bằng AI.") };
  return { kind: "idle" };
}

/* ---------- Example board ---------- */

function ExamplesBoard({
  selected,
  onPick,
}: {
  selected: string;
  onPick: (exampleId: string) => void;
}) {
  const t = useT();
  return (
    <>
      <div className="examples-heading">
        <h2>{t("Gợi ý để bắt đầu")}</h2>
      </div>
      <div className="examples-board">
        {AI_EXAMPLES.map((example) => (
          <button
            key={example.id}
            className={`search-example ${example.layout}`}
            type="button"
            aria-pressed={selected === example.id}
            aria-label={t("Dùng mô tả {0}: chuyển sang tìm bằng chữ, điền vào ô mô tả, chưa tìm ngay", [t.text(example.query)])}
            onClick={() => onPick(example.id)}
          >
            <span className="example-image">
              <AiPhotoFrame photo={AI_PHOTOS[example.photo]} />
            </span>
            <span className="example-caption">
              <span>{t.text(example.title)}</span>
              <span className="example-use" aria-hidden="true">
                <span className="use-verb">{t("Dùng mô tả")}</span><AiSearchIcon size={17} />
              </span>
            </span>
          </button>
        ))}
      </div>
    </>
  );
}

/* ---------- Main view ---------- */

export function AiSearchView({
  preview,
  initialPhotoId = null,
  initialQuery = null,
  initialHandoff = false,
}: {
  preview: PreviewState | null;
  initialPhotoId?: number | null;
  initialQuery?: string | null;
  initialHandoff?: boolean;
}) {
  const t = useT();
  const isPreview = Boolean(preview);
  const [me, setMe] = useState<AuthIdentity | null>(null);
  const [checking, setChecking] = useState(!isPreview);
  const [mode, setMode] = useState<AiMode>("text");
  const [query, setQuery] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [state, setState] = useState<SearchState>(() => previewSearchState(preview, t));
  const [fieldError, setFieldError] = useState<FieldError>(null);
  const [selectedExample, setSelectedExample] = useState("");
  const [slowWait, setSlowWait] = useState(false);
  const [cropRect, setCropRect] = useState<CropRect | null>(null);
  const [sourcingOpen, setSourcingOpen] = useState(false);
  // Loại món trong ảnh: AI đoán, khách sửa được. Chỉ gửi lên khi khách tự chọn.
  const [photoKind, setPhotoKind] = useState<PhotoKind | null>(null);
  const [kindChosen, setKindChosen] = useState(false);

  const generationRef = useRef(0);
  const pendingRef = useRef<{ mode: AiMode; query: string; file: File | null } | null>(null);
  const opRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const queryRef = useRef<HTMLTextAreaElement>(null);
  const outputRef = useRef<HTMLElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isPreview) return;
    let live = true;
    authMe()
      .then((identity) => {
        if (live) {
          setMe(identity);
          setChecking(false);
        }
      })
      .catch(() => {
        if (live) setChecking(false);
      });
    return () => {
      live = false;
    };
  }, [isPreview]);

  useEffect(() => {
    if (isPreview || typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("sourcing") !== "1" && !readSourcingDraft(window.sessionStorage, "/tim-kiem-ai")) return;
    const rafId = requestAnimationFrame(() => setSourcingOpen(true));
    return () => cancelAnimationFrame(rafId);
  }, [isPreview]);

  useEffect(() => {
    if (state.kind === "error" || state.kind === "session" || state.kind === "limit" || state.kind === "forbidden") errorRef.current?.focus({ preventScroll: true });
  }, [state]);

  // Object URL cleanup on replace/unmount.
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  // Owner-aware cleanup: unmount invalidates any in-flight generation and aborts it.
  useEffect(() => {
    return () => {
      generationRef.current += 1;
      abortRef.current?.abort();
      abortRef.current = null;
      opRef.current = null;
    };
  }, []);

  // Input/mode/example/remove changes invalidate obsolete async work. A pending
  // operation is cancelled; completed output is left visible for the user.
  function invalidatePending() {
    generationRef.current += 1;
    if (opRef.current !== null) {
      abortRef.current?.abort();
      abortRef.current = null;
      opRef.current = null;
    }
    setSlowWait(false);
    setState((current) => (current.kind === "loading" ? current.previous ?? { kind: "idle" } : current));
  }

  function forgetPhotoKind() {
    setPhotoKind(null);
    setKindChosen(false);
  }

  function isOwner(owner: number) {
    return generationRef.current === owner && opRef.current === owner;
  }

  function setFileError(message: string) {
    setFieldError({ message, target: "file" });
    requestAnimationFrame(() => fileInputRef.current?.focus());
  }

  const pickTicketRef = useRef(0);
  const [preparing, setPreparing] = useState(false);
  function onFile(files: FileList | null) {
    if (!files || files.length === 0) return;
    pickFile(files[0]);
  }

  async function pickFile(original: File) {
    invalidatePending();
    const ticket = ++pickTicketRef.current;
    setPreparing(true);
    let next: File;
    try {
      if (original.size <= 0) throw new Error("empty");
      next = await normalizeImage(original);
      validateImageFile(next);
    } catch {
      if (ticket !== pickTicketRef.current) return;
      setPreparing(false);
      setFieldError({ message: t("Ảnh này chưa đọc được. Thử ảnh JPG hoặc PNG nhé."), target: "file" });
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    if (ticket !== pickTicketRef.current) return;
    setPreparing(false);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(next);
    setPreviewUrl(URL.createObjectURL(next));
    setCropRect(null);
    forgetPhotoKind();
    setFieldError(null);
  }

  function removeFile() {
    invalidatePending();
    pickTicketRef.current += 1;
    setPreparing(false);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(null);
    setPreviewUrl(null);
    setCropRect(null);
    forgetPhotoKind();
    setFieldError(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
    requestAnimationFrame(() => fileInputRef.current?.focus());
  }

  // Dán ảnh từ clipboard (Ctrl+V / ⌘V) ở bất kỳ đâu trên trang. Chỉ chặn khi clipboard có ảnh,
  // dán chữ vào ô mô tả vẫn bình thường. Đang ở tab Chữ thì tự chuyển sang Ảnh (hoặc Kết hợp nếu đã có mô tả).
  const pasteHandlerRef = useRef<(event: ClipboardEvent) => void>(() => {});
  useEffect(() => {
    pasteHandlerRef.current = (event) => {
      const items = event.clipboardData?.items;
      if (!items) return;
      let image: File | null = null;
      for (const item of Array.from(items)) {
        if (item.kind === "file" && item.type.startsWith("image/")) {
          image = item.getAsFile();
          if (image) break;
        }
      }
      if (!image) return;
      event.preventDefault();
      const ext = image.type === "image/jpeg" ? "jpg" : image.type === "image/png" ? "png" : image.type.split("/")[1] || "img";
      const generic = !image.name || /^image\.\w+$/i.test(image.name);
      const named = generic ? new File([image], `anh-dan-tu-clipboard.${ext}`, { type: image.type }) : image;
      if (mode === "text") setMode(query.trim() && AI_COMBINED_ENABLED ? "composed" : "image");
      if (fileInputRef.current) fileInputRef.current.value = "";
      pickFile(named);
    };
  });
  useEffect(() => {
    if (isPreview) return;
    const listener = (event: ClipboardEvent) => pasteHandlerRef.current(event);
    document.addEventListener("paste", listener);
    return () => document.removeEventListener("paste", listener);
  }, [isPreview]);

  // `?anh=<id>` (ví dụ ảnh ở Home): tải ảnh sản phẩm thật cùng origin, chuyển sang
  // chế độ Ảnh và chọn sẵn ảnh đó — chưa tìm ngay. Lỗi thì giữ trang như bình thường.
  const pickFileRef = useRef<(next: File) => void | Promise<void>>(() => {});
  useEffect(() => {
    pickFileRef.current = pickFile;
  });
  useEffect(() => {
    if (isPreview || !initialPhotoId) return;
    const controller = new AbortController();
    (async () => {
      const product = await fetchCatalogProduct(String(initialPhotoId), controller.signal);
      if (!product.imageUrl || !product.imageUrl.startsWith("/")) return;
      const response = await fetch(product.imageUrl, { signal: controller.signal });
      if (!response.ok) return;
      const blob = await response.blob();
      const type = blob.type.startsWith("image/") ? blob.type : null;
      if (!type || controller.signal.aborted) return;
      const base = product.name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || `san-pham-${initialPhotoId}`;
      setMode("image");
      pickFileRef.current(new File([blob], `${base}.${type === "image/png" ? "png" : "jpg"}`, { type }));
    })().catch(() => {});
    return () => controller.abort();
  }, [initialPhotoId, isPreview]);

  function pickExample(exampleId: string) {
    const example = AI_EXAMPLES.find((item) => item.id === exampleId);
    if (!example) return;
    invalidatePending();
    setSelectedExample(example.id);
    setMode("text");
    setQuery(t.text(example.query));
    setFieldError(null);
    requestAnimationFrame(() => queryRef.current?.focus());
  }

  // Giữ ý định tìm (chế độ, mô tả, ảnh ≤3MB) qua bước đăng nhập; chỉ sống trong tab này, hết hạn sau 30 phút.
  function savePending() {
    const intent = pendingRef.current;
    if (!intent) return;
    try {
      const base = { mode: intent.mode, query: intent.query, at: Date.now() };
      sessionStorage.setItem(AI_PENDING_KEY, JSON.stringify(base));
      if (intent.file && intent.file.size <= 3 * 1024 * 1024) {
        void fileToDataUrl(intent.file).then((dataUrl) => {
          try {
            sessionStorage.setItem(AI_PENDING_KEY, JSON.stringify({ ...base, image: dataUrl }));
          } catch { /* quá hạn mức: chỉ giữ chữ */ }
        }).catch(() => {});
      }
    } catch { /* storage bị chặn: bỏ qua */ }
  }

  const runRef = useRef<() => void>(() => {});
  useEffect(() => {
    runRef.current = () => void run();
  });
  const [autoRun, setAutoRun] = useState(false);
  const handoffConsumedRef = useRef(false);
  useEffect(() => {
    if (isPreview || checking || !me || initialPhotoId) return;
    let raw: string | null = null;
    try {
      raw = sessionStorage.getItem(AI_PENDING_KEY);
      if (raw) sessionStorage.removeItem(AI_PENDING_KEY);
    } catch { /* ignore */ }
    if (!raw) return;
    let saved: { mode?: unknown; query?: unknown; at?: unknown; image?: unknown } | null = null;
    try { saved = JSON.parse(raw); } catch { return; }
    if (!saved || typeof saved.at !== "number" || Date.now() - saved.at > 30 * 60 * 1000) return;
    const savedMode = AI_MODES.find((m) => m === saved.mode);
    if (!savedMode) return;
    handoffConsumedRef.current = true;
    const savedQuery = typeof saved.query === "string" ? saved.query.slice(0, 200) : "";
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot resume after login
    setMode(savedMode);
    setQuery(savedQuery);
    if (savedMode === "text") {
      if (savedQuery.trim()) setAutoRun(true);
      return;
    }
    const dataUrl = typeof saved.image === "string" && /^data:image\/(jpeg|png);base64,/.test(saved.image) ? saved.image : null;
    if (!dataUrl) return;
    void fetch(dataUrl).then((r) => r.blob()).then((blob) => {
      pickFileRef.current(new File([blob], blob.type === "image/png" ? "anh-tim-kiem.png" : "anh-tim-kiem.jpg", { type: blob.type }));
      if (savedMode === "image" || savedQuery.trim()) setAutoRun(true);
    }).catch(() => {});
  }, [isPreview, checking, me, initialPhotoId]);

  // Hand-off từ trang chủ (`?q=...` hoặc `?handoff=1` kèm ảnh trong sessionStorage): chạy 1 lần cho cả khách lẫn thành viên.
  useEffect(() => {
    if (isPreview || checking || initialPhotoId || handoffConsumedRef.current) return;
    try {
      if (me && sessionStorage.getItem(AI_PENDING_KEY)) return;
    } catch { /* ignore */ }

    if (initialQuery) {
      handoffConsumedRef.current = true;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot handoff from homepage ?q=
      setMode("text");
      setQuery(initialQuery);
      setAutoRun(true);
      return;
    }
    if (initialHandoff) {
      handoffConsumedRef.current = true;
      const saved = consumeAiHandoff(typeof window !== "undefined" ? window.sessionStorage : null);
      if (!saved) return;
      if (saved.mode === "text" && saved.query) {
        setMode("text");
        setQuery(saved.query);
        setAutoRun(true);
        return;
      }
      if (saved.mode === "image" && saved.image) {
        setMode("image");
        const name = saved.fileName || "anh-tim-kiem.jpg";
        void fetch(saved.image).then((r) => r.blob()).then((blob) => {
          const type = blob.type === "image/png" ? "image/png" : "image/jpeg";
          void pickFileRef.current(new File([blob], name, { type }));
          setAutoRun(true);
        }).catch(() => {});
      }
    }
  }, [isPreview, checking, me, initialPhotoId, initialQuery, initialHandoff]);

  useEffect(() => {
    if (!autoRun) return;
    const ready = mode === "text" ? query.trim() !== "" : file !== null;
    if (!ready) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot resume after login or homepage handoff
    setAutoRun(false);
    runRef.current();
  }, [autoRun, mode, query, file]);

  function focusSearchField() {
    if (mode === "image") fileInputRef.current?.focus();
    else queryRef.current?.focus();
  }

  function focusField(target: "query" | "file") {
    requestAnimationFrame(() => {
      if (target === "query") queryRef.current?.focus();
      else fileInputRef.current?.focus();
    });
  }

  async function run(event?: FormEvent) {
    event?.preventDefault();
    if (isPreview || checking || opRef.current !== null) return;

    let label = "";
    let searchMode: AiSearchMode = "text";
    let body: BodyInit | null = null;
    let decodeFile: File | null = null;
    const limit = 12; // Trang AI hiển thị tối đa 12 sản phẩm; BE chỉ trả những gì còn đang bán.
    let recordedQuery = "";

    setFieldError(null);

    // Tab Kết hợp: chỉ có ảnh thì tìm bằng ảnh, chỉ có chữ thì tìm bằng chữ.
    const effectiveMode = composedFallbackMode(mode, query, file);
    let searchQuery = "";

    // Synchronous validation trước khi chiếm lock: lỗi field/auth không để lại lock.
    if (effectiveMode === "text") {
      let q: string;
      try {
        q = validateQuery(query);
        recordedQuery = q;
      } catch (error) {
        setFieldError({ message: error instanceof Error ? t.error(error) : t("Mô tả chưa hợp lệ."), target: "query" });
        focusField("query");
        return;
      }
      label = `“${q}”`;
      searchMode = "text";
      if (!isPreview) {
        const url = new URL(window.location.href);
        if (url.searchParams.get("q") !== q || url.searchParams.has("anh") || url.searchParams.has("handoff")) {
          url.searchParams.set("q", q);
          url.searchParams.delete("anh");
          url.searchParams.delete("handoff");
          window.history.replaceState(null, "", url);
        }
      }
      body = JSON.stringify({ query: q, limit });
    } else if (effectiveMode === "image") {
      if (!file) {
        setFileError(t("Chọn 1 ảnh để tìm bằng ảnh."));
        return;
      }
      try {
        validateImageFile(file);
      } catch (error) {
        setFileError(error instanceof Error ? t.error(error) : t("Ảnh chưa hợp lệ."));
        return;
      }
      decodeFile = file;
      label = "";
      searchMode = "image";
      recordedQuery = file.name;
    } else {
      if (!file) {
        setFileError(t("Chế độ kết hợp cần 1 ảnh."));
        return;
      }
      try {
        validateImageFile(file);
      } catch (error) {
        setFileError(error instanceof Error ? t.error(error) : t("Ảnh chưa hợp lệ."));
        return;
      }
      let q = "";
      try {
        q = validateComposed(query, file).q;
        recordedQuery = q;
      } catch (error) {
        setFieldError({ message: error instanceof Error ? t.error(error) : t("Từ khóa chưa hợp lệ."), target: "query" });
        focusField("query");
        return;
      }
      searchQuery = q;
      decodeFile = file;
      label = `“${q}”`;
      searchMode = "multimodal";
    }

    pendingRef.current = { mode, query: recordedQuery && effectiveMode !== "image" ? recordedQuery : "", file: decodeFile };

    // Lock BEFORE the first await (image/composed decode included). A second
    // synchronous submit sees opRef and returns; UI shows loading immediately.
    const owner = ++generationRef.current;
    opRef.current = owner;
    const controller = new AbortController();
    abortRef.current = controller;
    setSlowWait(false);
    setState((current) => ({
      kind: "loading",
      label,
      previous: current.kind === "done" ? current : undefined,
    }));

    try {
      if (searchMode !== "text" && file) {
        let uploadFile = file;
        if (cropRect) {
          try {
            uploadFile = await cropImageFileInBrowser(file, cropRect);
          } catch {
            uploadFile = file;
          }
          if (!isOwner(owner)) return;
        }
        const form = new FormData();
        form.append("file", uploadFile);
        if (searchMode === "multimodal") {
          form.append("query", searchQuery);
          if (kindChosen && photoKind) form.append("photo_kind", photoKind);
        }
        form.append("limit", String(limit));
        body = form;
      }
      const outcome = await runAiSearchRequest({
        mode: searchMode,
        body: body!,
        decodeFile,
        controller,
        t,
      });
      if (!isOwner(owner) || outcome.kind === "aborted") return;
      if (outcome.kind === "decodeError") {
        setState({ kind: "idle" });
        setFileError(outcome.message);
        return;
      }
      if (outcome.kind === "session") {
        setState({ kind: "session", message: outcome.message });
        return;
      }
      if (outcome.kind === "limit") {
        setState({ kind: "limit" });
        return;
      }
      if (outcome.kind === "forbidden") {
        setState({ kind: "forbidden", message: outcome.message });
        return;
      }
      if (outcome.kind === "error") {
        setState({ kind: "error", message: outcome.message });
        return;
      }
      setState({ kind: "done", hits: outcome.hits, label });
      if (searchMode === "multimodal") setPhotoKind(outcome.photoKind);
      // Record successful real search to per-account history (fire-and-forget).
      // Only SUCCESS is recorded here; failures/cancellations are not faked.
      const modeMap: Record<string, "TEXT" | "IMAGE" | "MULTIMODAL"> = { text: "TEXT", image: "IMAGE", multimodal: "MULTIMODAL" };
      const refs = outcome.hits.map((h) => h.productId).slice(0, 50);
      if (me) void recordSearchHistory({
        mode: modeMap[searchMode] ?? "TEXT",
        query: recordedQuery || undefined,
        resultCount: outcome.hits.length,
        resultRefs: JSON.stringify(refs),
        status: "SUCCESS",
      }).catch(() => { /* history recording is best-effort; never blocks search */ });
    } finally {
      // Chỉ chủ sở hữu được mở lock; invalidation/new op không bị unlock nhầm.
      if (opRef.current === owner) {
        opRef.current = null;
        abortRef.current = null;
      }
    }
  }

  const busy = state.kind === "loading";
  const shown = state.kind === "loading" ? state.previous : state.kind === "done" ? state : undefined;
  const shownCount = shown?.hits.length ?? 0;
  const countLabel = shownCount > 0 ? `${shownCount} ${t.count("kết quả", shownCount)}` : "";
  const announcement = busy ? t("Đang tìm…") : state.kind === "done" ? countLabel || t("Không có kết quả") : "";
  const showSlowWait = busy && slowWait;
  useEffect(() => {
    if (state.kind !== "loading") return;
    const id = window.setTimeout(() => setSlowWait(true), AI_LONG_WAIT_MS);
    return () => window.clearTimeout(id);
  }, [state]);
  const fieldErrorOnFile = fieldError?.target === "file";
  const fieldErrorOnQuery = fieldError?.target === "query";
  const fileDescribedBy = fieldErrorOnFile ? "ai-mode-hint ai-field-error" : "ai-mode-hint";
  const queryDescribedBy = fieldErrorOnQuery ? "ai-mode-hint ai-field-error" : "ai-mode-hint";

  function renderOutput() {
    if (state.kind === "idle") {
      return <ExamplesBoard selected={selectedExample} onPick={pickExample} />;
    }

    const heading = (
      <div className="results-head">
        <h2>{t("Kết quả tìm kiếm")}</h2>
        <span className="result-count ai-result-status" aria-hidden="true">
          {countLabel ? <span style={{ visibility: busy ? "hidden" : "visible" }}>{countLabel}</span> : null}
          {countLabel || busy ? <span style={{ visibility: busy ? "visible" : "hidden" }}>{t("Đang tìm…")}</span> : null}
        </span>
      </div>
    );

    const resultGrid = (hits: AiHit[], best: boolean) => (
      <div className={`pgGrid ai-results-grid${best ? " ai-ranked" : ""}`} aria-busy={busy}>
        {hits.map((hit, index) => (
          <ProductCard key={hit.sourceId} product={hitToCard(hit)} priority={best && index === 0} />
        ))}
        {/* Góc ngắm khóa vào kết quả hạng 1 (đặt cuối để không lệch :nth-child). */}
        {best ? <span className="ai-rank-lock" aria-hidden="true" /> : null}
      </div>
    );
    const resultGroup = (title: string, hits: AiHit[], best: boolean) => (
      <section className="result-group" aria-label={title}>
        <h3>{title}</h3>
        {resultGrid(hits, best)}
      </section>
    );

    if (shown && shownCount > 0) {
      const groups = groupByMatch(shown.hits);
      return (
        <>
          {heading}
          {shown.label ? <p className="results-query">{shown.label}</p> : null}
          <div className="ai-scan-stage">
            {busy ? <AiScanOverlay /> : null}
            {groups ? (
              <div key={resultSetKey(shown)}>
                {groups.exact.length > 0 ? resultGroup(t("Đúng ý"), groups.exact, true) : null}
                {groups.near.length > 0 ? resultGroup(t("Gần giống"), groups.near, false) : null}
              </div>
            ) : (
              <div key={resultSetKey(shown)}>{resultGrid(shown.hits, true)}</div>
            )}
          </div>
          {shown.mock ? (
            <p className="result-provenance">{t("Kết quả mẫu dùng cho kiểm tra giao diện; không phải sản phẩm thật.")}</p>
          ) : null}
          <div className="src-results-bar">
            <button type="button" className="src-trigger-btn is-accent" onClick={() => setSourcingOpen(true)}>
              {t("Gửi yêu cầu tìm hàng")}
            </button>
          </div>
        </>
      );
    }

    if (state.kind === "loading") {
      return (
        <>
          {heading}
          {state.label ? <p className="results-query">{state.label}</p> : null}
          <div aria-busy="true"><AiSkeletonGrid count={SKELETON_COUNT} /></div>
          <div className="ai-wait-note" aria-live="polite" aria-atomic="true">
            {showSlowWait ? (
              <p className="ai-wait-text">{t("Đang chuẩn bị bộ tìm kiếm…")}</p>
            ) : null}
          </div>
        </>
      );
    }

    if (state.kind === "done") {
      return (
        <>
          {heading}
          <div className="empty-state">
            <h3>{t("Không có kết quả")}</h3>
            <p>{t("Thử đổi mô tả hoặc ảnh.")}</p>
            <div className="state-actions">
              <button className="text-button" type="button" onClick={focusSearchField}>
                {t("Sửa tìm kiếm")}</button>
              <button type="button" className="src-trigger-btn is-accent" onClick={() => setSourcingOpen(true)}>
                {t("Gửi yêu cầu tìm hàng")}
              </button>
            </div>
          </div>
        </>
      );
    }

    if (state.kind === "error") {
      return (
        <>
          {heading}
          <div ref={errorRef} className="status error" role="alert" tabIndex={-1}>{t.text(state.message)}</div>
          <div className="state-actions">
            {!isPreview ? (
              <button className="text-button" type="button" onClick={() => run()}>{t("Thử lại")}</button>
            ) : null}
            <button className="text-button" type="button" onClick={focusSearchField}>
              {t("Sửa tìm kiếm")}</button>
          </div>
        </>
      );
    }

    if (state.kind === "limit") {
      return (
        <>
          {heading}
          <AiGuestLimitBanner bannerRef={errorRef} onBeforeNavigate={savePending} />
          <div className="state-actions">
            <button className="text-button" type="button" onClick={focusSearchField}>
              {t("Sửa tìm kiếm")}</button>
          </div>
        </>
      );
    }

    if (state.kind === "session") {
      return (
        <>
          {heading}
          <div ref={errorRef} className="status error" role="alert" tabIndex={-1}>{t.text(state.message)}</div>
          <div className="state-actions">
            <CustomerAuthLink className="text-button">{t("Đăng nhập →")}</CustomerAuthLink>
            <button className="text-button" type="button" onClick={focusSearchField}>
              {t("Sửa tìm kiếm")}</button>
          </div>
        </>
      );
    }

    return (
      <>
        {heading}
        <div ref={errorRef} className="status error" role="alert" tabIndex={-1}>{t.text(state.message)}</div>
        <div className="state-actions">
          <Link className="text-button" href="/tai-khoan">{t("Tài khoản của tôi →")}</Link>
          <button className="text-button" type="button" onClick={focusSearchField}>
            {t("Sửa tìm kiếm")}</button>
        </div>
      </>
    );
  }

  const queryField = (
    <div className="field query-field">
      <label htmlFor="ai-query">{mode === "composed" ? t("Muốn đổi gì?") : t("Mô tả")}</label>
      <textarea
        ref={queryRef}
        className="textarea"
        id="ai-query"
        name="q"
        value={query}
        onChange={(event) => {
          invalidatePending();
          setQuery(event.target.value);
          if (fieldErrorOnQuery) setFieldError(null);
        }}
        maxLength={200}
        placeholder={mode === "composed" ? t("áo này màu đen…") : t("áo khoác đen dáng rộng…")}
        aria-invalid={fieldErrorOnQuery || undefined}
        aria-describedby={queryDescribedBy}
      />
      {mode === "composed" ? (
        <div className="change-examples">
          {AI_CHANGE_EXAMPLES.map((example) => (
            <button
              key={example}
              className="mini-button"
              type="button"
              onClick={() => {
                invalidatePending();
                setQuery(t(example));
                if (fieldErrorOnQuery) setFieldError(null);
              }}
            >
              {t(example)}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );

  const uploadField = (
    <div className="field upload-field">
      <span className="ai-sr-only" id="ai-image-label">{t("Ảnh tham chiếu")}</span>
      <input
        ref={fileInputRef}
        className="ai-sr-only"
        id="ai-file"
        name="file"
        type="file"
        accept="image/*"
        onChange={(event) => onFile(event.target.files)}
        aria-labelledby="ai-image-label"
        aria-invalid={fieldErrorOnFile || undefined}
        aria-describedby={fileDescribedBy}
      />
      {file && previewUrl ? (
        <div className="src-crop-wrap">
          <PhotoCropper
            src={previewUrl}
            alt={file.name}
            crop={cropRect}
            onChange={(next) => {
              invalidatePending();
              setCropRect(next);
              forgetPhotoKind();
            }}
            disabled={busy}
          />
          <div className="reference-compact">
            <span className="reference-meta">
              <span className="file-name">{file.name}</span>
            </span>
            <span className="reference-actions">
              <button className="mini-button" type="button" onClick={() => fileInputRef.current?.click()}>
                {t("Thay ảnh")}</button>
              <button className="mini-button" type="button" aria-label={t("Xóa ảnh tham chiếu")} onClick={removeFile}>
                {t("Xóa")}</button>
            </span>
          </div>
        </div>
      ) : (
        <label className="upload-select" htmlFor="ai-file">
          <AiUploadIcon />
          <span>{t("Chọn ảnh")}</span>
          <span className="upload-paste-hint">{t("hoặc dán Ctrl+V")}</span>
        </label>
      )}
      {mode === "composed" && file && photoKind ? (
        <label className="photo-kind">
          <span>{t("Món trong ảnh")}</span>
          <select
            value={photoKind}
            disabled={busy}
            onChange={(event) => {
              const next = toPhotoKind(event.target.value);
              if (!next) return;
              setPhotoKind(next);
              setKindChosen(true);
              if (query.trim()) setAutoRun(true);
            }}
          >
            {PHOTO_KINDS.filter((kind) => kind !== "other" || photoKind === "other").map((kind) => (
              <option key={kind} value={kind}>{t(PHOTO_KIND_LABELS[kind])}</option>
            ))}
          </select>
        </label>
      ) : null}
    </div>
  );

  return (
    <StorefrontShell active="/tim-kiem-ai" themed palette="customer" header="customer">
      <div className="aiPage">
        <div className="ai-shell">
          <section className="ai-input" aria-labelledby="search-title">
            <span className="ai-motif" aria-hidden="true">
              <svg viewBox="0 0 48 48" focusable="false" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 4H32" />
                <path d="M32 4H44" strokeDasharray="6 5" />
                <path d="M44 4V44" />
              </svg>
            </span>
            <h1 id="search-title">{t("Tìm đồ")}</h1>
            <form className="search-form" onSubmit={run} aria-label={t("Tìm bằng AI")}>
              <div className="mode-switch" role="group" aria-label={t("Cách tìm kiếm")}>
                {AI_MODES.map((item) => (
                  <button
                    key={item}
                    type="button"
                    aria-pressed={mode === item}
                    onClick={() => {
                      invalidatePending();
                      setMode(item);
                      setFieldError(null);
                    }}
                  >
                    {item === "text" ? t("Chữ") : item === "image" ? t("Ảnh") : t("Kết hợp")}
                  </button>
                ))}
              </div>
              <p className="mode-hint" id="ai-mode-hint">{t.text(AI_MODE_HINTS[mode])}</p>

              {mode === "text" ? queryField : mode === "image" ? uploadField : <>{uploadField}{queryField}</>}

              {fieldError ? (
                <p className="panel-error" id="ai-field-error" role="alert">{t.text(fieldError.message)}</p>
              ) : null}

              <button
                className="search-submit"
                type="submit"
                disabled={busy || preparing || checking || isPreview}
                data-busy={busy ? "true" : undefined}
                aria-busy={busy || undefined}
                aria-describedby={isPreview ? "ai-preview-limit" : undefined}
              >
                {busy ? <AiSquiggleIcon /> : <AiSearchIcon />}
                <span>{busy ? t("Đang tìm…") : t("Tìm kiếm")}</span>
              </button>

              {isPreview ? (
                <p className="panel-note" id="ai-preview-limit">{t("Dạng xem thử: nút tìm kiếm không gửi AI thật.")}</p>
              ) : null}

              <button
                type="button"
                className="src-trigger-btn"
                style={{ width: "100%", justifyContent: "center" }}
                onClick={() => setSourcingOpen(true)}
              >
                {t("Gửi yêu cầu tìm hàng")}
              </button>
            </form>
          </section>

          <section className="ai-output" aria-label={t("Kết quả tìm kiếm")} ref={outputRef} tabIndex={-1}>
            {preview ? (
              <p className="preview-note" role="note">
                {t("Dạng xem thử (mock) — không gọi AI thật · ?preview=")}{preview}
              </p>
            ) : null}
            <div className="ai-sr-only" role="status">{announcement}</div>
            {checking ? <p className="search-status" role="status">{t("Đang kiểm tra tài khoản…")}</p> : renderOutput()}
          </section>
        </div>
      </div>
      <SourcingRequestModal
        open={sourcingOpen}
        onClose={() => setSourcingOpen(false)}
        initialDescription={query.trim()}
        initialPhoto={file && previewUrl ? { file, previewUrl, crop: cropRect } : null}
        returnPath="/tim-kiem-ai"
      />
    </StorefrontShell>
  );
}
