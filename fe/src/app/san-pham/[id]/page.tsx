import { getT } from "@/i18n/server";
import { normalizeCatalogProductDetail } from "@/lib/customer-catalog";
import { fetchCatalogProductResponse } from "@/lib/server/catalog-product";
import { DetailView } from "./detail-view";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const t = await getT();
  const { id } = await params;
  return { title: t("Sản phẩm {0} | FaSearch", [id]) };
}

export default async function DetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const response = await fetchCatalogProductResponse(id);
  const initial = await response.json()
    .then(({ result }) => response.ok && result ? normalizeCatalogProductDetail(result) : null)
    .catch(() => null);
  return <DetailView key={id} id={id} initialProduct={initial} />;
}
