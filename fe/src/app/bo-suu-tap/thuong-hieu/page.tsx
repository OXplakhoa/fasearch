import { getT } from "@/i18n/server";
import { loadListingBrands } from "@/lib/server/catalog-prefill";
import { CatalogListing, type ListingVariant } from "../../nam/catalog-listing";

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Bộ sưu tập | FaSearch") };
}

const variant: ListingVariant = {
  shell: "/bo-suu-tap",
  title: "Bộ sưu tập theo thương hiệu",
  note: "Chọn thương hiệu để xem bộ sưu tập.",
  brandLinks: true,
};

export default async function Page() {
  const brands = await loadListingBrands().catch(() => null);
  return <CatalogListing variant={variant} initialBrands={brands} />;
}
