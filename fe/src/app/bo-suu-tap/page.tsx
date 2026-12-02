import { redirect } from "next/navigation";
import { getT } from "@/i18n/server";
import { CollectionsIndex } from "./collections-index";

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Bộ sưu tập | FaSearch") };
}

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const legacy = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === "string") legacy.set(key, value);
  }
  if (legacy.size > 0) redirect(`/bo-suu-tap/thuong-hieu?${legacy.toString()}`);
  return <CollectionsIndex />;
}
