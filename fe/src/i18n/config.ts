export const LANGUAGES = ["vi", "en", "ja"] as const;
export type Language = (typeof LANGUAGES)[number];
const LOCALE_TAGS = { vi: "vi-VN", en: "en-GB", ja: "ja-JP" } as const satisfies Record<Language, string>;

export const LANGUAGE_COOKIE = "fa-lang";
export const LANGUAGE_MAX_AGE = 365 * 24 * 60 * 60;
export function normalizeLanguage(value: unknown): Language {
  return value === "en" || value === "ja" ? value : "vi";
}
export function localeTag(language: Language) {
  return LOCALE_TAGS[language];
}

export function storefrontRoute(pathname: string): "storefront" | "internal" | "system" {
  if (/^\/quan-tri\/he-thong\/?$/.test(pathname)) return "system";
  return /^\/(quan-tri|kenh-ban)(\/|$)/.test(pathname) ? "internal" : "storefront";
}

export function routeLanguage(language: Language, route: string | null): Language {
  return route === "internal" || (route === "system" && language === "ja") ? "vi" : language;
}
export function parseLanguageCookie(cookie: string): Language {
  const value = cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${LANGUAGE_COOKIE}=`))?.slice(LANGUAGE_COOKIE.length + 1);
  return normalizeLanguage(value);
}
/** Only language storage is written; theme belongs to its existing boot script. */
export function writeLanguageCookie(language: Language, target: { cookie: string }): void {
  target.cookie = `${LANGUAGE_COOKIE}=${normalizeLanguage(language)}; Path=/; SameSite=Lax; Max-Age=${LANGUAGE_MAX_AGE}`;
}
