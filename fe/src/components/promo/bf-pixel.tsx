"use client";

import { memo, useEffect, useRef, type CSSProperties } from "react";
import { VT323 } from "next/font/google";
import { useT } from "@/i18n/provider";

/** Pixel display face for HUD labels and countdown digits; scoped to the campaign surfaces (Vietnamese subset included). */
export const bfPixelFont = VT323({
  subsets: ["latin", "vietnamese"],
  weight: "400",
  display: "swap",
  preload: false,
  variable: "--font-bf-pixel",
  fallback: ["ui-monospace", "Menlo", "Consolas", "monospace"],
});

/* 6x7 bitmap glyphs, one string per row ("1" = filled cell). */
const GLYPHS: Record<string, string[]> = {
  B: ["11111.", "11..11", "11..11", "11111.", "11..11", "11..11", "11111."],
  L: ["11....", "11....", "11....", "11....", "11....", "11....", "111111"],
  A: [".1111.", "11..11", "11..11", "111111", "11..11", "11..11", "11..11"],
  C: [".11111", "11....", "11....", "11....", "11....", "11....", ".11111"],
  K: ["11..11", "11.11.", "1111..", "111...", "1111..", "11.11.", "11..11"],
  F: ["111111", "11....", "11....", "11111.", "11....", "11....", "11...."],
  R: ["11111.", "11..11", "11..11", "11111.", "11.11.", "11..11", "11..11"],
  I: ["111111", "..11..", "..11..", "..11..", "..11..", "..11..", "111111"],
  D: ["11111.", "11..11", "11..11", "11..11", "11..11", "11..11", "11111."],
  Y: ["11..11", "11..11", ".1111.", "..11..", "..11..", "..11..", "..11.."],
  "0": [".1111.", "11..11", "11..11", "11..11", "11..11", "11..11", ".1111."],
  "5": ["111111", "11....", "11111.", "....11", "....11", "11..11", ".1111."],
  "%": ["11...1", "11..11", "...11.", "..11..", ".11...", "11..11", "1...11"],
  "-": ["....", "....", "....", "1111", "....", "....", "...."],
};
const ROWS = 7;

type Rect = [x: number, y: number, w: number];

function glyphRuns(text: string, ox: number, oy: number, skew: number, gap = 1): { runs: Rect[]; width: number } {
  const runs: Rect[] = [];
  let x = ox;
  for (const ch of text) {
    const glyph = GLYPHS[ch];
    if (!glyph) continue;
    for (let r = 0; r < ROWS; r += 1) {
      const lean = Math.round((ROWS - 1 - r) * skew);
      const row = glyph[r];
      let c = 0;
      while (c < row.length) {
        if (row[c] !== "1") { c += 1; continue; }
        let end = c;
        while (end < row.length && row[end] === "1") end += 1;
        runs.push([x + c + lean, oy + r, end - c]);
        c = end;
      }
    }
    x += glyph[0].length + gap;
  }
  return { runs, width: x - ox - gap };
}

const toPath = (runs: Rect[], dx = 0, dy = 0) => runs.map(([x, y, w]) => `M${x + dx} ${y + dy}h${w}v1h-${w}z`).join("");

const EXTRUDE = 1;
const GAP = 2;
const SKEW = 0;
const FACE_BLACK = "#ffffff";
const FACE_FRIDAY = "#d6ef72";

/** One letter = its own <g> (extrusion + face) so the title-screen wave can move letters independently. */
function wordLetters(word: string, oy: number): { letters: Array<{ ch: string; d: string; depth: string }>; width: number } {
  const letters: Array<{ ch: string; d: string; depth: string }> = [];
  let x = 0;
  for (const ch of word) {
    const { runs, width } = glyphRuns(ch, x, oy, SKEW, GAP);
    letters.push({ ch, d: toPath(runs), depth: toPath(runs, EXTRUDE, EXTRUDE) });
    x += width + GAP;
  }
  return { letters, width: x - GAP };
}
const BLACK_WORD = wordLetters("BLACK", 0);
const FRIDAY_WORD = wordLetters("FRIDAY", 9);
export const WORDMARK_W = Math.max(BLACK_WORD.width, FRIDAY_WORD.width) + EXTRUDE;
export const WORDMARK_H = 9 + ROWS + EXTRUDE;
export const BLACK_W = BLACK_WORD.width;

function Extruded({ word, face, depth, className, from }: { word: typeof BLACK_WORD; face: string; depth: string; className: string; from: number }) {
  return (
    <g className={className}>
      {word.letters.map((letter, i) => (
        <g key={i} className="bfLt" style={{ "--i": from + i } as CSSProperties}>
          <path d={letter.depth} fill={depth} />
          <path d={letter.d} fill={face} />
        </g>
      ))}
    </g>
  );
}

