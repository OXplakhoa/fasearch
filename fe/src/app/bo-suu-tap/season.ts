import type { TranslationKey } from "@/i18n/translate";

export type SeasonKey = "autumn-winter" | "spring-summer" | "lunar-new-year" | "holiday";

export type SeasonMeta = {
  key: SeasonKey;
  label: TranslationKey;
  issue: string;
  mediaMode: "studio" | "portrait";
};

const SEASON_META: Record<string, SeasonMeta> = {
  AUTUMN_WINTER: {
    key: "autumn-winter",
    label: "Thu Đông",
    issue: "01",
    mediaMode: "studio",
  },
  SPRING_SUMMER: {
    key: "spring-summer",
    label: "Xuân Hè",
    issue: "02",
    mediaMode: "studio",
  },
  LUNAR_NEW_YEAR: {
    key: "lunar-new-year",
    label: "Tết",
    issue: "03",
    mediaMode: "portrait",
  },
  HOLIDAY: {
    key: "holiday",
    label: "Lễ hội",
    issue: "04",
    mediaMode: "studio",
  },
};

export function seasonMeta(season: string): SeasonMeta | null {
  return SEASON_META[season] ?? null;
}

export function seasonLabel(season: string): TranslationKey | null {
  return SEASON_META[season]?.label ?? null;
}

/** Decorative thread from the home hero, reused as the collection signature. */
export const THREAD_PATH =
  "M8,92 C120,110 250,40 340,28 C430,16 520,62 508,108 C496,154 392,150 352,126 C312,102 312,52 322,14";
