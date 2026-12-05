"use client";
import { sourceT } from "@/i18n/translate";
import { useT } from "@/i18n/provider";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import ac from "@/components/account/account-cards.module.css";
import { historyRerunHref } from "@/lib/ai-handoff";
import { fetchSearchHistory, deleteSearchHistory, type SearchHistoryEntry } from "@/lib/customer-account-client";

const MODE_LABEL: Record<SearchHistoryEntry["mode"], string> = {
  TEXT: "Tìm bằng văn bản",
  IMAGE: "Tìm bằng ảnh",
  MULTIMODAL: "Tìm kết hợp văn bản + ảnh",
};

function formatOccurredAt(dateStr: string, locale: string): string {
  const d = new Date(dateStr);
  return Number.isNaN(d.getTime())
    ? dateStr
    : new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(d);
}

export default function AiHistoryPage() {
  const t = useT();
  const [entries, setEntries] = useState<SearchHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState<number | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const pg = await fetchSearchHistory(0, 50);
      setEntries(pg.data);
    } catch (e) {
      setError(e instanceof Error ? sourceT.error(e) : sourceT("Không tải được lịch sử tìm kiếm."));
      setTimeout(() => errorRef.current?.focus(), 0);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional: state sync/reset or one-shot mount read inside an effect; refactor would change behaviour
    void load();
  }, [load]);

  async function remove(id: number) {
    setRemoving(id);
    try {
      await deleteSearchHistory(id);
      setEntries((prev) => prev.filter((x) => x.id !== id));
    } catch (e) {
      setError(e instanceof Error ? t.error(e) : t("Không xóa được mục lịch sử."));
      setTimeout(() => errorRef.current?.focus(), 0);
    } finally {
      setRemoving(null);
    }
  }

  return (
    <>
      <div className={ac.pageWide}>
        {loading ? (
          <section className={ac.card} aria-label={t("Trạng thái tải")}>
            <div className={ac.head}>
              <p className={ac.eyebrow}>{t("01 · Lịch sử AI")}</p>
              <h2 className={ac.title}>{t("Đang tải lịch sử")}</h2>
            </div>
            <div className={ac.group} role="status">
              <div className={ac.skeleton} />
              <p className={ac.meta}>{t("Đang tải lịch sử tìm kiếm AI…")}</p>
            </div>
          </section>
        ) : null}

        {error ? (
          <div ref={errorRef} tabIndex={-1} className={ac.card} role="alert">
            <div className={ac.head}>
              <p className={ac.eyebrow}>{t("01 · Lịch sử AI")}</p>
              <h2 className={ac.title}>{t("Không tải được lịch sử")}</h2>
            </div>
            <p className={ac.alert}>{t.text(error)}</p>
            <div className={ac.actions}>
              <button className={ac.secondary} type="button" onClick={load}>
                {t("Thử lại")}</button>
            </div>
          </div>
        ) : null}

        {!loading && !error && entries.length === 0 ? (
          <section className={`${ac.card} ${ac.empty}`} aria-label={t("Lịch sử trống")}>
            <div className={ac.head}>
              <p className={ac.eyebrow}>{t("01 · Lịch sử AI")}</p>
              <h2 className={ac.title}>{t("Chưa có gì ở đây")}</h2>
            </div>
            <p className={ac.meta}>{t("Bạn chưa tìm kiếm bằng AI lần nào.")}</p>
            <div className={ac.actions}>
              <Link className={ac.primary} href="/tim-kiem-ai">
                {t("Trải nghiệm tìm kiếm AI")}</Link>
            </div>
          </section>
        ) : null}

        {!loading && entries.length > 0 ? (
          <section className={ac.card} aria-label={t("Danh sách lịch sử tìm kiếm")}>
            <div className={ac.head}>
              <p className={ac.eyebrow}>{t("01 · Lịch sử AI")}</p>
              <h2 className={ac.title}>{t("Lượt tìm kiếm gần nhất")}</h2>
              <p className={ac.lead}>{entries.length} {" "}{t.count("lượt · Lưu trên tài khoản", entries.length)}</p>
            </div>

            <ul className={ac.list}>
              {entries.map((e) => (
                <li key={e.id}>
                  {(() => {
                    const href = historyRerunHref(e);
                    const body = (
                      <>
                        <span style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                          <span className={ac.chip}>{t.text(MODE_LABEL[e.mode] ?? e.mode)}</span>
                          {e.query ? (
                            <span className={href ? ac.rerunQuery : undefined} style={{ fontWeight: 600, fontSize: 14 }}>“{e.query}”</span>
                          ) : (
                            <span className={ac.meta}>{t("(Tìm bằng tệp ảnh)")}</span>
                          )}
                        </span>
                        <span className={ac.meta} style={{ display: "block", marginTop: 4 }}>
                          {e.resultCount} {" "}{t.count("kết quả ·", e.resultCount)}{" "}{formatOccurredAt(e.occurredAt, t.locale)}
                        </span>
                      </>
                    );
                    return href ? (
                      <Link
                        href={href}
                        className={ac.rerun}
                        style={{ flex: 1, minWidth: 0 }}
                        prefetch={false}
                      >
                        {body}
                        <span className={ac.srOnly}>{t("Tìm lại “{0}”", [(e.query ?? "").trim()])}</span>
                      </Link>
                    ) : (
                      <span style={{ flex: 1, minWidth: 0 }}>{body}</span>
                    );
                  })()}

                  <button
                    type="button"
                    className={ac.secondary}
                    disabled={removing === e.id}
                    onClick={() => remove(e.id)}
                    aria-label={t("Xóa mục lịch sử {0}", [e.query?.trim() || e.mode])}
                  >
                    {removing === e.id ? t("Đang xóa…") : t("Xóa")}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </>
  );
}
