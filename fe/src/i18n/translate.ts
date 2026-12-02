import { vi } from "./vi.ts";
import { en } from "./en.ts";
import { ja } from "./ja.ts";
import { localeTag, type Language } from "./config.ts";
import { errorTranslationKey } from "./errors.ts";

export type TranslationKey = keyof typeof vi;
export type Dictionary = Record<TranslationKey, string>;
export interface Translator {
  (key: TranslationKey, values?: readonly unknown[]): string;
  /** For UI label models and known frontend messages only; never catalog/customer data. */
  text(value: string | null | undefined): string;
  /** Inflect a separate UI label using its numeric count. */
  count(key: TranslationKey, count: number): string;
  error(error: unknown): string;
  lang: Language;
  locale: ReturnType<typeof localeTag>;
}
const dictionaries = { vi, en, ja } satisfies Record<Language, Dictionary>;

export function createTranslator(lang: Language, dictionary: Dictionary = dictionaries[lang]): Translator {
  const singular = (label: string) => label.replace(/\b(star|review|item|point|day|product|order|color|pair|result|search|brand|image|categor)(s|es|ies)\b/g,
    (_, stem: string, ending: string) => ending === "ies" ? `${stem}y` : stem);
  // Inflect only count placeholders in known UI templates, before interpolation.
  // Never scan product data, customer text or unknown backend messages.
  const isOne = (value: unknown) => typeof value === "number"
    ? Math.abs(value) === 1
    : /^[+−-]?1$/.test(String(value));
  const render = (template: string, values: readonly unknown[]) => {
    if (lang !== "vi" && (template === dictionary["{0} đã chạm mức tồn hiện có — giỏ của bạn đã có đủ rồi."] || template === dictionary["{0} chỉ còn {1} {2} và giỏ của bạn đã có đủ {3} rồi."] || template === dictionary["{0} chỉ còn {1} {2} — bạn giảm số lượng rồi thử lại nhé."])) {
      const unit = values[2] === "đôi" ? (lang === "ja" ? "足" : dictionary["đôi"])
        : values[2] === "sản phẩm" ? (lang === "ja" ? "点" : dictionary["sản phẩm"])
        : String(values[2] ?? "");
      values = [values[0] === "Lựa chọn này" ? dictionary["Lựa chọn này"] : values[0], values[1], lang === "en" && isOne(values[1]) ? singular(unit) : unit, values[3]];
    }
    const inflected = lang === "en" ? template.replace(/\{(\d+)\}( (?:available |lifetime |selected |eligible |more )?(?:stars|reviews|items|points|days|products|orders|colors|pairs|results|searches|brands|images|categories)\b)/g,
      (match, index: string, label: string) => isOne(values[Number(index)]) ? `{${index}}${singular(label)}` : match) : template;
    return inflected.replace(/\{(\d+)\}/g, (_, index: string) => String(values[Number(index)] ?? ""));
  };
  // Templates cover frontend messages produced by pure helpers (stock, rewards,
  // status labels). Only explicitly marked UI text enters this function.
  const patterns = (Object.keys(vi) as TranslationKey[])
    .filter((key) => /\{\d+\}/.test(key) && /[A-Za-zÀ-ỹ]/.test(key))
    .sort((a, b) => b.length - a.length)
    .flatMap((key) => [key, en[key]].map((source) => {
      const indices: number[] = [];
      const parts = source.split(/(\{\d+\})/g).map((part) => {
        const match = /^\{(\d+)\}$/.exec(part);
        if (match) { indices.push(Number(match[1])); return "(.+?)"; }
        const escaped = part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        return source === en[key] ? escaped.replace(/^( (?:available |lifetime |selected |eligible |more )?)(stars|reviews|items|points|days|products|orders|colors|pairs|results|searches|brands|images|categories)\b/,
          (_, prefix: string, noun: string) => `${prefix}(?:${noun}|${singular(noun)})`) : escaped;
      });
      return { key, indices, pattern: new RegExp(`^${parts.join("")}$`) };
    }));
  const reverse = new Map((Object.keys(en) as TranslationKey[]).map((key) => [en[key], key]));
  const text = (value: string | null | undefined): string => {
    if (!value) return value ?? "";
    if (Object.hasOwn(dictionary, value)) return dictionary[value as TranslationKey];
    const original = reverse.get(value);
    if (original) return dictionary[original];
    for (const { key, indices, pattern } of patterns) {
      const match = pattern.exec(value);
      if (!match) continue;
      const values: string[] = [];
      indices.forEach((index, capture) => { values[index] = match[capture + 1]; });
      return render(dictionary[key], values);
    }
    return value;
  };
  const t = ((key: TranslationKey, values: readonly unknown[] = []) => render(text(key), values)) as Translator;
  t.text = text;
  t.count = (key, count) => lang === "en" && Math.abs(count) === 1 ? singular(text(key)) : text(key);
  t.error = (error: unknown) => {
    const value = error as { code?: string | number; message?: string } | null;
    const key = errorTranslationKey(value?.code);
    return key ? t(key) : text(value?.message ?? String(error ?? ""));
  };
  t.lang = lang;
  t.locale = localeTag(lang);
  return t;
}

/** Keep async state in source form so changing language never reruns a request. */
export const sourceT = createTranslator("vi");
