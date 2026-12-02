"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { createDecoder, successFeedback } from "@/lib/camera-decoder";
import { SCAN_ERROR_MESSAGES, classifyCameraError, createConfirmer, scanReducer, viewfinderCrop, type ScanErrorKind, type ScanState } from "@/lib/camera-scan";
import { Icon } from "./icons";
import { AdminModal } from "./modal";
import "./camera-scan.css";

const FRAME_GAP_MS = 110;

function unavailable(): ScanErrorKind | null {
  if (typeof window === "undefined") return null;
  if (!window.isSecureContext) return "insecure";
  if (!navigator.mediaDevices?.getUserMedia) return "unsupported";
  return null;
}


/** Mounted only while the modal is open, so mount = camera on and unmount = every track stopped. */
function CameraView({ onCode, onClose }: { onCode: (code: string) => void; onClose: () => void }) {
  const [state, dispatch] = useReducer(scanReducer, { phase: "starting" } as ScanState);
  const [attempt, setAttempt] = useState(0);
  const video = useRef<HTMLVideoElement>(null);
  const track = useRef<MediaStreamTrack | null>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const onCodeRef = useRef(onCode);
  useEffect(() => { onCodeRef.current = onCode; });

  useEffect(() => {
    const blocked = unavailable();
    if (blocked) { dispatch({ type: "fail", kind: blocked }); return; }
    let cancelled = false;
    let stream: MediaStream | null = null;
    let timer = 0;
    const confirm = createConfirmer(2, 1200);

    function stop() {
      window.clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
      stream = null; track.current = null;
      if (video.current) video.current.srcObject = null;
    }

    async function start() {
      try {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } } });
        } catch (e) {
          if (classifyCameraError(e) !== "no-camera") throw e;
          stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
        }
        if (cancelled) { stop(); return; }
        const el = video.current;
        if (!el) { stop(); return; }
        const t = stream.getVideoTracks()[0] as MediaStreamTrack | undefined;
        track.current = t ?? null;
        el.srcObject = stream;
        try {
          await el.play();
        } catch {
          throw Object.assign(new Error("play"), { name: "PlayFailed" }); // not a permission problem
        }
        if (cancelled) { stop(); return; }
        let decoder: Awaited<ReturnType<typeof createDecoder>>;
        try {
          decoder = await createDecoder();
        } catch {
          throw Object.assign(new Error("decoder"), { name: "DecoderLoadError" });
        }
        if (cancelled) { stop(); return; }
        dispatch({ type: "ready", torchAvailable: Boolean((t?.getCapabilities?.() as { torch?: boolean } | undefined)?.torch) });
        const tick = async () => {
          if (cancelled) return;
          if (el.readyState >= 2 && el.videoWidth > 0) {
            try {
              // Decode only what is inside the on-screen frame (object-fit: cover aware).
              const crop = viewfinderCrop(el.videoWidth, el.videoHeight, el.clientWidth, el.clientHeight);
              const hit = await decoder.decode(el, crop);
              if (cancelled) return;
              if (hit && confirm(hit.code, Date.now())) {
                cancelled = true;
                successFeedback();
                dispatch({ type: "detected", code: hit.code });
                stop();
                onCodeRef.current(hit.code);
                return;
              }
            } catch { /* a bad frame is not fatal */ }
          }
          timer = window.setTimeout(tick, FRAME_GAP_MS);
        };
        void tick();
      } catch (e) {
        if (cancelled) return;
        stop();
        const name = (e as { name?: unknown } | null)?.name;
        dispatch({ type: "fail", kind: name === "DecoderLoadError" ? "decoder" : name === "PlayFailed" ? "failed" : classifyCameraError(e) });
      }
    }
    void start();
    return () => { cancelled = true; stop(); };
  }, [attempt]);

  async function toggleTorch() {
    if (state.phase !== "scanning" || !track.current) return;
    const next = !state.torch;
    try {
      await track.current.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      dispatch({ type: "torch", on: next });
    } catch { /* torch refused: leave it off */ }
  }

  const scanning = state.phase === "scanning";
  const error = state.phase === "error" ? state.kind : null;
  return (
    <>
      <div className={`cs-stage${error ? " cs-off" : ""}`}>
        <video ref={video} className="cs-video" playsInline muted aria-label="Hình ảnh từ camera" />
        {!error ? (
          <div className={`cs-frame${scanning ? " cs-live" : ""}`} aria-hidden="true">
            <i className="tl" /><i className="tr" /><i className="bl" /><i className="br" />
            {scanning ? <b className="cs-line" /> : null}
          </div>
        ) : null}
        {state.phase === "starting" ? <p className="cs-hint" aria-hidden="true">Đang mở camera…</p> : null}
        {error ? (
          <div className="cs-error" role="alert">
            <Icon name="triangle-alert" size={22} />
            <p>{SCAN_ERROR_MESSAGES[error]}</p>
          </div>
        ) : null}
      </div>
      <p className="cs-sub" role="status">{scanning ? "Đưa mã EAN-13 hoặc Code128 vào giữa khung." : error ? "" : "Đang mở camera…"}</p>
      <div className="cs-actions">
        {scanning && state.torchAvailable ? (
          <button type="button" className="secondary cs-torch" aria-pressed={state.torch} onClick={toggleTorch}><Icon name="zap" size={16} />Đèn flash</button>
        ) : null}
        {error && error !== "insecure" && error !== "unsupported" ? (
          <button type="button" className="secondary" onClick={() => { dispatch({ type: "open" }); setAttempt((n) => n + 1); window.requestAnimationFrame(() => closeBtn.current?.focus()); }}>Thử lại</button>
        ) : null}
        <button ref={closeBtn} type="button" className="secondary" onClick={onClose}>{error ? "Nhập tay" : "Đóng"}</button>
      </div>
    </>
  );
}

/** Icon button + modal. `onCode` gets one validated code, after the camera has been released. */
export function CameraScanButton({ onCode, disabled, className = "" }: { onCode: (code: string) => void; disabled?: boolean; className?: string }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const handle = useCallback((code: string) => { setOpen(false); onCode(code); }, [onCode]);
  return (
    <>
      <button type="button" className={`icon-btn cs-open ${className}`} disabled={disabled} aria-label="Quét bằng camera" title="Quét bằng camera" onClick={() => setOpen(true)}>
        <Icon name="scan-barcode" size={18} />
      </button>
      <AdminModal open={open} title="Quét bằng camera" size="sm" onClose={close}>
        {open ? <CameraView onCode={handle} onClose={close} /> : null}
      </AdminModal>
    </>
  );
}
