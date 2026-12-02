import { useRef, type CSSProperties } from "react";
import type { SeasonKey } from "./season";
import { particleLimit } from "./season-scene";
import { useSceneInView } from "./use-scene-in-view";

type Motif = "crystal" | "frost" | "oak" | "leaf" | "petal" | "blossom" | "mai" | "star";

const motifsBySeason: Record<SeasonKey, readonly Motif[]> = {
  "autumn-winter": ["crystal", "oak", "frost", "crystal", "oak", "frost"],
  "spring-summer": ["petal", "leaf", "petal", "leaf", "leaf", "petal"],
  "lunar-new-year": ["mai", "blossom", "mai", "mai", "blossom", "mai"],
  holiday: ["crystal", "star", "frost", "star", "crystal", "star"],
};

const arms = [0, 60, 120, 180, 240, 300];

function SeasonalMotif({ motif }: { motif: Motif }) {
  return (
    <svg viewBox="0 0 40 40" focusable="false" data-motif={motif}>
      {(motif === "crystal" || motif === "frost") && (
        <g transform="translate(20 20)" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round">
          {arms.map((angle) => (
            <path
              key={angle}
              transform={`rotate(${angle})`}
              d={motif === "crystal"
                ? "M0 0V-17 M-6-10l6 5 6-5 M-4-15l4 4 4-4"
                : "M0 0V-16 M-4-12l4 4 4-4 M-2-5h4"}
            />
          ))}
        </g>
      )}
      {motif === "oak" && (
        <>
          <path className="colMotifOak" d="M19 33c-6 0-8-4-5-7-6 0-8-6-3-8-3-5 1-9 5-6-1-6 3-9 7-5 4 3 3 7 2 9 5-3 8 0 7 4-1 3-4 4-6 4 2 4-1 9-7 9Z" />
          <path className="colMotifVein" d="M17 37c3-7 5-16 5-26 M20 28l-5-5m6 2 6-5m-5-1-5-4" />
        </>
      )}
      {motif === "leaf" && (
        <>
          <path className="colMotifLeaf" d="M6 32C4 17 14 9 34 7c-4 4-3 13-9 19-5 5-12 7-19 6Z" />
          <path className="colMotifVein" d="M4 35c7-10 14-15 24-22m-15 12 1-7m3 4 8-1" />
        </>
      )}
      {motif === "petal" && (
        <>
          <path className="colMotifPetal" d="M9 34C4 22 10 8 19 7c4-1 7 2 7 6 5-1 9 3 7 7-3 8-13 10-24 14Z" />
          <path className="colMotifFold" d="M9 34c6-3 9-11 17-21 5-1 9 3 7 7-3 8-13 10-24 14Z" />
          <path className="colMotifVein" d="M10 32c3-8 5-12 10-17" />
        </>
      )}
      {motif === "blossom" && (
        <>
          <g className="colMotifBlossom" transform="translate(20 20)">
            {[0, 72, 144, 216, 288].map((angle) => (
              <path key={angle} transform={`rotate(${angle})`} d="M0 2C-7-1-10-11-5-14c2-2 4-1 5 1 2-2 4-3 6-1C10-11 7-2 0 2Z" />
            ))}
          </g>
          <path className="colMotifStamens" d="M20 15v10m-5-7 10 4m-9 2 8-8" />
        </>
      )}
      {motif === "mai" && (
        <>
          <path className="colMotifMai" d="M20 33C11 28 9 16 20 7c11 9 9 21 0 26Z" />
          <path className="colMotifVein" d="M20 31c-1-7-1-14 0-21" />
        </>
      )}
      {motif === "star" && (
        <path
          d="M20 4c1 11 5 15 16 16-11 1-15 5-16 16-1-11-5-15-16-16 11-1 15-5 16-16Z M20 13v14m-7-7h14"
          fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

const heroPositions = [
  { x: 8, y: 17, size: 24, angle: -12 },
  { x: 85, y: 15, size: 29, angle: 31 },
  { x: 66, y: 41, size: 17, angle: 15 },
  { x: 19, y: 84, size: 27, angle: 18 },
  { x: 86, y: 91, size: 18, angle: -33 },
  { x: 38, y: 9, size: 15, angle: -27 },
  { x: 48, y: 68, size: 34, angle: -16 },
  { x: 63, y: 85, size: 14, angle: 50 },
  { x: 92, y: 36, size: 22, angle: 10 },
];

const gutterPositions = [
  { x: 24, y: 17, size: 26, angle: 16 },
  { x: 60, y: 34, size: 18, angle: -21 },
  { x: 37, y: 63, size: 23, angle: 36 },
  { x: 15, y: 86, size: 16, angle: -12 },
];

type ParticleStyle = CSSProperties & {
  "--col-angle": string;
  "--col-index": number;
};

export function SeasonalAmbient({
  season,
  variant = "hero",
  active = true,
  className,
}: {
  season: SeasonKey;
  variant?: "hero" | "card" | "gutter";
  active?: boolean;
  className?: string;
}) {
  if (!active) return null;
  const motifs = motifsBySeason[season];
  const all = variant === "gutter" ? gutterPositions : heroPositions;
  const positions = variant === "gutter" ? all : all.slice(0, particleLimit(season, all.length));

  return (
    <span className={className ? `colAmbient ${className}` : "colAmbient"} data-variant={variant} data-season={season} aria-hidden="true">
      {positions.map(({ x, y, size, angle }, index) => {
        const style: ParticleStyle = {
          left: `${x}%`,
          top: `${y}%`,
          width: size,
          height: size,
          "--col-angle": `${angle}deg`,
          "--col-index": index,
        };
        return (
          <span className="colParticle" key={index} style={style}>
            <SeasonalMotif motif={motifs[index % motifs.length]} />
          </span>
        );
      })}
    </span>
  );
}

function Reindeer({ leading }: { leading: boolean }) {
  return (
    <>
      <path d="M8 35 3 29c5 0 8 2 11 4 7-5 19-4 27-2l5-8c2-4 5-5 9-4l7 4 5 1c-1 4-4 6-8 5l-5-1c-2 8-7 14-14 16-7 3-14-1-20-2-5 0-10-2-12-7Z" />
      <path d="M50 22c-6 0-8-3-10-7 5 0 9 2 12 5Z" />
      <path
        d="M53 20c-1-5-5-10-11-13 M48 11c-4 1-8-1-10-4 M46 9l-1-6 M56 20c1-5 0-10-2-14 M56 14c4-2 6-5 6-8"
        fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"
      />
      <path d={leading
        ? "M13 38 8 45 1 47l1 3 9-2 10-8Zm9 3-2 8-10 8 2 2 12-7 4-10Zm19-1 9 4 9-7 3 1-10 10-13-4Zm5-4 11 1 9-7 2 2-9 9-13-1Z"
        : "M14 37 8 44 1 43v3l9 2 12-8Zm7 4-4 9-9 5 1 3 12-5 6-11Zm20-2 9 7 7-4 2 2-10 6-11-7Zm5-3 8 4 9-4 2 2-11 7-11-4Z"}
      />
    </>
  );
}

export function WinterSleigh() {
  const sky = useRef<HTMLSpanElement>(null);
  useSceneInView(sky);

  return (
    <span ref={sky} className="colAmbient colSleighSky" aria-hidden="true">
      <span className="colSleighFlight">
        <svg viewBox="0 0 282 66" fill="currentColor" focusable="false">
          <path d="M8 32c.4 3 1.1 3.6 4 4-2.9.4-3.6 1-4 4-.4-3-1.1-3.6-4-4 2.9-.4 3.6-1 4-4Zm16 12c.5 2.1 1 2.6 3 3-2 .4-2.5.9-3 3-.5-2.1-1-2.6-3-3 2-.4 2.5-.9 3-3Z" />
          <path d="M34 33c4 1 9 5 13 5h40c8 0 11-3 14-8 2-4 5-5 8-3 2 1 3 4 1 6-2 1-3 0-4-1-1 8-8 17-20 19H51c-7 0-13-5-17-18Z" />
          <path d="M42 39c-4-3-5-8-3-12 3-6 14-9 20-4 3 2 5 7 5 13l-2 4Zm19 2c0-8 3-15 8-17-2-2-2-6 0-8 3-3 7-2 9 1l3 5-3 4-3 1 5 5 10-5 2 3-11 8-9-3 1 6Z" />
          <path d="M66 20c-3-1-7-2-8 0-2-7 6-10 11-9 5 0 8 2 9 5l-10 4Z" />
          <circle cx="58" cy="21" r="2" />
          <path
            d="M32 53c4 5 10 8 18 8h46c10 0 16-5 17-11 M52 49l4 12m32-12-6 12"
            fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"
          />
          <path
            d="M89 28c23 11 43 12 72-1m0 0c23 9 49 8 78-6"
            fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"
          />
          <g transform="translate(121 3)"><Reindeer leading={false} /></g>
          <g transform="translate(199 -3)"><Reindeer leading /></g>
        </svg>
      </span>
    </span>
  );
}
