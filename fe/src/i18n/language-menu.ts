import { LANGUAGES, type Language } from "./config.ts";

export interface LanguageOption {
  code: Language;
  shortLabel: string;
  nativeLabel: string;
}

export const LANGUAGE_NAMES: Record<Language, string> = {
  vi: "Tiếng Việt",
  en: "English",
  ja: "日本語",
};

export const LANGUAGE_OPTIONS: readonly LanguageOption[] = LANGUAGES.map((code) => ({
  code,
  shortLabel: code.toUpperCase(),
  nativeLabel: LANGUAGE_NAMES[code],
}));

export function languageOptionIndex(language: Language): number {
  return LANGUAGE_OPTIONS.findIndex((option) => option.code === language);
}

export function initialLanguageMenuIndex(
  triggerKey: "ArrowDown" | "ArrowUp" | "current",
  current: Language,
  count = LANGUAGE_OPTIONS.length,
): number {
  if (count <= 0) return -1;
  if (triggerKey === "ArrowDown") return 0;
  if (triggerKey === "ArrowUp") return count - 1;
  const idx = languageOptionIndex(current);
  return idx >= 0 && idx < count ? idx : 0;
}

export function nextLanguageMenuIndex(
  currentIndex: number,
  key: string,
  count = LANGUAGE_OPTIONS.length,
): number | null {
  if (count <= 0) return null;
  if (key === "ArrowDown") return (currentIndex + 1 + count) % count;
  if (key === "ArrowUp") return (currentIndex - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}

export type LanguageMenuKeyIntent = "close-focus" | "close" | "move";

/** Intent for a key pressed on the open trigger or a menu item (WAI-ARIA menu button). */
export function languageMenuKeyIntent(key: string): LanguageMenuKeyIntent | null {
  if (key === "Escape") return "close-focus";
  if (key === "Tab") return "close";
  return nextLanguageMenuIndex(0, key) === null ? null : "move";
}
