import { getT } from "@/i18n/server";
import { CatalogListing } from "./catalog-listing";

export async function generateMetadata() {
  const t = await getT();
 return { title: t("Sản phẩm | FaSearch") };
}

export default function Page() {
  return <CatalogListing />;
}
