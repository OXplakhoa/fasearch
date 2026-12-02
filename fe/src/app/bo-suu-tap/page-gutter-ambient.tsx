import type { SeasonKey } from "./season";
import { SeasonalAmbient } from "./seasonal-ambient";

export function PageGutterAmbient({ season }: { season: SeasonKey | "default" }) {
  return (
    <div className="colPageBg" data-season={season} aria-hidden="true">
      {["colGutterLeft", "colGutterRight"].map((side) => (
        <div key={side} className={`colGutterLane ${side}`}>
          <span className="colGutterGlow colGutterGlowA" />
          <span className="colGutterGlow colGutterGlowB" />
          {season !== "default" ? <SeasonalAmbient season={season} variant="gutter" /> : null}
        </div>
      ))}
    </div>
  );
}