/** "BLACK / FRIDAY" lockup built on a pixel grid: bitmap letters with a stepped 3D extrusion. One grid cell = --bfpx. */
export const PixelWordmark = memo(function PixelWordmark({ className = "" }: { className?: string }) {
  const t = useT();
  return (
    <svg
      className={`bfWordmark ${className}`}
      viewBox={`0 0 ${WORDMARK_W} ${WORDMARK_H}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label={t.lang === "ja" ? "ブラックフライデー" : "Black Friday"}
      focusable="false"
    >
      <Extruded word={BLACK_WORD} face={FACE_BLACK} depth="#4a4a4a" className="bfWmBlack" from={0} />
      <Extruded word={FRIDAY_WORD} face={FACE_FRIDAY} depth="#3b4a0f" className="bfWmFriday" from={BLACK_WORD.letters.length} />
    </svg>
  );
});

/**
 * Pauses every ambient animation inside the nearest .bfNight while it is off-screen or the tab is hidden
 * (sets data-bf-live="on|off"; CSS pauses animation-play-state). Renders nothing visible.
 */
export function BfLiveGuard() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const host = ref.current?.closest<HTMLElement>(".bfNight");
    if (!host) return;
    let inView = true;
    const apply = () => { host.dataset.bfLive = inView && !document.hidden ? "on" : "off"; };
    const io = typeof IntersectionObserver === "function"
      ? new IntersectionObserver((entries) => { inView = entries[entries.length - 1].isIntersecting; apply(); })
      : null;
    io?.observe(host);
    document.addEventListener("visibilitychange", apply);
    apply();
    return () => { io?.disconnect(); document.removeEventListener("visibilitychange", apply); delete host.dataset.bfLive; };
  }, []);
  return <span ref={ref} hidden />;
}

/** Twinkling 1-cell stars along the top edge of the sky, clear of copy and products. */
const STARS: Array<[left: number, top: number, delay: number]> = [
  [12, 10, 0.2], [24, 22, 1.4], [37, 8, 0.8], [46, 20, 2.1], [58, 9, 1.1], [71, 21, 0.4], [83, 10, 1.8], [93, 24, 0.9],
];
export const PixelStars = memo(function PixelStars({ className = "" }: { className?: string }) {
  return (
    <span className={`bfStars ${className}`} aria-hidden="true">
      {STARS.map(([left, top, delay], i) => (
        <i key={i} style={{ left: `${left}%`, top, "--sd": `${delay}s` } as CSSProperties} />
      ))}
    </span>
  );
});

const COIN = [".111.", "11.11", "11.11", "11.11", ".111."];
/** Arcade coin that pops out of the "-50%" bubble now and then. */
export const PixelCoin = memo(function PixelCoin() {
  return (
    <svg className="bfCoin" viewBox="0 0 5 5" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
      <path d={rowsToPath(COIN)} fill="#d6ef72" />
    </svg>
  );
});

const BUBBLE_PAD = 3;
/** Pixel speech bubble holding a bitmap "−50%" style label. */
export const PixelBubble = memo(function PixelBubble({ text, className = "" }: { text: string; className?: string }) {
  const { runs, width } = glyphRuns(text, BUBBLE_PAD, BUBBLE_PAD, 0);
  const w = width + BUBBLE_PAD * 2 + 1;
  const h = ROWS + BUBBLE_PAD * 2;
  const body = `M2 0H${w - 2}V1H${w}V${h - 1}H${w - 2}V${h}H2V${h - 1}H0V1H2Z`;
  const tail = `M4 ${h}h4v1h-3v1h-2v1h-1z`;
  return (
    <>
      <PixelCoin />
      <svg className={`bfBubble ${className}`} style={{ "--cells": w } as CSSProperties} viewBox={`0 0 ${w} ${h + 3}`} shapeRendering="crispEdges" aria-hidden="true" focusable="false">
        <path d={body} fill="#d6ef72" />
        <path d={tail} fill="#d6ef72" />
        <path d={toPath(runs)} fill="#0b0c08" />
      </svg>
    </>
  );
});

const SPRITE_A = ["..111..", "..111..", ".11111.", "1.111.1", "..111..", "..1.1..", ".1...1.", ".1...1.", "11...11"];
const SPRITE_B = ["..111..", "..111..", ".11111.", "1.111.1", "..111..", "...1...", "...1...", "..1.1..", "..1.1.."];
function spriteRuns(rows: string[]): Rect[] {
  const out: Rect[] = [];
  rows.forEach((row, y) => {
    let c = 0;
    while (c < row.length) {
      if (row[c] !== "1") { c += 1; continue; }
      let e = c;
      while (e < row.length && row[e] === "1") e += 1;
      out.push([c, y, e - c]);
      c = e;
    }
  });
  return out;
}

/** Tiny runner sprite, two frames swapped with steps() in CSS. */
export function PixelRunner({ className = "" }: { className?: string }) {
  return (
    <svg className={`bfRunner ${className}`} viewBox="0 0 7 9" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
      <path className="bfRunA" d={toPath(spriteRuns(SPRITE_A))} fill="#d6ef72" />
      <path className="bfRunB" d={toPath(spriteRuns(SPRITE_B))} fill="#d6ef72" />
    </svg>
  );
}

const MOON = ["...1111.", "..111...", ".111....", ".111....", ".111....", "..111...", "...1111.", "......11"];
const CLOUD = [".....1111.......", "...1111111.11...", "..111111111111..", "1111111111111111"];
function rowsToPath(rows: string[]) {
  return toPath(spriteRuns(rows));
}

/**
 * Night skyline for the hero: city silhouette, moon, clouds and a pixel ground line. 124 x 24 cells; the sprite runs on
 * the ground in CSS. Purely decorative.
 */
const SKYLINE: Array<[x: number, w: number, h: number]> = [
  [0, 6, 9], [7, 5, 14], [13, 7, 11], [21, 4, 17], [26, 8, 8], [36, 5, 12], [42, 6, 15], [49, 7, 9],
];
function skylinePaths() {
  const base = 22;
  let body = "";
  let lit = "";
  let dim = "";
  SKYLINE.forEach(([x, w, h], bi) => {
    body += `M${x} ${base - h}h${w}v${h}h-${w}z`;
    for (let wy = base - h + 2; wy < base - 1; wy += 3) {
      for (let wx = x + 1; wx < x + w - 1; wx += 2) {
        const on = (wx * 7 + wy * 3 + bi) % 5 === 0;
        const cell = `M${wx} ${wy}h1v1h-1z`;
        if (on) lit += cell;
        else dim += cell;
      }
    }
  });
  return { body, lit, dim };
}
const SKY = skylinePaths();

function groundPath() {
  // 1-cell ground line with 1-cell grass/hill bumps on a deterministic pattern.
  let d = "M0 22h124v1H0z";
  for (let x = 0; x < 124; x += 1) {
    const n = (x * 13 + 5) % 17;
    if (n < 3) d += `M${x} 21h1v1h-1z`;
    if (x % 31 === 7) d += `M${x} 20h3v2h-3z`;
  }
  return d;
}
const GROUND = groundPath();

export function PixelScene({ className = "" }: { className?: string }) {
  return (
    <svg className={`bfScene ${className}`} viewBox="0 0 124 24" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
      <path d={SKY.body} fill="#16170f" />
      <path d={SKY.dim} fill="#2b2d1f" />
      <path d={SKY.lit} fill="#d6ef72" opacity="0.85" />
      <path d={GROUND} fill="#d6ef72" />
      <path d="M0 23h124v1H0z" fill="#56700c" />
    </svg>
  );
}

export function PixelMoon({ className = "" }: { className?: string }) {
  return (
    <svg className={`bfMoon ${className}`} viewBox="0 0 8 8" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
      <path d={rowsToPath(MOON)} fill="#d6ef72" />
    </svg>
  );
}

export function PixelCloud({ className = "" }: { className?: string }) {
  return (
    <svg className={`bfCloud ${className}`} viewBox="0 0 16 4" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
      <path d={rowsToPath(CLOUD)} fill="#ffffff" />
    </svg>
  );
}

const SPARK = ["..1..", "..1..", "11111", "..1..", "..1.."];
export function PixelSpark({ className = "" }: { className?: string }) {
  return (
    <svg className={`bfSpark ${className}`} viewBox="0 0 5 5" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
      <path d={rowsToPath(SPARK)} fill="currentColor" />
    </svg>
  );
}

/** Segmented "LOADING" bar: filled segments follow the share of the campaign already elapsed. */
export function PixelProgress({ value, segments = 20 }: { value: number; segments?: number }) {
  const on = Math.round(Math.min(1, Math.max(0, value)) * segments);
  return (
    <span className="bfProgress" aria-hidden="true">
      {Array.from({ length: segments }, (_, i) => <i key={i} className={i < on ? "is-on" : undefined} />)}
    </span>
  );
}
