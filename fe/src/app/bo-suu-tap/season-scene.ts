import type { SeasonKey } from "./season";

/** One illustrated "background character" per season (see seasonal-scenes.tsx). */
export type SceneKey = "sleigh" | "sun-sea" | "mai-lantern" | "garland-gift";

export const SCENE_BY_SEASON: Readonly<Record<SeasonKey, SceneKey>> = {
  "autumn-winter": "sleigh",
  "spring-summer": "sun-sea",
  "lunar-new-year": "mai-lantern",
  holiday: "garland-gift",
};

export function sceneForSeason(season: string | null | undefined): SceneKey | null {
  if (!season) return null;
  return Object.hasOwn(SCENE_BY_SEASON, season) ? SCENE_BY_SEASON[season as SeasonKey] : null;
}

/**
 * How many drifting particles each season keeps beside its scene. Seasons that gained a
 * character keep fewer particles so the character, not the confetti, carries the mood.
 */
export const PARTICLE_LIMIT: Readonly<Record<SeasonKey, number>> = {
  "autumn-winter": 9,
  "spring-summer": 4,
  "lunar-new-year": 5,
  holiday: 5,
};

export function particleLimit(season: SeasonKey, available: number): number {
  return Math.max(0, Math.min(available, PARTICLE_LIMIT[season]));
}

/** Holiday garland: bulbs along a scalloped wire, laid out in a fixed 1500x64 box. */
export const GARLAND_WIDTH = 1500;
export const GARLAND_SPANS = 5;
export const GARLAND_BULBS_PER_SPAN = 5;
const GARLAND_TOP = 6;
const GARLAND_SAG = 26;

export type GarlandBulb = { x: number; y: number; angle: number; tone: number; delay: number };

/** Each span hangs as a parabola between hooks; bulbs hang along it, tilted with the wire. */
export function garlandWirePath(): string {
  const span = GARLAND_WIDTH / GARLAND_SPANS;
  let d = `M0 ${GARLAND_TOP}`;
  for (let i = 0; i < GARLAND_SPANS; i += 1) {
    const x0 = i * span;
    // quadratic control at 2x sag reaches the sag depth at the midpoint
    d += ` Q${x0 + span / 2} ${GARLAND_TOP + GARLAND_SAG * 2} ${x0 + span} ${GARLAND_TOP}`;
  }
  return d;
}

export function garlandBulbs(): GarlandBulb[] {
  const span = GARLAND_WIDTH / GARLAND_SPANS;
  const bulbs: GarlandBulb[] = [];
  for (let i = 0; i < GARLAND_SPANS; i += 1) {
    for (let j = 0; j < GARLAND_BULBS_PER_SPAN; j += 1) {
      const t = (j + 0.5) / GARLAND_BULBS_PER_SPAN;
      const x = i * span + t * span;
      const y = GARLAND_TOP + GARLAND_SAG * 4 * t * (1 - t);
      const slope = (GARLAND_SAG * 4 * (1 - 2 * t)) / span;
      const n = i * GARLAND_BULBS_PER_SPAN + j;
      bulbs.push({
        x: Math.round(x * 10) / 10,
        y: Math.round(y * 10) / 10,
        angle: Math.round((Math.atan(slope) * 180) / Math.PI),
        tone: n % 4,
        // co-prime offsets so neighbouring bulbs never blink together
        delay: -((n * 1.37) % 4.1),
      });
    }
  }
  return bulbs;
}
