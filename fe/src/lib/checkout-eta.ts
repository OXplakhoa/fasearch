import type { Translator } from "@/i18n/translate";

/** Translate delivery units while leaving the quoted delivery range intact. */
export function etaLabel(raw: string, t: Translator): string {
  const text = raw.trim();
  if (!text) return "";
  if (t.lang === "ja") {
    const localized = text
      .replace(/(?<=\d)\s*h\b|\s*giờ/gi, "時間")
      .replace(/\s*ngày/gi, "日");
    return localized !== text ? localized : t("{0} ngày", [text]);
  }
  if (t.lang === "en") {
    let localized = text;
    if (/ngày/i.test(localized)) {
      localized = localized.replace(/ngày/gi, /^1\s*ngày$/i.test(text) ? "day" : "days");
    }
    if (/giờ|(?<=\d)\s*h\b/i.test(localized)) {
      localized = localized.replace(/(\d+)\s*(?:giờ|h\b)/gi, (_, n: string) => `${n} ${n === "1" ? "hour" : "hours"}`);
    }
    if (localized !== text) return localized;
  }
  return /ngày|giờ|(?<=\d)\s*h\b/i.test(text) ? text : t("{0} ngày", [text]);
}
