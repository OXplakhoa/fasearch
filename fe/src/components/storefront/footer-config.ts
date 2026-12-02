/**
 * Owner-editable footer contact & social placeholders for FaSearch.
 * Empty fields (`""`) are automatically omitted from the rendered footer.
 */

export const FOOTER_CONTACT = {
  email: "hello@fasearch.me",
  phone: "0353353637",
  address: "140 Lê Trọng Tấn, Tân Phú, TP.HCM",
  addressJa: "ホーチミン市タンフー区 レー・チョン・タン通り140番",
} as const;

export type SocialKey = "github" | "facebook" | "instagram" | "tiktok" | "youtube";

export const FOOTER_SOCIAL: Record<SocialKey, string> = {
  github: "https://github.com/OXplakhoa",
  facebook: "",
  instagram: "",
  tiktok: "",
  youtube: "",
};

const SOCIAL_LABELS: Record<SocialKey, string> = {
  github: "GitHub",
  facebook: "Facebook",
  instagram: "Instagram",
  tiktok: "TikTok",
  youtube: "YouTube",
};

export type ActiveSocialLink = { key: SocialKey; label: string; href: string };

/** Returns only social entries with a non-empty valid http(s) URL. */
export function activeSocialLinks(social: Record<SocialKey, string>): ActiveSocialLink[] {
  const out: ActiveSocialLink[] = [];
  for (const key of ["github", "facebook", "instagram", "tiktok", "youtube"] as const) {
    const raw = (social[key] ?? "").trim();
    if (/^https?:\/\//i.test(raw)) {
      out.push({ key, label: SOCIAL_LABELS[key], href: raw });
    }
  }
  return out;
}
