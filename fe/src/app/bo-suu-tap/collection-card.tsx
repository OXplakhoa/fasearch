"use client";

import Image from "next/image";
import Link from "next/link";
import { useState, type CSSProperties } from "react";
import { CatalogPhoto } from "@/components/ui/catalog-photo";
import { useT } from "@/i18n/provider";
import { collectionDescription, collectionName, type Collection } from "@/lib/collections";
import { selectMosaicTiles, type CollectionLook } from "./collection-looks";
import { SeasonalAmbient } from "./seasonal-ambient";
import { SeasonScene } from "./seasonal-scenes";
import { seasonMeta, type SeasonKey } from "./season";
import "./collection-card.css";

const INDEX_STAGGER_MS = [0, 55, 100, 135] as const;

function SafeTileImage({ src, sizes }: { src: string; sizes: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <CatalogPhoto src={src} alt="" sizes={sizes} onError={() => setFailed(true)} />
  );
}

function SafeLookTileImage({ look, sizes }: { look: CollectionLook; sizes: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <Image
      className="colLookImg"
      src={look.src}
      alt=""
      fill
      sizes={sizes}
      quality={85}
      style={
        {
          "--look-pos": look.cardObjectPosition,
          "--look-pos-m": look.cardObjectPositionMobile,
        } as CSSProperties
      }
      onError={() => setFailed(true)}
    />
  );
}

function Mosaic({ c }: { c: Collection }) {
  const { look, heroFallback, smallTiles } = selectMosaicTiles(c.slug, c.heroImageUrl, c.previewImages);
  return (
    <div className="colMosaic" aria-hidden="true">
      <span className="colTile colTileHero" data-look={look ? "true" : undefined}>
        {look ? (
          <SafeLookTileImage look={look} sizes="(max-width: 760px) 58vw, (max-width: 1480px) 28vw, 390px" />
        ) : heroFallback ? (
          <SafeTileImage src={heroFallback} sizes="(max-width: 760px) 55vw, 326px" />
        ) : null}
      </span>
      {[0, 1].map((slot) => {
        const u = smallTiles[slot];
        const scale = look ? (look.tileCutoutScales?.[slot] ?? look.cutoutScale) : undefined;
        return (
          <span
            className="colTile colTileSub"
            key={u ?? `empty-${slot}`}
            style={scale !== undefined ? ({ "--col-cutout-scale": scale } as CSSProperties) : undefined}
          >
            {u ? <SafeTileImage src={u} sizes="(max-width: 760px) 40vw, 230px" /> : null}
          </span>
        );
      })}
    </div>
  );
}

export function CollectionCard({
  c,
  index,
  className,
  onHoverChange,
  showSeasonScene = false,
}: {
  c: Collection;
  index: number;
  className?: string;
  onHoverChange?: (season: SeasonKey | null) => void;
  /** Index only: Home and Journal reuse the card without the illustrated scene. */
  showSeasonScene?: boolean;
}) {
  const t = useT();
  const [hovered, setHovered] = useState(false);
  const meta = seasonMeta(c.season);
  const description = collectionDescription(t.lang, c);
  const delay = INDEX_STAGGER_MS[index] ?? 135;
  const scene = showSeasonScene && meta ? meta.key : null;

  function setHover(next: boolean) {
    setHovered(next);
    if (onHoverChange) onHoverChange(next ? (meta?.key ?? null) : null);
  }

  return (
    <li className={className ?? (index >= 2 ? "colGridItem colIndexEnter colIndexScroll" : "colGridItem colIndexEnter")} style={{ "--slot-delay": `${delay}ms` } as React.CSSProperties}>
      <Link
        className="colCard"
        href={`/bo-suu-tap/${c.slug}`}
        data-season={meta?.key ?? "default"}
        data-media-mode={meta?.mediaMode ?? "studio"}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        onFocus={() => setHover(true)}
        onBlur={() => setHover(false)}
      >
        <span className="colMosaicWrap" data-scene-season={scene ?? undefined}>
          <Mosaic c={c} />
          {scene ? <SeasonScene season={scene} /> : null}
          <span className="colCardWash" aria-hidden="true" />
          {meta ? <SeasonalAmbient season={meta.key} variant="card" active={hovered} className="colCardAmbient" /> : null}
        </span>

        <span className="colBody">
          {meta ? (
            <span className="colKicker">
              <span className="colSeasonDot" aria-hidden="true" />
              <span>{meta.issue}</span>
              <span className="colKickerSep" aria-hidden="true">·</span>
              <span>{t(meta.label)}</span>
            </span>
          ) : null}
          <span className="colName">{collectionName(t.lang, c)}</span>
          {description ? <span className="colDesc">{description}</span> : null}
          <span className="colMeta">
            <span className="colCount">{t("{0} sản phẩm", [c.productCount])}</span>
            <span className="colCta">
              <span>{t("Xem bộ sưu tập")}</span>
              <span className="colArrow" aria-hidden="true">→</span>
            </span>
          </span>
        </span>
      </Link>
    </li>
  );
}
