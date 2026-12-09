"use client";

import { CustomerAuthLink } from "@/components/customer-auth/customer-auth-link";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
} from "react";
import { useT } from "@/i18n/provider";
import { ProductCard } from "@/components/storefront/product-card";
import { CatalogPhoto } from "@/components/ui/catalog-photo";
import { Icon } from "@/components/ui/icon";
import { SourcingRequestModal } from "@/components/sourcing/sourcing-request-modal";
import { readSourcingDraft } from "@/lib/sourcing";
import {
  AiGuestLimitBanner,
  AiReferenceThumb,
  AiSearchIcon,
  AiSkeletonGrid,
  AiSquiggleIcon,
  AiUploadIcon,
  fileToDataUrl,
  runAiSearchRequest,
} from "@/components/ai/ai-search-shared";
import { AI_EXAMPLES } from "@/app/tim-kiem-ai/ai-fixtures";
import { authMe, type AuthIdentity } from "@/lib/customer-auth-client";
import { recordSearchHistory } from "@/lib/customer-account-client";
import { localizedCategoryName } from "@/lib/customer-catalog";
import type { HomeFeedProduct } from "@/lib/home-feed";
import type { AiSearchMode } from "@/lib/ai-client";
import { normalizeImage } from "@/lib/image-normalize";
import { validateImageFile } from "@/lib/ai-full";
import { validateQuery, type AiHit } from "@/lib/ai-search";
import {
  AI_LONG_WAIT_MS,
  AI_PENDING_KEY,
  buildAiHandoffHref,
  hitToCard,
  saveAiHandoff,
} from "@/lib/ai-handoff";

const HOME_RESULT_LIMIT = 8;

type DoneState = { kind: "done"; mode: "text" | "image"; label: string; hits: AiHit[] };

type HomeSearchState =
  | { kind: "idle" }
  | { kind: "loading"; mode: "text" | "image"; label: string; previous?: DoneState }
  | DoneState
  | { kind: "error"; mode: "text" | "image"; message: string }
  | { kind: "limit" }
  | { kind: "session"; message: string }
  | { kind: "forbidden"; message: string };

type LastSearch =
  | { mode: "text"; query: string }
  | { mode: "image"; file: File; label: string }
  | null;

function sanitizeSlug(raw: string, fallback: string): string {
  return (
    raw
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48) || fallback
  );
}

