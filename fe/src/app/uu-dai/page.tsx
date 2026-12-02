import { getT } from "@/i18n/server";
import { loadOffersPage } from "@/lib/server/offers-page";
import { OffersView } from "./offers-view";

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Ưu đãi | FaSearch"), description: t("Black Friday, mã giảm giá và ưu đãi có hạn đang mở.") };
}

export default async function Page() {
  return <OffersView initial={await loadOffersPage()} />;
}
