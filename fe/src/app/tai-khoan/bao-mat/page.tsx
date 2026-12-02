import { getT } from "@/i18n/server";
import { PasswordForm } from "./password-form";
import { SecurityEmailStatus } from "./verification-status";
import ac from "@/components/account/account-cards.module.css";

export async function generateMetadata() {
  const t = await getT();
 return {
  title: t("Cài Đặt Tài Khoản & Bảo Mật | FaSearch"),
  description: t("Đổi mật khẩu tài khoản FaSearch."),
};
}

export default async function SecurityPage() {
  const t = await getT();
  return (
    <div className={ac.page}>
      <section className={ac.card} aria-labelledby="sec-email">
        <div className={ac.head}>
          <p className={ac.eyebrow}>01 · Email</p>
          <h2 id="sec-email" className={ac.title}>{t("Email xác nhận")}</h2>
        </div>
        <SecurityEmailStatus />
      </section>

      <section className={ac.card} aria-labelledby="sec-password">
        <div className={ac.head}>
          <p className={ac.eyebrow}>{t("02 · Mật khẩu")}</p>
          <h2 id="sec-password" className={ac.title}>{t("Đổi mật khẩu")}</h2>
          <p className={ac.lead}>{t("Chọn một mật khẩu dài, dễ nhớ với bạn và không dùng lại ở trang khác.")}</p>
        </div>
        <PasswordForm />
      </section>

      <section className={`${ac.card} ${ac.soon}`} aria-labelledby="sec-soon">
        <div className={ac.head}>
          <p className={ac.eyebrow}>{t("03 · Sắp có")}</p>
          <h2 id="sec-soon" className={ac.title}>{t("Bảo mật nâng cao")}</h2>
        </div>
        <ul className={ac.list}>
          <li><span>{t("Xác thực hai lớp")}</span><span className={ac.chip}>{t("Sắp có")}</span></li>
          <li><span>{t("Quản lý phiên đăng nhập trên các thiết bị")}</span><span className={ac.chip}>{t("Sắp có")}</span></li>
        </ul>
      </section>
    </div>
  );
}
