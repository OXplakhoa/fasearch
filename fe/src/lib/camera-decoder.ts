"use client";

// Barcode decoding for the camera modal. Native BarcodeDetector when the browser has it for
// EAN-13 + Code128; otherwise @zxing/library, imported only when a scan starts.

import { normalizeScan, pickCenteredHit, type Crop, type NativeHit } from "./camera-scan.ts";

export type Decoded = { code: string; format: string };
export type FrameSource = HTMLVideoElement | HTMLCanvasElement | ImageBitmap | HTMLImageElement;
/** `crop` (video pixels) limits decoding to the on-screen viewfinder; null decodes the whole frame. */
export type Decoder = { kind: "native" | "zxing"; decode: (source: FrameSource, crop?: Crop | null) => Promise<Decoded | null> };

type NativeDetector = { detect: (s: FrameSource) => Promise<NativeHit[]> };
export type NativeCtor = { new (o: { formats: string[] }): NativeDetector; getSupportedFormats?: () => Promise<string[]> };

/** Longest side handed to zxing; the crop is small, so this keeps TRY_HARDER cheap on phones. */
const MAX_SIDE = 800;

function sizeOf(source: FrameSource): [number, number] {
  if (source instanceof HTMLVideoElement) return [source.videoWidth, source.videoHeight];
  if (source instanceof HTMLImageElement) return [source.naturalWidth, source.naturalHeight];
  return [source.width, source.height];
}

/** Native decoder from a BarcodeDetector constructor, or null unless it supports EAN-13 and Code128. Exported for tests. */
export async function nativeDecoderFrom(Ctor: NativeCtor | undefined): Promise<Decoder | null> {
  if (!Ctor || typeof Ctor.getSupportedFormats !== "function") return null;
  try {
    const supported = (await Ctor.getSupportedFormats()) ?? [];
    if (!supported.includes("ean_13") || !supported.includes("code_128")) return null;
    const detector = new Ctor({ formats: ["ean_13", "code_128"] });
    return {
      kind: "native",
      async decode(source, crop) {
        // Boxes are in source pixels: only a code centred inside the viewfinder counts.
        return pickCenteredHit(await detector.detect(source), crop ?? null);
      },
    };
  } catch {
    return null;
  }
}

async function zxingDecoder(): Promise<Decoder> {
  const z = await import("@zxing/library");
  const hints = new Map<unknown, unknown>([
    [z.DecodeHintType.POSSIBLE_FORMATS, [z.BarcodeFormat.EAN_13, z.BarcodeFormat.CODE_128]],
    [z.DecodeHintType.TRY_HARDER, true],
  ]);
  const reader = new z.MultiFormatReader();
  reader.setHints(hints as Map<import("@zxing/library").DecodeHintType, unknown>);
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  return {
    kind: "zxing",
    async decode(source, crop) {
      if (!ctx) return null;
      const [w, h] = sizeOf(source);
      if (!w || !h) return null;
      const { sx, sy, sw, sh } = crop ?? { sx: 0, sy: 0, sw: w, sh: h };
      const scale = Math.min(1, MAX_SIDE / Math.max(sw, sh));
      canvas.width = Math.max(1, Math.round(sw * scale));
      canvas.height = Math.max(1, Math.round(sh * scale));
      ctx.drawImage(source, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
      const bitmap = new z.BinaryBitmap(new z.HybridBinarizer(new z.HTMLCanvasElementLuminanceSource(canvas)));
      try {
        const result = reader.decodeWithState(bitmap);
        const format = result.getBarcodeFormat() === z.BarcodeFormat.EAN_13 ? "ean_13" : "code_128";
        const code = normalizeScan(result.getText(), format);
        return code ? { code, format } : null;
      } catch {
        return null; // NotFoundException on most frames
      }
    },
  };
}

/** `prefer: "zxing"` skips the native API (tests and fallback checks). */
export async function createDecoder(prefer?: "zxing"): Promise<Decoder> {
  if (prefer !== "zxing") {
    const native = await nativeDecoderFrom((globalThis as { BarcodeDetector?: NativeCtor }).BarcodeDetector);
    if (native) return native;
  }
  return zxingDecoder();
}

// Feedback ---------------------------------------------------------------------

export function successFeedback() {
  try { navigator.vibrate?.(60); } catch {}
  try {
    const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine"; osc.frequency.value = 1760;
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.14);
    osc.connect(gain); gain.connect(ctx.destination);
    osc.start(); osc.stop(ctx.currentTime + 0.15);
    osc.onended = () => { void ctx.close(); };
  } catch {}
}
