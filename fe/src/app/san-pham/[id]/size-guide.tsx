"use client";

import { useId, useRef } from "react";
import { useT } from "@/i18n/provider";
import { Icon } from "@/components/ui/icon";

const guides = {
  tops: {
    title: "Áo",
    columns: ["Vòng ngực", "Vòng eo"],
    rows: [
      ["XS", "78–84", "62–68"], ["S", "84–90", "68–74"], ["M", "90–96", "74–80"],
      ["L", "96–102", "80–86"], ["XL", "102–108", "86–92"], ["XXL", "108–114", "92–98"],
    ],
  },
  bottoms: {
    title: "Quần & chân váy",
    columns: ["Vòng eo", "Vòng mông"],
    rows: [
      ["XS", "60–66", "84–90"], ["S", "66–72", "90–96"], ["M", "72–78", "96–102"],
      ["L", "78–84", "102–108"], ["XL", "84–90", "108–114"], ["XXL", "90–96", "114–120"],
    ],
  },
  outerwear: {
    title: "Áo khoác",
    columns: ["Vòng ngực", "Vòng eo"],
    rows: [
      ["XS", "80–86", "64–70"], ["S", "86–92", "70–76"], ["M", "92–98", "76–82"],
      ["L", "98–104", "82–88"], ["XL", "104–110", "88–94"], ["XXL", "110–116", "94–100"],
    ],
  },
} as const;

type GuideKind = keyof typeof guides;

export function sizeGuideFor(category: string | null | undefined, english: string | null | undefined, sizes: string[]): GuideKind | null {
  if (!sizes.some((size) => /^(?:xs|s|m|l|xl|xxl|2xl)$/i.test(size.trim()))) return null;
  const label = `${category ?? ""} ${english ?? ""}`.toLowerCase();
  if (/trẻ em|\bkids?\b|children/.test(label)) return null;
  if (/áo khoác|hoodie|jacket|outerwear|\bcoat/.test(label)) return "outerwear";
  if (/quần|chân váy|\b(pants|jeans|trousers|shorts|skirts|joggers)\b/.test(label)) return "bottoms";
  if (/\b(tops?|shirts?|t-shirts?|blouses?|polos?|sweatshirts?|sweaters?|kurtas?)\b|áo|váy/.test(label)) return "tops";
  return null;
}

export function SizeGuide({ kind }: { kind: GuideKind }) {
  const t = useT();
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const guide = guides[kind];

  return (
    <>
      <button ref={trigger} className="pdSizeGuideLink" type="button" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
        {t("Bảng size")}
      </button>
      <dialog ref={dialog} className="pdSizeGuide" aria-labelledby={title} onClose={() => trigger.current?.focus()}>
        <header>
          <h2 id={title}>{t("Bảng size")} · {t(guide.title)}</h2>
          <button type="button" className="pdSizeGuideClose" aria-label={t("Đóng")} onClick={() => dialog.current?.close()} autoFocus>
            <Icon name="x" size={20} />
          </button>
        </header>
        <table>
          <caption>{t("Số đo cơ thể (cm)")}</caption>
          <thead>
            <tr>
              <th scope="col">{t("Kích thước")}</th>
              {guide.columns.map((column) => <th scope="col" key={column}>{t(column)}</th>)}
            </tr>
          </thead>
          <tbody>
            {guide.rows.map(([size, ...measurements]) => (
              <tr key={size}>
                <th scope="row">{size}</th>
                {measurements.map((measurement, index) => <td key={guide.columns[index]}>{measurement}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </dialog>
    </>
  );
}
