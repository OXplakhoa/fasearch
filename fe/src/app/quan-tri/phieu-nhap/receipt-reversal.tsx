"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ConfirmDialog } from "@/components/admin-b/confirm-dialog";
import { useAdminCan, useIsDemo } from "@/components/admin-b/use-admin-role";
import { useT } from "@/i18n/provider";
import { reverseImportReceipt } from "@/lib/admin-export-client";
import { reverseExportReceipt } from "@/lib/admin-stock-client";

export function ReceiptReversal({ kind, id, originalId, counterId, reversible }: {
  kind: "import" | "export";
  id: number;
  originalId: number | null;
  counterId: number | null;
  reversible: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const can = useAdminCan();
  const isDemo = useIsDemo();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const reasonInput = useRef<HTMLTextAreaElement>(null);
  const base = kind === "import" ? "/quan-tri/phieu-xuat" : "/quan-tri/phieu-nhap";
  const linkedId = originalId ?? counterId;

  async function reverse() {
    if (inFlight.current) return;
    if (!reason.trim()) {
      setError(t("Nhập lý do đảo phiếu."));
      reasonInput.current?.focus();
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      const saved = kind === "import" ? await reverseImportReceipt(id, reason) : await reverseExportReceipt(id, reason);
      setOpen(false);
      router.push(`${base}/${saved.receiptId}`);
    } catch (failure) {
      setError(failure instanceof Error ? t.text(failure.message) : t("Không đảo được phiếu."));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  if (linkedId) {
    return <Link className="secondary" href={`${base}/${linkedId}`}>{originalId ? t("Xem phiếu gốc") : t("Xem phiếu đảo")}</Link>;
  }
  if (!reversible || isDemo || !can("INVENTORY_RECONCILE")) return null;
  return <>
    <button className="secondary" type="button" onClick={() => { setReason(""); setError(""); setOpen(true); }}>
      {t("Đảo phiếu")}
    </button>
    <ConfirmDialog
      open={open}
      title={kind === "import" ? t("Đảo phiếu nhập?") : t("Đảo phiếu xuất?")}
      message={kind === "import" ? t("Phiếu xuất đối ứng sẽ trừ số lượng đã nhập.") : t("Phiếu nhập đối ứng sẽ cộng số lượng đã xuất.")}
      confirmLabel={t("Đảo phiếu")}
      cancelLabel={t("Hủy")}
      busy={busy}
      error={error}
      onConfirm={reverse}
      onClose={() => setOpen(false)}
    >
      <div className="catalog-field">
        <label htmlFor="reversal-reason">{t("Lý do đảo phiếu")}</label>
        <textarea id="reversal-reason" className="catalog-input" rows={3} maxLength={1000} required ref={reasonInput}
          value={reason} onChange={(event) => { setReason(event.target.value); setError(""); }} />
      </div>
    </ConfirmDialog>
  </>;
}
