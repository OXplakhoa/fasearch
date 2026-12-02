import { CustomerAuthLink } from "@/components/customer-auth/customer-auth-link";
import Link from "next/link";
import { getT } from "@/i18n/server";
import type { TranslationKey } from "@/i18n/translate";
import { StorefrontShell } from "@/components/storefront/storefront-shell";
import { CopyButton } from "./copy-button";
import "./about.css";

const P1: TranslationKey = "FaSearch là cửa hàng thời trang cho phép bạn tìm quần áo bằng chữ, bằng ảnh, hoặc cả hai. Người mua thường không biết gọi tên món mình muốn, nên mình muốn chỉ cần một tấm ảnh hoặc vài chữ là đủ.";
const P2: TranslationKey = "Trong hai tháng, mình cùng nhóm nghiên cứu và kiểm thử phần tìm kiếm AI, và làm backend lẫn frontend. Một đánh đổi: CLIP hiểu tiếng Anh tốt hơn tiếng Việt, nên câu tìm kiếm được dịch trước. Kết quả sát hơn, đổi lại thêm một bước.";
// Public demo accounts, intentionally shown to visitors.
const SHOW_DEMO_ACCOUNTS = true;
const DEMO_PASSWORD = "FaSearch2026";
const TEST_CARD = "4242 4242 4242 4242";
const SOURCE = "github.com/khoapoke/fasearch";

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Về FaSearch"), description: t(P1) };
}

async function Account({ username }: { username: string }) {
  const t = await getT();
  return (
    <dl className="abCreds">
      <div>
        <dt>{t("Tên đăng nhập")}</dt>
        <dd><code>{username}</code><CopyButton value={username} label="Chép tên đăng nhập" account={username} /></dd>
      </div>
      <div>
        <dt>{t("Mật khẩu")}</dt>
        <dd><code>{DEMO_PASSWORD}</code><CopyButton value={DEMO_PASSWORD} label="Chép mật khẩu" account={username} /></dd>
      </div>
    </dl>
  );
}

export default async function AboutPage() {
  const t = await getT();
  return (
    <StorefrontShell active="/about" themed palette="customer" header="customer">
      <article className="abPage" aria-labelledby="ab-title">
        <header className="abHead">
          <h1 className="abTitle abIn" id="ab-title" style={{ "--i": 0 } as React.CSSProperties}>{t("Về FaSearch")}</h1>
          <p className="abMeta abIn" style={{ "--i": 1 } as React.CSSProperties}>Đỗ Hoàng Anh Khoa · 2026</p>
        </header>

        <div className="abBody">
          <p className="abIn" style={{ "--i": 2 } as React.CSSProperties}>{t(P1)}</p>
          <p className="abIn" style={{ "--i": 3 } as React.CSSProperties}>{t(P2)}</p>

          {SHOW_DEMO_ACCOUNTS ? (
          <section className="abTry abIn" aria-labelledby="ab-try" style={{ "--i": 4 } as React.CSSProperties}>
            <h2 id="ab-try">{t("Dùng thử")}</h2>

            <div className="abRole" role="group" aria-labelledby="ab-shopper">
              <p className="abLabel" id="ab-shopper"><span>01</span> · {t("Người mua")}</p>
              <Account username="demo_customer" />
              <div className="abActions">
                <CustomerAuthLink className="abCta">{t("Đăng nhập")}</CustomerAuthLink>
                <Link className="abLink" href="/tim-kiem-ai"><span>{t("Thử tìm bằng ảnh")}</span><span aria-hidden="true">→</span></Link>
              </div>
            </div>

            <div className="abRole" role="group" aria-labelledby="ab-manager">
              <p className="abLabel" id="ab-manager"><span>02</span> · {t("Quản lý cửa hàng")}</p>
              <Account username="demo_manager" />
              <div className="abActions">
                <Link className="abLink" href="/quan-tri"><span>{t("Quản trị")}</span><span aria-hidden="true">→</span></Link>
              </div>
            </div>

            <div className="abRole" role="group" aria-labelledby="ab-card">
              <p className="abLabel" id="ab-card"><span>03</span> · {t("Thẻ test Stripe")}</p>
              <p className="abCard"><code>{TEST_CARD}</code><CopyButton value={TEST_CARD.replace(/ /g, "")} label="Chép số thẻ" /></p>
            </div>
          </section>
          ) : null}

          <p className="abSource abIn" style={{ "--i": 5 } as React.CSSProperties}>
            {t("Mã nguồn")}: <a href={`https://${SOURCE}`} target="_blank" rel="noopener noreferrer">{SOURCE}</a>
          </p>
        </div>
      </article>
    </StorefrontShell>
  );
}
