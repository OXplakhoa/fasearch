import { getT } from "@/i18n/server";
import { StorefrontShell } from "@/components/storefront/storefront-shell";
import { HomeSections } from "./home-sections";

export async function generateMetadata() {
  const t = await getT();
 return {
  title: t("FaSearch — Thời Trang Công Nghệ & Tinh Giản Tiên Phong"),
  description: t("Tìm mọi outfit bằng AI. Thời trang công nghệ mới, tinh giản tiên phong."),
};
}

export default function HomePage() {
  return (
    <StorefrontShell active="/" themed palette="home" header="customer">
      <HomeSections />
    </StorefrontShell>
  );
}
