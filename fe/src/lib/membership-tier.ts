import type { Translator } from "@/i18n/translate";

export type MembershipTier = "bronze" | "silver" | "gold" | "diamond";

export function membershipTier(name: string | null | undefined): MembershipTier | null {
  const key = (name ?? "").toLowerCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/[\s_-]+/g, " ");

  if (/\b(kim cuong|diamond|platinum|bach kim)\b/.test(key)) return "diamond";
  if (/\b(vang|gold)\b/.test(key)) return "gold";
  if (/\b(bac|silver)\b/.test(key)) return "silver";
  if (/\b(dong|bronze)\b/.test(key)) return "bronze";
  return null;
}

export function localizeMembershipTier(name: string, t: Translator): string {
  if (t.lang === "vi") return name;
  switch (name.trim().normalize("NFC").toLowerCase()) {
    case "đồng": return t("Đồng");
    case "bạc": return t("Bạc");
    case "vàng": return t("Vàng");
    case "kim cương": return t("Kim cương");
    default: return name;
  }
}
