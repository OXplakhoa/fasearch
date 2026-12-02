export type CollectionLook = {
  src: string;
  width: number;
  height: number;
  cardObjectPosition: string;
  cardObjectPositionMobile: string;
  heroObjectPosition: string;
  heroObjectPositionMobile: string;
  cutoutScale: number;
  tileCutoutScales?: readonly [number, number];
  subPlateScale: number;
};

const COLLECTION_LOOKS: Record<string, CollectionLook> = {
  "thu-dong-2026": {
    src: "/collections/thu-dong-2026-look.jpg",
    width: 1024,
    height: 1536,
    cardObjectPosition: "50% 58%",
    cardObjectPositionMobile: "50% 58%",
    heroObjectPosition: "50% 56%",
    heroObjectPositionMobile: "50% 56%",
    cutoutScale: 1.46,
    subPlateScale: 1.14,
  },
  "xuan-he-2026": {
    src: "/collections/xuan-he-2026-look.jpg",
    width: 1024,
    height: 1536,
    cardObjectPosition: "50% 46%",
    cardObjectPositionMobile: "50% 46%",
    heroObjectPosition: "50% 42%",
    heroObjectPositionMobile: "50% 42%",
    cutoutScale: 0.96,
    tileCutoutScales: [0.96, 1.12],
    subPlateScale: 0.94,
  },
  "le-hoi-2026": {
    src: "/collections/le-hoi-2026-look.jpg",
    width: 1024,
    height: 1536,
    cardObjectPosition: "50% 38%",
    cardObjectPositionMobile: "50% 38%",
    heroObjectPosition: "50% 36%",
    heroObjectPositionMobile: "50% 36%",
    cutoutScale: 0.93,
    subPlateScale: 0.92,
  },
};

export function collectionLook(slug: string): CollectionLook | null {
  return COLLECTION_LOOKS[slug] ?? null;
}

function dedupeUrls(urls: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const url of urls) {
    if (!url || seen.has(url)) continue;
    seen.add(url);
    out.push(url);
  }
  return out;
}

export function selectMosaicTiles(
  slug: string,
  heroImageUrl: string | null,
  previewImages: readonly string[],
): {
  look: CollectionLook | null;
  heroFallback: string | null;
  smallTiles: string[];
} {
  const look = collectionLook(slug);
  if (look) {
    return {
      look,
      heroFallback: null,
      smallTiles: dedupeUrls(previewImages).slice(0, 2),
    };
  }
  const heroFallback = heroImageUrl ?? previewImages[0] ?? null;
  const smallTiles = previewImages.filter((u) => u !== heroFallback).slice(0, 2);
  return { look: null, heroFallback, smallTiles };
}

export function selectDetailHeroMedia(
  slug: string,
  heroImageUrl: string | null,
  previewImages: readonly string[],
  productImages: readonly (string | null | undefined)[],
): {
  look: CollectionLook | null;
  heroFallback: string | null;
  secondary: string | null;
} {
  const look = collectionLook(slug);
  const candidates = dedupeUrls([
    ...previewImages,
    ...productImages.filter((u): u is string => typeof u === "string" && u.length > 0),
  ]);
  if (look) {
    return {
      look,
      heroFallback: null,
      secondary: candidates[0] ?? heroImageUrl ?? null,
    };
  }
  const heroFallback = heroImageUrl ?? previewImages[0] ?? candidates[0] ?? null;
  const secondary = candidates.find((u) => u !== heroFallback) ?? null;
  return { look: null, heroFallback, secondary };
}
