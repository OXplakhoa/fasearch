import type { Language } from "@/i18n/config";

// Known catalog categories (keyed by source name) with Japanese labels, same set as header-search-data.
const JAPANESE_CATEGORY_NAMES = new Map<string, string>([
  ["Áo thun", "Tシャツ"],
  ["Áo khoác & Hoodie", "ジャケット・パーカー"],
  ["Váy", "ワンピース"],
  ["Quần", "パンツ"],
  ["Giày", "シューズ"],
  ["Túi & Balo", "バッグ・リュック"],
]);

/** ja: known Japanese label, else English name, else source name. en: English name, else source name. */
export function pickCategoryName(language: Language, name: string | null, nameEn: string | null): string | null {
  if (language === "ja") return (name ? JAPANESE_CATEGORY_NAMES.get(name) : undefined) ?? (nameEn || name);
  return language === "en" ? nameEn || name : name;
}