export function HomeAiSearch({ photos }: { photos: HomeFeedProduct[] }) {
  const t = useT();
  const router = useRouter();
  const baseId = useId();
  const inputId = `${baseId}-q`;
  const fileInputId = `${baseId}-file`;

  const [me, setMe] = useState<AuthIdentity | null>(null);
  const [query, setQuery] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewFailed, setPreviewFailed] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [activeStarter, setActiveStarter] = useState<string>("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [slowWait, setSlowWait] = useState(false);
  const [state, setState] = useState<HomeSearchState>({ kind: "idle" });
  const [lastSearch, setLastSearch] = useState<LastSearch>(null);
  const [sourcingOpen, setSourcingOpen] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("sourcing") !== "1" && !readSourcingDraft(window.sessionStorage, "/")) return;
    const id = requestAnimationFrame(() => setSourcingOpen(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const generationRef = useRef(0);
  const opRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const pickTicketRef = useRef(0);
  const dragDepthRef = useRef(0);
  const lastSearchRef = useRef<LastSearch>(null);
  const imageDataUrlRef = useRef<string | null>(null);

  const queryRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    authMe()
      .then((identity) => { if (live) setMe(identity); })
      .catch(() => {});
    return () => { live = false; };
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  useEffect(() => {
    return () => {
      generationRef.current += 1;
      pickTicketRef.current += 1;
      abortRef.current?.abort();
      abortRef.current = null;
      opRef.current = null;
    };
  }, []);

  const busy = state.kind === "loading";
  const shown = state.kind === "loading" ? state.previous : state.kind === "done" ? state : undefined;
  const visibleHits = shown?.hits.slice(0, HOME_RESULT_LIMIT) ?? [];
  const countLabel = visibleHits.length ? `${visibleHits.length} ${t.count("kết quả", visibleHits.length)}` : "";
  const announcement = busy ? t("Đang tìm…") : state.kind === "done" ? countLabel || t("Không có kết quả") : "";
  const showSlowWait = busy && slowWait;

  useEffect(() => {
    if (state.kind !== "loading") return;
    const id = window.setTimeout(() => setSlowWait(true), AI_LONG_WAIT_MS);
    return () => window.clearTimeout(id);
  }, [state]);

  useEffect(() => {
    if (state.kind === "error" || state.kind === "limit" || state.kind === "session" || state.kind === "forbidden") {
      errorRef.current?.focus({ preventScroll: true });
    }
  }, [state]);

  function invalidatePending() {
    generationRef.current += 1;
    if (opRef.current !== null) {
      abortRef.current?.abort();
      abortRef.current = null;
      opRef.current = null;
    }
    setSlowWait(false);
    setState((current) => current.kind === "loading" ? current.previous ?? { kind: "idle" } : current);
  }

  function isOwner(owner: number) {
    return generationRef.current === owner && opRef.current === owner;
  }

  async function executeSearch(request: LastSearch) {
    if (!request) return;
    invalidatePending();

    let searchMode: AiSearchMode = "text";
    let body: BodyInit;
    let decodeFile: File | null = null;
    let label = "";
    let recordedQuery = "";

    if (request.mode === "text") {
      pickTicketRef.current += 1;
      setPreparing(false);
      searchMode = "text";
      label = `“${request.query}”`;
      recordedQuery = request.query;
      body = JSON.stringify({ query: request.query, limit: HOME_RESULT_LIMIT });
    } else {
      searchMode = "image";
      decodeFile = request.file;
      label = request.label;
      recordedQuery = request.file.name;
      const form = new FormData();
      form.append("file", request.file);
      form.append("limit", String(HOME_RESULT_LIMIT));
      body = form;
    }

    lastSearchRef.current = request;
    setLastSearch(request);
    const owner = ++generationRef.current;
    opRef.current = owner;
    const controller = new AbortController();
    abortRef.current = controller;
    setSlowWait(false);
    setFieldError(null);
    setState((current) => ({
      kind: "loading",
      mode: request.mode,
      label,
      previous: current.kind === "done" ? current : undefined,
    }));

    try {
      const outcome = await runAiSearchRequest({
        mode: searchMode,
        body,
        decodeFile,
        controller,
        t,
      });
      if (!isOwner(owner) || outcome.kind === "aborted") return;
      if (outcome.kind === "decodeError") {
        setState({ kind: "idle" });
        setFieldError(outcome.message);
        return;
      }
      if (outcome.kind === "limit") {
        setState({ kind: "limit" });
        return;
      }
      if (outcome.kind === "session") {
        setState({ kind: "session", message: outcome.message });
        return;
      }
      if (outcome.kind === "forbidden") {
        setState({ kind: "forbidden", message: outcome.message });
        return;
      }
      if (outcome.kind === "error") {
        setState({ kind: "error", mode: request.mode, message: outcome.message });
        return;
      }
      setState({ kind: "done", mode: request.mode, label, hits: outcome.hits });

      if (me) {
        const refs = outcome.hits.map((h) => h.productId).slice(0, 50);
        void recordSearchHistory({
          mode: request.mode === "image" ? "IMAGE" : "TEXT",
          query: recordedQuery || undefined,
          resultCount: outcome.hits.length,
          resultRefs: JSON.stringify(refs),
          status: "SUCCESS",
        }).catch(() => {});
      }
    } finally {
      if (opRef.current === owner) {
        opRef.current = null;
        abortRef.current = null;
      }
    }
  }

  async function pickFileAndSearch(original: File, starterKey = "", labelOverride?: string) {
    invalidatePending();
    const ticket = ++pickTicketRef.current;
    setPreparing(true);
    setFieldError(null);
    setActiveStarter(starterKey);
    imageDataUrlRef.current = null;

    let normalized: File;
    try {
      if (original.size <= 0) throw new Error("empty");
      normalized = await normalizeImage(original);
      validateImageFile(normalized);
    } catch {
      if (ticket !== pickTicketRef.current) return;
      setPreparing(false);
      setFieldError(t("Ảnh này chưa đọc được. Thử ảnh JPG hoặc PNG nhé."));
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    if (ticket !== pickTicketRef.current) return;

    setPreparing(false);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(normalized);
    setPreviewUrl(URL.createObjectURL(normalized));
    setPreviewFailed(false);

    if (normalized.size <= 3 * 1024 * 1024) {
      void fileToDataUrl(normalized)
        .then((dataUrl) => {
          if (ticket === pickTicketRef.current) imageDataUrlRef.current = dataUrl;
        })
        .catch(() => {});
    }

    const label = labelOverride || normalized.name;
    void executeSearch({ mode: "image", file: normalized, label });
  }

  function removeFile() {
    invalidatePending();
    pickTicketRef.current += 1;
    setPreparing(false);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(null);
    setPreviewUrl(null);
    setPreviewFailed(false);
    imageDataUrlRef.current = null;
    if (activeStarter.startsWith("photo-")) setActiveStarter("");
    if (lastSearchRef.current?.mode === "image") {
      lastSearchRef.current = null;
      setLastSearch(null);
      setState({ kind: "idle" });
    }
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function handleTextSubmit(event?: FormEvent) {
    event?.preventDefault();
    if (preparing) return;
    const trimmed = query.trim();
    if (!trimmed && file) {
      void executeSearch({ mode: "image", file, label: file.name });
      return;
    }
    try {
      const q = validateQuery(query);
      setFieldError(null);
      void executeSearch({ mode: "text", query: q });
    } catch (error) {
      setFieldError(error instanceof Error ? t.error(error) : t("Mô tả chưa hợp lệ."));
      queryRef.current?.focus();
    }
  }

  function handleExamplePrompt(exampleId: string, rawQuery: string) {
    const text = t.text(rawQuery);
    setQuery(text);
    setActiveStarter(`text-${exampleId}`);
    setFieldError(null);
    try {
      const q = validateQuery(text);
      void executeSearch({ mode: "text", query: q });
    } catch (error) {
      setFieldError(error instanceof Error ? t.error(error) : t("Mô tả chưa hợp lệ."));
    }
  }

  async function handleSamplePhoto(photo: HomeFeedProduct) {
    if (!photo.imageUrl || !photo.imageUrl.startsWith("/")) return;
    invalidatePending();
    const ticket = ++pickTicketRef.current;
    setFieldError(null);
    setActiveStarter(`photo-${photo.id}`);
    setPreparing(true);
    try {
      const response = await fetch(photo.imageUrl);
      if (!response.ok) throw new Error("fetch");
      const blob = await response.blob();
      if (ticket !== pickTicketRef.current) return;
      const type = blob.type.startsWith("image/") ? blob.type : "image/jpeg";
      const ext = type === "image/png" ? "png" : "jpg";
      const fileName = `${sanitizeSlug(photo.name, `san-pham-${photo.id}`)}.${ext}`;
      const sampleFile = new File([blob], fileName, { type });
      const label = localizedCategoryName(t.lang, photo.categoryName, photo.categoryNameEn) ?? photo.name;
      await pickFileAndSearch(sampleFile, `photo-${photo.id}`, label);
    } catch {
      if (ticket !== pickTicketRef.current) return;
      setPreparing(false);
      setFieldError(t("Ảnh này chưa đọc được. Thử ảnh JPG hoặc PNG nhé."));
    }
  }

  // Clipboard image paste (Ctrl+V / ⌘V): triggers only when clipboard carries an image.
  const pasteRef = useRef<(event: ClipboardEvent) => void>(() => {});
  useEffect(() => {
    pasteRef.current = (event) => {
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
      if (fileInputRef.current) fileInputRef.current.value = "";
      void pickFileAndSearch(named);
    };
  });
  useEffect(() => {
    const listener = (event: ClipboardEvent) => pasteRef.current(event);
    document.addEventListener("paste", listener);
    return () => document.removeEventListener("paste", listener);
  }, []);

  function onDragEnter(event: DragEvent<HTMLDivElement>) {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    dragDepthRef.current += 1;
    setDragging(true);
  }

  function onDragOver(event: DragEvent<HTMLDivElement>) {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  }

  function onDragLeave(event: DragEvent<HTMLDivElement>) {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setDragging(false);
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    dragDepthRef.current = 0;
    setDragging(false);
    const dropped = event.dataTransfer.files?.[0];
    if (dropped) void pickFileAndSearch(dropped);
  }

  function savePendingForLogin() {
    const last = lastSearchRef.current;
    if (!last) return;
    try {
      if (last.mode === "text") {
        window.sessionStorage.setItem(
          AI_PENDING_KEY,
          JSON.stringify({ mode: "text", query: last.query, at: Date.now() }),
        );
        return;
      }
      const base = { mode: "image", query: "", at: Date.now() };
      window.sessionStorage.setItem(AI_PENDING_KEY, JSON.stringify(base));
      if (imageDataUrlRef.current) {
        window.sessionStorage.setItem(AI_PENDING_KEY, JSON.stringify({ ...base, image: imageDataUrlRef.current }));
      } else if (last.file.size <= 3 * 1024 * 1024) {
        void fileToDataUrl(last.file)
          .then((dataUrl) => {
            window.sessionStorage.setItem(AI_PENDING_KEY, JSON.stringify({ ...base, image: dataUrl }));
          })
          .catch(() => {});
      }
    } catch { /* ignore */ }
  }

  async function openAllImageResults() {
    const activeFile = lastSearchRef.current?.mode === "image" ? lastSearchRef.current.file : file;
    let dataUrl = imageDataUrlRef.current;
    if (!dataUrl && activeFile) {
      try {
        dataUrl = await fileToDataUrl(activeFile);
        imageDataUrlRef.current = dataUrl;
      } catch {
        dataUrl = null;
      }
    }
    if (dataUrl) {
      saveAiHandoff(typeof window !== "undefined" ? window.sessionStorage : null, {
        mode: "image",
        image: dataUrl,
        fileName: activeFile?.name || "anh-tim-kiem.jpg",
      });
      router.push(buildAiHandoffHref({ mode: "image" }));
      return;
    }
    router.push("/tim-kiem-ai");
  }

  const activeMode: "text" | "image" =
    state.kind === "loading" || state.kind === "done" || state.kind === "error"
      ? state.mode
      : lastSearch?.mode ?? "text";

  const activeTextQuery =
    lastSearch?.mode === "text" ? lastSearch.query : query.trim();

  const isImageScanning = (busy && activeMode === "image") || preparing;
  const samplePhotos = photos.filter((p) => p.imageUrl).slice(0, 3);

  function renderResultsBody() {
    if (visibleHits.length > 0) {
      return (
        <div
          className="pgGrid ai-results-grid hmAiResultsGrid"
          aria-busy={busy}
          key={`${visibleHits.length}|${visibleHits.slice(0, 4).map((hit) => hit.sourceId).join(",")}`}
        >
          {visibleHits.map((hit) => (
            <ProductCard key={hit.sourceId} product={hitToCard(hit)} />
          ))}
        </div>
      );
    }

    if (state.kind === "loading") {
      return (
        <>
          <div aria-busy="true"><AiSkeletonGrid count={HOME_RESULT_LIMIT} className="hmAiResultsGrid" /></div>
          <div className="ai-wait-note" aria-live="polite" aria-atomic="true">
            {showSlowWait ? <p className="ai-wait-text">{t("Đang chuẩn bị bộ tìm kiếm…")}</p> : null}
          </div>
        </>
      );
    }

    if (state.kind === "done") {
      return (
        <div className="hmAiEmpty">
          <strong>{t("Không có kết quả")}</strong>
          <p>{t("Thử đổi mô tả hoặc ảnh.")}</p>
          <div style={{ display: "flex", gap: "10px", justifyContent: "center", flexWrap: "wrap", marginTop: "8px" }}>
            <button
              className="hmAiRetryBtn"
              type="button"
              onClick={() => queryRef.current?.focus()}
            >
              {t("Sửa tìm kiếm")}
            </button>
            <button
              type="button"
              className="src-trigger-btn is-accent"
              onClick={() => setSourcingOpen(true)}
            >
              {t("Gửi yêu cầu tìm hàng")}
            </button>
          </div>
        </div>
      );
    }

    if (state.kind === "limit") {
      return (
        <AiGuestLimitBanner
          bannerRef={errorRef}
          onBeforeNavigate={savePendingForLogin}
        />
      );
    }

    if (state.kind === "error") {
      return (
        <div ref={errorRef} className="hmState hmStateError hmAiAlert" role="alert" tabIndex={-1}>
          <div>
            <strong>{t.text(state.message)}</strong>
          </div>
          <div className="hmAiAlertActions">
            <button
              className="hmCta hmCtaBrand hmRetry"
              type="button"
              onClick={() => void executeSearch(lastSearchRef.current)}
            >
              {t("Thử lại")}
            </button>
          </div>
        </div>
      );
    }

    if (state.kind === "session") {
      return (
        <div ref={errorRef} className="hmState hmStateError hmAiAlert" role="alert" tabIndex={-1}>
          <div>
            <strong>{t.text(state.message)}</strong>
          </div>
          <div className="hmAiAlertActions">
            <CustomerAuthLink className="hmCta hmCtaBrand hmRetry">
              {t("Đăng nhập →")}
            </CustomerAuthLink>
          </div>
        </div>
      );
    }

    if (state.kind === "forbidden") {
      return (
        <div ref={errorRef} className="hmState hmStateError hmAiAlert" role="alert" tabIndex={-1}>
          <div>
            <strong>{t.text(state.message)}</strong>
          </div>
          <div className="hmAiAlertActions">
            <Link className="hmCta hmCtaGhost hmRetry" href="/tai-khoan">
              {t("Tài khoản của tôi →")}
            </Link>
          </div>
        </div>
      );
    }

    return null;
  }

  return (
    <>
      <div className="hmAiSpread">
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

          <form className="hmAiTextForm" onSubmit={handleTextSubmit} aria-label={t("Tìm bằng AI")}>
            <div className="hmAiInputWrap">
              <label className="hmAiSrOnly" htmlFor={inputId}>{t("Mô tả")}</label>
              <input
                ref={queryRef}
                id={inputId}
                className="hmAiInput"
                type="text"
                value={query}
                maxLength={200}
                placeholder={t("áo khoác đen dáng rộng…")}
                aria-invalid={fieldError ? true : undefined}
                onChange={(event) => {
                  invalidatePending();
                  setQuery(event.target.value);
                  setActiveStarter("");
                  if (fieldError) setFieldError(null);
                }}
              />
              {query ? (
                <button
                  type="button"
                  className="hmAiClearBtn"
                  aria-label={t("Xóa từ khóa")}
                  onClick={() => {
                    invalidatePending();
                    setQuery("");
                    setActiveStarter("");
                    setFieldError(null);
                    queryRef.current?.focus();
                  }}
                >
                  <Icon name="x" size={14} />
                </button>
              ) : null}
            </div>
            <button
              className="hmAiSubmit"
              type="submit"
              disabled={busy || preparing}
              data-busy={busy ? "true" : undefined}
              aria-busy={busy || undefined}
            >
              {busy && activeMode === "text" ? <AiSquiggleIcon /> : <AiSearchIcon size={18} />}
              <span>{busy && activeMode === "text" ? t("Đang tìm…") : t("Tìm kiếm")}</span>
            </button>
          </form>

          <div className="hmAiDivider" aria-hidden="true">
            <span />
            <b>{t("hoặc")}</b>
            <span />
          </div>

          <div
            className="hmAiDropZone"
            data-drag={dragging ? "true" : undefined}
            data-has-file={file ? "true" : undefined}
            onDragEnter={onDragEnter}
            onDragOver={onDragOver}
            onDragLeave={onDragLeave}
            onDrop={onDrop}
          >
            <input
              ref={fileInputRef}
              id={fileInputId}
              className="hmAiSrOnly"
              type="file"
              accept="image/*"
              onChange={(event) => {
                const picked = event.target.files?.[0];
                if (picked) void pickFileAndSearch(picked);
              }}
            />
            {file && previewUrl ? (
              <div className="hmAiRefCard">
                <AiReferenceThumb
                  src={previewUrl}
                  fileName={file.name}
                  scanning={isImageScanning}
                  failed={previewFailed}
                  onError={() => setPreviewFailed(true)}
                />
                <div className="hmAiRefMeta">
                  <span className="hmAiRefName">{file.name}</span>
                  <span className="hmAiRefState">
                    {preparing
                      ? t("Đang chuẩn bị ảnh…")
                      : busy && activeMode === "image"
                        ? t("Đang tìm…")
                        : t("Ảnh tham chiếu đã chọn: {0}", [file.name])}
                  </span>
                </div>
                <div className="hmAiRefActions">
                  <button
                    type="button"
                    className="hmAiMiniBtn"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    {t("Thay ảnh")}
                  </button>
                  <button
                    type="button"
                    className="hmAiMiniBtn"
                    aria-label={t("Xóa ảnh tham chiếu")}
                    onClick={removeFile}
                  >
                    {t("Xóa")}
                  </button>
                </div>
              </div>
            ) : (
              <label className="hmAiDropLabel" htmlFor={fileInputId}>
                <span className="hmAiDropIcon" aria-hidden="true">
                  <AiUploadIcon size={20} />
                </span>
                <span className="hmAiDropDesktop">
                  {dragging ? t("Thả ảnh vào đây") : preparing ? t("Đang chuẩn bị ảnh…") : t("Thả ảnh, chọn từ máy hoặc dán Ctrl+V")}
                </span>
                <span className="hmAiDropMobile">
                  {preparing ? t("Đang chuẩn bị ảnh…") : t("Chọn hoặc chụp ảnh")}
                </span>
              </label>
            )}
          </div>

          {fieldError ? (
            <p className="hmAiFieldError" role="alert">{t.text(fieldError)}</p>
          ) : null}
        </div>

        <div className="hmAiStarters">
          <div className="hmAiStartersHead">
            <span className="hmAiStartersLabel">{t("Thử nhanh")}</span>
            <Link className="hmAiStudioLink" href="/tim-kiem-ai">
              {t("Mở trang AI →")}
            </Link>
          </div>

          {samplePhotos.length > 0 ? (
            <ul className="hmAiPhotoGrid">
              {samplePhotos.map((photo) => {
                const label = localizedCategoryName(t.lang, photo.categoryName, photo.categoryNameEn) ?? photo.name;
                const pressed = activeStarter === `photo-${photo.id}`;
                return (
                  <li key={photo.id}>
                    <button
                      type="button"
                      className="hmAiPhotoCard"
                      aria-pressed={pressed}
                      aria-label={t("Tìm bằng ảnh: {0}", [label])}
                      onClick={() => void handleSamplePhoto(photo)}
                    >
                      <span className="hmAiPhotoMedia">
                        {photo.imageUrl ? <CatalogPhoto src={photo.imageUrl} alt={label} sizes="(max-width: 760px) 104px, 150px" maxWidth={480} /> : null}
                      </span>
                      <span className="hmAiPhotoCaption">
                        <span>{label}</span>
                        <Icon name="arrowUpRight" size={13} />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : null}

          <div className="hmAiPromptChips" role="group" aria-label={t("Gợi ý để bắt đầu")}>
            {AI_EXAMPLES.map((example) => {
              const label = t.text(example.query);
              return (
                <button
                  key={example.id}
                  type="button"
                  className="hmAiChip"
                  aria-pressed={activeStarter === `text-${example.id}`}
                  onClick={() => handleExamplePrompt(example.id, example.query)}
                >
                  <AiSearchIcon size={14} />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="hmAiSrOnly" role="status">{announcement}</div>
      {state.kind !== "idle" ? (
        <div className="hmAiResults">
          <div className="hmAiResultsHead">
            <div className="hmAiResultsTitleGroup">
              <h3 className="hmAiResultsTitle">{t("Kết quả tìm kiếm")}</h3>
              {state.kind === "loading" || state.kind === "done" ? (
                <span className="hmAiResultsQuery">{shown ? shown.label : state.label}</span>
              ) : null}
              <span className="hmAiResultsCount hmAiResultStatus" aria-hidden="true">
                {countLabel ? <span style={{ visibility: busy ? "hidden" : "visible" }}>{countLabel}</span> : null}
                {countLabel || busy ? <span style={{ visibility: busy ? "visible" : "hidden" }}>{t("Đang tìm…")}</span> : null}
              </span>
            </div>

            <div className="hmAiResultsTools" data-refining={busy}>
              <button
                type="button"
                className="src-trigger-btn is-accent"
                onClick={() => setSourcingOpen(true)}
              >
                {t("Gửi yêu cầu tìm hàng")}
              </button>
              {visibleHits.length > 0 ? (
                shown?.mode === "image" ? (
                  <button
                    type="button"
                    className="hmAiAllLink"
                    onClick={() => void openAllImageResults()}
                  >
                    {t("Xem tất cả kết quả →")}
                  </button>
                ) : (
                  <Link
                    className="hmAiAllLink"
                    href={buildAiHandoffHref({ mode: "text", query: activeTextQuery })}
                  >
                    {t("Xem tất cả kết quả →")}
                  </Link>
                )
              ) : null}
              <button
                type="button"
                className="hmAiCloseBtn"
                onClick={() => {
                  invalidatePending();
                  pickTicketRef.current += 1;
                  setPreparing(false);
                  setState({ kind: "idle" });
                }}
              >
                {t("Đóng kết quả")}
              </button>
            </div>
          </div>

          {renderResultsBody()}
        </div>
      ) : null}
      <SourcingRequestModal
        open={sourcingOpen}
        onClose={() => setSourcingOpen(false)}
        initialDescription={query.trim()}
        initialPhoto={file && previewUrl ? { file, previewUrl, crop: null } : null}
        returnPath="/"
      />
    </>
  );
}
