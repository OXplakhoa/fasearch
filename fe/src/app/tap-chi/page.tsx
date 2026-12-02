import { getT } from "@/i18n/server";
import { getJournalCategories, type JournalCategorySlug } from "@/content/journal/articles";
import { JournalListView } from "./journal-list";

export async function generateMetadata() {
  const t = await getT();
  return {
    title: t("Tạp chí | FaSearch"),
    description: t("Tạp chí thời trang FaSearch: gợi ý phối đồ, mặc đẹp mỗi ngày và xu hướng theo mùa."),
  };
}

export default async function JournalIndexPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const raw = typeof params.category === "string" ? params.category : "";
  const valid = getJournalCategories().some((c) => c.slug === raw);
  const initialCategory: JournalCategorySlug | "all" = valid ? (raw as JournalCategorySlug) : "all";
  return <JournalListView initialCategory={initialCategory} />;
}
