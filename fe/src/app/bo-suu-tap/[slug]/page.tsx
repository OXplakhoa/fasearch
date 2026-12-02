import { notFound } from "next/navigation";
import { getT } from "@/i18n/server";
import { isCollectionSlug } from "@/lib/collections";
import { CollectionDetailView } from "../collection-detail";

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Bộ sưu tập | FaSearch") };
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!isCollectionSlug(slug)) notFound();
  return <CollectionDetailView slug={slug} />;
}
