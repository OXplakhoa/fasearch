import { getT } from "@/i18n/server";
import { BlackFridayView } from "./black-friday-view";

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Black Friday | FaSearch"), description: t("Giá sâu trong 15 ngày, số suất giới hạn trên một số mẫu.") };
}

export default function Page() {
  return <BlackFridayView />;
}
