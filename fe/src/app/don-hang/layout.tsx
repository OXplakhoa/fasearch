import { getT } from "@/i18n/server";

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Đơn hàng | FaSearch") };
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
