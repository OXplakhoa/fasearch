import { notFound } from "next/navigation";
import { getT } from "@/i18n/server";
import {
  getJournalArticleBySlug,
  getJournalArticles,
  getRelatedArticles,
} from "@/content/journal/articles";
import { JournalArticleView } from "../journal-article";

export function generateStaticParams() {
  return getJournalArticles().map((article) => ({ slug: article.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const article = getJournalArticleBySlug(slug);
  const t = await getT();
  if (!article) {
    return { title: t("Tạp chí | FaSearch") };
  }
  return {
    title: `${article.title[t.lang]} | FaSearch`,
    description: article.dek[t.lang],
  };
}

export default async function JournalArticlePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const article = getJournalArticleBySlug(slug);
  if (!article) notFound();
  const related = getRelatedArticles(slug, 3);
  return <JournalArticleView article={article} related={related} />;
}
