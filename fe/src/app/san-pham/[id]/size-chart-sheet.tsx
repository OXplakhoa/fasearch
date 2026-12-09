"use client";

import { useId, useRef, useState } from "react";
import { useT } from "@/i18n/provider";
import { Icon } from "@/components/ui/icon";
import { fetchSizeAdvice, fetchSizeChart, usedMeasurements, type SizeAdvice, type SizeChart } from "@/lib/catalog-enrichment";

type Load = { status: "idle" | "loading" | "ready" | "missing"; chart: SizeChart | null };

/** "Bảng size" sheet backed by the brand x category chart; advice shows only because a chart exists. */
export function SizeChartSheet({ productId }: { productId: number | string }) {
  const t = useT();
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [load, setLoad] = useState<Load>({ status: "idle", chart: null });
  const [form, setForm] = useState({ heightCm: "", weightKg: "", chestCm: "", waistCm: "" });
  const [advice, setAdvice] = useState<{ state: "idle" | "busy" | "done"; value: SizeAdvice | null }>({ state: "idle", value: null });

  function open() {
    dialog.current?.showModal();
    if (load.status !== "idle") return;
    setLoad({ status: "loading", chart: null });
    fetchSizeChart(productId).then((chart) => setLoad(chart && chart.rows?.length ? { status: "ready", chart } : { status: "missing", chart: null }));
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const height = Number(form.heightCm);
    const weight = Number(form.weightKg);
    if (!(height >= 80 && height <= 240) || !(weight >= 15 && weight <= 250)) return;
    const body: { heightCm: number; weightKg: number; chestCm?: number; waistCm?: number } = { heightCm: height, weightKg: weight };
    if (form.chestCm && Number(form.chestCm) >= 40 && Number(form.chestCm) <= 180) body.chestCm = Number(form.chestCm);
    if (form.waistCm && Number(form.waistCm) >= 40 && Number(form.waistCm) <= 180) body.waistCm = Number(form.waistCm);
    setAdvice({ state: "busy", value: null });
    setAdvice({ state: "done", value: await fetchSizeAdvice(productId, body) });
  }

  const chart = load.chart;
  const columns = chart ? usedMeasurements(chart.rows) : [];
  const field = (key: keyof typeof form, label: string, required: boolean) => (
    <label className="pdSizeField">
      <span>{label}</span>
      <input className="cat-input" type="number" inputMode="decimal" min={1} step="any" required={required} value={form[key]}
        onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))} />
    </label>
  );

  return (
    <>
      <button ref={trigger} className="pdSizeGuideLink" type="button" aria-haspopup="dialog" onClick={open}>
        {t("Bảng size")}
      </button>
      <dialog ref={dialog} className="pdSizeGuide pdSizeChart" aria-labelledby={title} onClose={() => trigger.current?.focus()}>
        <header>
          <h2 id={title}>{chart?.title || t("Bảng size")}</h2>
          <button type="button" className="pdSizeGuideClose" aria-label={t("Đóng")} onClick={() => dialog.current?.close()} autoFocus>
            <Icon name="x" size={20} />
          </button>
        </header>
        {load.status === "loading" ? <p role="status">{t("Đang tải…")}</p> : null}
        {load.status === "missing" ? <p role="status">{t("Chưa có bảng size.")}</p> : null}
        {chart ? (
          <>
            <div className="pdSizeChartScroll">
              <table>
                <caption>{t("Số đo (cm)")}</caption>
                <thead>
                  <tr>
                    <th scope="col">{t("Kích thước")}</th>
                    {columns.map(([key, label]) => <th scope="col" key={key}>{t.text(label)}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {chart.rows.map((row) => (
                    <tr key={row.sizeLabel}>
                      <th scope="row">{row.sizeLabel}</th>
                      {columns.map(([key]) => <td key={key}>{row[key] ?? "–"}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {chart.note ? <p className="pdSizeChartNote">{chart.note}</p> : null}
            <form className="pdSizeAdvice" onSubmit={submit}>
              <h3>{t("Gợi ý size")}</h3>
              <div className="pdSizeAdviceGrid">
                {field("heightCm", t("Chiều cao (cm)"), true)}
                {field("weightKg", t("Cân nặng (kg)"), true)}
                {field("chestCm", t("Vòng ngực (cm)"), false)}
                {field("waistCm", t("Vòng eo (cm)"), false)}
              </div>
              <button className="cat-text-button" type="submit" disabled={advice.state === "busy"}>{t("Gợi ý size")}</button>
              <p className="pdSizeAdviceResult" role="status" aria-live="polite">
                {advice.state === "done" && advice.value?.suggestedSize ? t("Size gợi ý: {0}", [advice.value.suggestedSize]) : ""}
              </p>
            </form>
          </>
        ) : null}
      </dialog>
    </>
  );
}
