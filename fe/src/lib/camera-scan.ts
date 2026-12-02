// Camera barcode scanning: pure logic (no DOM) so it is unit-testable.

import { isValidEan13 } from "./barcode.ts";

export type ScanFormat = "EAN13" | "CODE128";

/** Reads a candidate straight from a decoder. Returns null when it is not a code we accept. */
export function normalizeScan(raw: string | null | undefined, format?: string): string | null {
  const text = (raw ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim();
  if (!text) return null;
  const f = (format ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  if (f === "ean13") return isValidEan13(text) ? text : null; // a bad checksum is a misread, keep scanning
  // UPC-A is an EAN-13 with a leading zero; some decoders report it that way.
  if (f === "upca" && /^\d{12}$/.test(text) && isValidEan13(`0${text}`)) return `0${text}`;
  if (f === "code128" || f === "") {
    if (text.length > 64 || !/^[\x20-\x7e]+$/.test(text)) return null;
    return text;
  }
  return null;
}

export type ScanErrorKind = "insecure" | "unsupported" | "denied" | "no-camera" | "busy" | "failed" | "decoder";

export const SCAN_ERROR_MESSAGES: Record<ScanErrorKind, string> = {
  insecure: "Trình duyệt chỉ cho dùng camera trên kết nối HTTPS. Hãy nhập mã bằng tay.",
  unsupported: "Trình duyệt này không hỗ trợ quét bằng camera. Hãy nhập mã bằng tay.",
  denied: "Chưa được cấp quyền dùng camera. Cho phép camera cho trang này trong cài đặt trình duyệt rồi thử lại.",
  "no-camera": "Không tìm thấy camera trên thiết bị này.",
  busy: "Camera đang được ứng dụng khác sử dụng.",
  failed: "Không mở được camera. Thử lại hoặc nhập mã bằng tay.",
  decoder: "Không tải được bộ giải mã. Tải lại trang rồi thử lại, hoặc nhập mã bằng tay.",
};

export function classifyCameraError(error: unknown): ScanErrorKind {
  const name = error instanceof Error || (typeof error === "object" && error && "name" in error) ? String((error as { name?: unknown }).name) : "";
  if (name === "NotAllowedError" || name === "SecurityError" || name === "PermissionDeniedError") return "denied";
  if (name === "NotFoundError" || name === "OverconstrainedError" || name === "DevicesNotFoundError") return "no-camera";
  if (name === "NotReadableError" || name === "AbortError" || name === "TrackStartError") return "busy";
  if (name === "TypeError") return "unsupported";
  return "failed";
}

// State machine --------------------------------------------------------------

export type ScanState =
  | { phase: "idle" }
  | { phase: "starting" }
  | { phase: "scanning"; torch: boolean; torchAvailable: boolean }
  | { phase: "done"; code: string }
  | { phase: "error"; kind: ScanErrorKind };

export type ScanEvent =
  | { type: "open" }
  | { type: "ready"; torchAvailable: boolean }
  | { type: "torch"; on: boolean }
  | { type: "detected"; code: string }
  | { type: "fail"; kind: ScanErrorKind }
  | { type: "close" };

export const IDLE: ScanState = { phase: "idle" };

export function scanReducer(state: ScanState, event: ScanEvent): ScanState {
  switch (event.type) {
    case "open": return { phase: "starting" };
    case "close": return IDLE;
    case "ready": return state.phase === "starting" ? { phase: "scanning", torch: false, torchAvailable: event.torchAvailable } : state;
    case "torch": return state.phase === "scanning" ? { ...state, torch: event.on } : state;
    case "detected": return state.phase === "scanning" ? { phase: "done", code: event.code } : state; // first hit wins
    case "fail": return state.phase === "starting" || state.phase === "scanning" ? { phase: "error", kind: event.kind } : state;
    default: return state;
  }
}

/** Accepts a code only after it has been read `needed` times in a row within `windowMs`. Code128 has no checksum we can recheck here, so one stray frame must not submit. */
export function createConfirmer(needed = 2, windowMs = 1200) {
  let last = ""; let count = 0; let at = 0;
  return (code: string, now: number): boolean => {
    if (code === last && now - at <= windowMs) count += 1; else { last = code; count = 1; }
    at = now;
    return count >= needed;
  };
}

// Viewfinder region -----------------------------------------------------------

/** Insets of the on-screen viewfinder as fractions of the stage (must match .cs-frame in camera-scan.css). */
export const VIEWFINDER = { left: 0.1, right: 0.1, top: 0.26, bottom: 0.26 } as const;

export type Crop = { sx: number; sy: number; sw: number; sh: number };

/**
 * Maps the viewfinder (in stage CSS pixels) to video pixels for a `<video object-fit: cover>`,
 * so only what is inside the frame is decoded. A neighbouring label on a sheet that is visible
 * but outside the frame can then never be read.
 */
export function viewfinderCrop(videoW: number, videoH: number, boxW: number, boxH: number, inset = VIEWFINDER): Crop | null {
  if (!(videoW > 0 && videoH > 0 && boxW > 0 && boxH > 0)) return null;
  const scale = Math.max(boxW / videoW, boxH / videoH);
  const offsetX = (boxW - videoW * scale) / 2;
  const offsetY = (boxH - videoH * scale) / 2;
  const x0 = Math.max(0, (boxW * inset.left - offsetX) / scale);
  const y0 = Math.max(0, (boxH * inset.top - offsetY) / scale);
  const x1 = Math.min(videoW, (boxW * (1 - inset.right) - offsetX) / scale);
  const y1 = Math.min(videoH, (boxH * (1 - inset.bottom) - offsetY) / scale);
  if (x1 - x0 < 1 || y1 - y0 < 1) return null;
  return { sx: Math.round(x0), sy: Math.round(y0), sw: Math.round(x1 - x0), sh: Math.round(y1 - y0) };
}

export type NativeHit = { rawValue: string; format: string; boundingBox?: { x: number; y: number; width: number; height: number } };

/**
 * From all native detections, keep valid codes whose centre lies inside the crop and return the
 * one closest to the crop centre. Without a crop, the first valid code wins.
 */
export function pickCenteredHit(hits: readonly NativeHit[], crop: Crop | null): { code: string; format: string } | null {
  let best: { code: string; format: string; d: number } | null = null;
  for (const hit of hits) {
    const code = normalizeScan(hit.rawValue, hit.format);
    if (!code) continue;
    if (!crop) return { code, format: hit.format };
    const box = hit.boundingBox;
    if (!box) continue;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    if (cx < crop.sx || cx > crop.sx + crop.sw || cy < crop.sy || cy > crop.sy + crop.sh) continue;
    const d = Math.hypot(cx - (crop.sx + crop.sw / 2), cy - (crop.sy + crop.sh / 2));
    if (!best || d < best.d) best = { code, format: hit.format, d };
  }
  return best ? { code: best.code, format: best.format } : null;
}
