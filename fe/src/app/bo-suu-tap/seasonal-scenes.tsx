"use client";

import "./seasonal-scenes.css";
import { useRef, type CSSProperties, type ReactNode } from "react";
import type { SeasonKey } from "./season";
import { garlandBulbs, garlandWirePath, GARLAND_WIDTH, sceneForSeason, type SceneKey } from "./season-scene";
import { useSceneInView } from "./use-scene-in-view";
import { WinterSleigh } from "./seasonal-ambient";

/*
 * Per-season "background characters", drawn in the same thin-line style as the Thu Đông
 * sleigh. Every moving part is an HTML wrapper around a static SVG so motion stays on
 * transform/opacity (compositor-only). Resting styles are a complete static illustration:
 * reduced motion, html[data-motion="off"] and no-JS all show that pose.
 */

type Vars = CSSProperties & Record<`--${string}`, string | number>;

function Scene({ scene, children }: { scene: SceneKey; children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  useSceneInView(ref);
  return (
    <span ref={ref} className="colAmbient colScene" data-scene={scene} aria-hidden="true">
      {children}
    </span>
  );
}

/* ---------- Xuân Hè: sun, sea and gulls ---------- */
const RAY_ANGLES = Array.from({ length: 16 }, (_, i) => i * 22.5);

function wavePath(period: number, amp: number, y: number, width: number) {
  let d = `M0 ${y} Q${period / 4} ${y - amp} ${period / 2} ${y}`;
  for (let x = period; x <= width; x += period / 2) d += ` T${x} ${y}`;
  return d;
}

const WAVE_W = 2400;
const WAVE_A = wavePath(120, 9, 16, WAVE_W);
const WAVE_B = wavePath(160, 6, 34, WAVE_W);

function SunSeaScene() {
  return (
    <Scene scene="sun-sea">
      <span className="colSun">
        <span className="colSunRays">
          <svg viewBox="0 0 200 200" focusable="false">
            <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              {RAY_ANGLES.map((a, i) => (
                <path key={a} transform={`rotate(${a} 100 100)`} d={i % 2 ? "M100 38V48" : "M100 26V46"} />
              ))}
            </g>
          </svg>
        </span>
        <svg className="colSunDisc" viewBox="0 0 200 200" focusable="false">
          <circle cx="100" cy="100" r="40" className="colSunFill" />
          <circle cx="100" cy="100" r="40" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="M76 88c4-10 12-16 22-18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </span>

      <span className="colGullFlight">
        <svg viewBox="0 0 132 52" focusable="false" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 22c6-8 12-9 17-2 5-8 12-8 18 0" />
          <path d="M58 10c4-5 8-6 11-1 3-5 8-5 12 0" />
          <path d="M92 38c5-6 10-7 14-1 4-6 9-6 14 0" />
        </svg>
      </span>

      <span className="colWaves">
        <span className="colWave colWaveA">
          <svg viewBox={`0 0 ${WAVE_W} 48`} width={WAVE_W} height="48" focusable="false" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
            <path d={WAVE_A} />
          </svg>
        </span>
        <span className="colWave colWaveB">
          <svg viewBox={`0 0 ${WAVE_W} 48`} width={WAVE_W} height="48" focusable="false">
            <path d={`${WAVE_B} V48 H0 Z`} className="colSeaFill" />
            <path d={WAVE_B} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
        </span>
      </span>
    </Scene>
  );
}

/* ---------- Tết: mai branch, lanterns, lì xì ---------- */
function MaiFlower({ x, y, r, turn }: { x: number; y: number; r: number; turn: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${turn}) scale(${r})`}>
      <g className="colMaiPetals">
        {[0, 72, 144, 216, 288].map((a) => (
          <path key={a} transform={`rotate(${a})`} d="M0-1.5C-4.5-3-5-9 0-11 5-9 4.5-3 0-1.5Z" />
        ))}
      </g>
      <circle r="2.2" className="colMaiHeart" />
    </g>
  );
}

const MAI_FLOWERS = [
  { x: 70, y: 40, r: 1.15, turn: 8 },
  { x: 128, y: 58, r: 1, turn: -14 },
  { x: 182, y: 96, r: 1.2, turn: 20 },
  { x: 40, y: 78, r: 0.85, turn: 30 },
  { x: 226, y: 112, r: 0.8, turn: -6 },
  { x: 154, y: 34, r: 0.7, turn: 12 },
];

const MAI_FALL = [
  { left: "13%", top: "16%", dur: "15s", delay: "-2s", dx: "46px", dy: "250px", spin: "220deg" },
  { left: "21%", top: "22%", dur: "18s", delay: "-9s", dx: "-30px", dy: "290px", spin: "-180deg" },
  { left: "7%", top: "26%", dur: "16.5s", delay: "-13s", dx: "62px", dy: "230px", spin: "260deg" },
  { left: "27%", top: "12%", dur: "19s", delay: "-5.5s", dx: "24px", dy: "320px", spin: "-240deg" },
];

function Lantern({ cord }: { cord: number }) {
  const top = cord;
  return (
    <svg viewBox={`0 0 44 ${top + 78}`} focusable="false" style={{ aspectRatio: `44 / ${top + 78}` }}>
      <path d={`M22 0V${top}`} fill="none" stroke="currentColor" strokeWidth="1.2" />
      <rect x="14" y={top} width="16" height="6" rx="1.5" className="colLanternCap" />
      <path d={`M22 ${top + 6}C2 ${top + 8} 2 ${top + 52} 22 ${top + 54}C42 ${top + 52} 42 ${top + 8} 22 ${top + 6}Z`} className="colLanternBody" />
      <path
        d={`M22 ${top + 6}C12 ${top + 10} 12 ${top + 50} 22 ${top + 54}C32 ${top + 50} 32 ${top + 10} 22 ${top + 6}Z M5 ${top + 30}H39`}
        fill="none" stroke="currentColor" strokeWidth="1.1" className="colLanternRib"
      />
      <rect x="14" y={top + 53} width="16" height="6" rx="1.5" className="colLanternCap" />
      <path d={`M22 ${top + 59}V${top + 64} M18 ${top + 64}l-1 13 M22 ${top + 64}v14 M26 ${top + 64}l1 13`} fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" className="colLanternTassel" />
    </svg>
  );
}

function MaiLanternScene() {
  return (
    <Scene scene="mai-lantern">
      <span className="colMaiBranch">
        <svg viewBox="0 0 260 150" focusable="false">
          <path
            className="colMaiWood"
            d="M-6 6C40 16 86 30 124 54c34 22 66 46 104 62 M60 22c4 18 2 34-8 50 M124 54c10-12 16-24 18-38 M182 86c2 14-2 24-10 34"
            fill="none" strokeLinecap="round" strokeLinejoin="round"
          />
          {MAI_FLOWERS.map((f) => <MaiFlower key={`${f.x}-${f.y}`} {...f} />)}
          <g className="colMaiBuds">
            <circle cx="98" cy="38" r="2.6" />
            <circle cx="206" cy="94" r="2.4" />
            <circle cx="50" cy="56" r="2.2" />
            <circle cx="142" cy="16" r="2" />
          </g>
        </svg>
      </span>

      {MAI_FALL.map((p, i) => (
        <span
          key={i}
          className="colMaiFall"
          style={{ left: p.left, top: p.top, "--fall-dur": p.dur, "--fall-delay": p.delay, "--fall-x": p.dx, "--fall-y": p.dy, "--fall-spin": p.spin } as Vars}
        >
          <svg viewBox="-12 -12 24 24" focusable="false">
            <path className="colMaiPetalFall" d="M0 10C-7 6-8-4 0-10 8-4 7 6 0 10Z" />
          </svg>
        </span>
      ))}

      <span className="colLantern colLanternA"><Lantern cord={34} /></span>
      <span className="colLantern colLanternB"><Lantern cord={12} /></span>

      <span className="colLixi">
        <svg viewBox="0 0 34 46" focusable="false">
          <rect x="2" y="2" width="30" height="42" rx="3" className="colLixiBody" />
          <path d="M2 10 17 21 32 10" fill="none" className="colLixiLine" />
          <circle cx="17" cy="30" r="5.5" fill="none" className="colLixiLine" />
          <path d="M17 26.5v7 M13.5 30h7" className="colLixiLine" />
        </svg>
      </span>
    </Scene>
  );
}

/* ---------- Lễ hội: string lights and a gift box ---------- */
const BULBS = garlandBulbs();
const WIRE = garlandWirePath();

function GarlandGiftScene() {
  return (
    <Scene scene="garland-gift">
      <span className="colGarland" style={{ width: GARLAND_WIDTH }}>
        <svg viewBox={`0 0 ${GARLAND_WIDTH} 72`} width={GARLAND_WIDTH} height="72" focusable="false">
          <path d={WIRE} fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
        </svg>
        {BULBS.map((b, i) => (
          <span
            key={i}
            className="colBulb"
            data-tone={b.tone}
            style={{ left: b.x, top: b.y, "--bulb-angle": `${b.angle}deg`, "--bulb-delay": `${b.delay.toFixed(2)}s`, "--bulb-dur": `${3.4 + (i % 5) * 0.55}s` } as Vars}
          >
            <span className="colBulbGlow" />
            <svg viewBox="0 0 14 24" focusable="false">
              <rect x="4" y="0" width="6" height="5" rx="1" className="colBulbCap" />
              <path d="M7 5C2 8 1 15 4 19c1.5 2 4.5 2 6 0 3-4 2-11-3-14Z" className="colBulbGlass" />
            </svg>
          </span>
        ))}
      </span>

      <span className="colGift">
        <svg viewBox="0 0 96 96" focusable="false" className="colGiftBox">
          <rect x="16" y="44" width="64" height="48" rx="3" className="colGiftBody" />
          <rect x="11" y="32" width="74" height="14" rx="3" className="colGiftLid" />
          <path d="M48 32V92 M16 66H80" fill="none" className="colGiftRibbon" />
        </svg>
        <span className="colBowPart colBowTails">
          <svg viewBox="0 0 96 96" focusable="false">
            <path d="M47 31C42 38 37 42 31 44 M49 31c5 7 10 11 16 13" fill="none" className="colGiftRibbon" />
          </svg>
        </span>
        <span className="colBowPart colBowL">
          <svg viewBox="0 0 96 96" focusable="false">
            <path d="M47 30C38 30 26 26 26 18c0-7 10-7 15 0 3 4 5 8 6 12Z" className="colBowLoop" />
          </svg>
        </span>
        <span className="colBowPart colBowR">
          <svg viewBox="0 0 96 96" focusable="false">
            <path d="M49 30c9 0 21-4 21-12 0-7-10-7-15 0-3 4-5 8-6 12Z" className="colBowLoop" />
          </svg>
        </span>
        <svg viewBox="0 0 96 96" focusable="false" className="colBowKnot">
          <rect x="44" y="26" width="8" height="8" rx="2.5" className="colBowLoop" />
        </svg>
      </span>
    </Scene>
  );
}

/** The illustrated character for a season; Thu Đông keeps its sleigh. */
export function SeasonScene({ season }: { season: SeasonKey }) {
  switch (sceneForSeason(season)) {
    case "sleigh":
      return <WinterSleigh />;
    case "sun-sea":
      return <SunSeaScene />;
    case "mai-lantern":
      return <MaiLanternScene />;
    case "garland-gift":
      return <GarlandGiftScene />;
    default:
      return null;
  }
}
