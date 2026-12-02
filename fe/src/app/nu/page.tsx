import { getT } from "@/i18n/server";
import { CatalogListing, type ListingVariant } from "../nam/catalog-listing";

export async function generateMetadata() {
  const t = await getT();
 return { title: t("Tất cả sản phẩm | FaSearch") };
}

const variant: ListingVariant = { shell: "/nu", title: "Tất cả sản phẩm", links: [{ label: "Váy", href: "/nu?categoryId=92", categoryId: 92 }, { label: "Áo kiểu", href: "/nu?categoryId=12", categoryId: 12 }] };

export default function Page() {
  return <CatalogListing variant={variant} />;
}
