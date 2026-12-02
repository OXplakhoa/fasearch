import { getT } from "@/i18n/server";
import { ProfileEditor } from "@/components/customer-auth/profile-editor";

export async function generateMetadata() {
  const t = await getT();
 return {
  title: t("Thông tin tài khoản cá nhân | FaSearch"),
  description: t("Xem và sửa thông tin cá nhân FaSearch."),
};
}

export default async function ProfilePage() {
  const t = await getT();
  return (
    <section aria-label={t("Thông tin cá nhân")}>
      <ProfileEditor />
    </section>
  );
}
