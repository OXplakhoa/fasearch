import { getT } from "@/i18n/server";
import { AppearanceSettings } from "./appearance-settings";
import { HubBody } from "@/components/customer-auth/account-panel";

export async function generateMetadata() {
  const t = await getT();
 return {
  title: t("Tài khoản | FaSearch"),
  description: t("Thông tin tài khoản FaSearch."),
};
}

export default function AccountPage() {
  return <><HubBody /><AppearanceSettings /></>;
}
