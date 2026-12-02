import { getT } from "@/i18n/server";
import { CatalogListing, type ListingVariant } from "../nam/catalog-listing";

export async function generateMetadata() {
  const t = await getT();
 return { title: t("Hàng mới về | FaSearch") };
}

const variant: ListingVariant = { shell: "/hang-moi", title: "Hàng mới về", note: "Sắp theo thứ tự thêm vào cửa hàng gần nhất (mã sản phẩm mới nhất trước). Cửa hàng chưa có ngày về chính thức." };

export default function Page() {
  return <CatalogListing variant={variant} />;
}
