import { getT } from "@/i18n/server";
import { CatalogListing } from "../nam/catalog-listing";

export async function generateMetadata() {
  const t = await getT();
 return { title: t("Sản phẩm | FaSearch"), alternates: { canonical: "https://fasearch.me/san-pham" } };
}

export default function Page() {
  return <CatalogListing />;
}
