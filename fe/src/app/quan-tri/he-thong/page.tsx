"use client";

import "@/components/admin-b/sys.css";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { AdminShellB } from "@/components/admin-b/admin-shell";
import { useAdminRole, useIsDemo } from "@/components/admin-b/use-admin-role";
import { PageHeader } from "@/components/admin-b/page-header";
import { AdminModal } from "@/components/admin-b/modal";
import { ConfirmDialog } from "@/components/admin-b/confirm-dialog";
import { StatusBadge } from "@/components/admin-b/status-badge";
import { CardSkeleton, TableSkeleton } from "@/components/admin-b/skeleton";
import { Icon } from "@/components/admin-b/icons";
import { useToast } from "@/components/admin-b/toast";
import { useT } from "@/i18n/provider";
import type { TranslationKey, Translator } from "@/i18n/translate";
import { formatDateTime } from "@/lib/admin-format";
import { DEMO_READ_ONLY_TOOLTIP } from "@/lib/demo-guard";
import {
  canSubmitRestore,
  createManualBackup,
  deleteSystemBackup,
  fetchBackups,
  fetchBackupStatus,
  fetchRestoreStatus,
  fetchSystemHealth,
  formatBytes,
  formatLatency,
  formatUptime,
  RESTORE_CONFIRM_TEXT,
  RESTORE_PHASES,
  SystemRequestError,
  startDatabaseRestore,
  type BackupItem,
  type BackupKind,
  type RestoreLookup,
  type RestoreStatus,
  type ServiceHealth,
  type SystemHealth,
} from "@/lib/admin-system-client";

type SystemTab = "health" | "backups";

const KIND_LABEL: Record<BackupKind, string> = {
  MANUAL: "Thủ công",
  AUTO: "Tự động",
  PRE_RESTORE: "Trước khôi phục",
};

const KIND_TONE: Record<BackupKind, "blue" | "gray" | "violet"> = {
  MANUAL: "blue",
  AUTO: "gray",
  PRE_RESTORE: "violet",
};

const BACKUP_STATUS_LABEL = {
  RUNNING: "Đang chạy",
  COMPLETED: "Hoàn tất",
  FAILED: "Thất bại",
} as const;

const BACKUP_STATUS_TONE = {
  RUNNING: "blue",
  COMPLETED: "green",
  FAILED: "red",
} as const;

const SERVICE_LABEL: Record<string, string> = {
  postgresql: "PostgreSQL",
  ai_search: "Dịch vụ tìm kiếm AI",
  qdrant: "Qdrant Vector DB",
};

const INTEGRATION_LABEL: Record<string, string> = {
  email: "Email giao dịch",
  stripe: "Thanh toán Stripe",
  vnpay: "Thanh toán VNPay",
};

function meterTone(percent: number): string {
  if (percent >= 90) return "out";
  if (percent >= 75) return "low";
  return "ok";
}

const RESTORE_STORAGE = "fa-system-restore-operation";
const RESTORE_REQUEST_STORAGE = "fa-system-restore-request";
const BACKUP_JOB_STORAGE = "fa-system-backup-job";
const BACKUP_STORAGE = "fa-system-backup-request";
const SIGN_IN = "/dang-nhap?next=%2Fquan-tri%2Fhe-thong";

function pendingRestore(): Extract<RestoreLookup, { kind: "key" }> | null {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(RESTORE_REQUEST_STORAGE) ?? "null");
    if (typeof value === "object" && value !== null && "key" in value && "targetId" in value
        && typeof value.key === "string" && typeof value.targetId === "number") {
      const operationId = "operationId" in value && typeof value.operationId === "string" ? value.operationId : undefined;
      return { kind: "key", key: value.key, targetId: value.targetId, operationId };
    }
  } catch {
    return null;
  }
  return null;
}

function serviceDetail(service: ServiceHealth, t: Translator): string {
  switch (service.detailCode) {
    case "PROBE_OK": return t("Kiểm tra thành công");
    case "UNEXPECTED_PROBE": return t("Kết quả kiểm tra bất thường");
    case "UNREACHABLE": return t("Không kết nối được");
    case "HTTP_STATUS": return service.httpStatus === null ? "—" : `HTTP ${service.httpStatus}`;
    case "QDRANT_COLLECTION":
      return service.points == null ? service.collection ?? "—"
        : t("{0} ({1} điểm dữ liệu)", [service.collection ?? "", service.points]);
    case "UNHEALTHY_PAYLOAD": return t("Phản hồi kiểm tra báo lỗi");
    case "AI_UNREACHABLE": return t("Không truy cập được qua dịch vụ AI");
    default: return "—";
  }
}

const phaseLabels = {
  DRAINING: "Chờ các yêu cầu đang xử lý",
  PREFLIGHT: "Kiểm tra bản sao lưu",
  PRE_RESTORE_BACKUP: "Tạo bản sao lưu an toàn",
  RESTORING_DATABASE: "Khôi phục dữ liệu PostgreSQL",
  RECONCILING: "Đồng bộ quyền và kết nối",
} satisfies Record<(typeof RESTORE_PHASES)[number], TranslationKey>;

const restoreErrors = {
  DRAIN_FAILED: "Không thể tạm dừng hệ thống.",
  ARCHIVE_INCOMPATIBLE: "Bản sao lưu không tương thích với phiên bản cơ sở dữ liệu hiện tại.",
  ARCHIVE_INVALID: "Tệp sao lưu bị lỗi.",
  PAYMENTS_CHANGED: "Dữ liệu thanh toán đã thay đổi sau bản sao lưu.",
  SAFETY_BACKUP_FAILED: "Không tạo được bản sao lưu an toàn.",
  RESTORE_FAILED: "Khôi phục cơ sở dữ liệu thất bại.",
  RESTORE_TIMED_OUT: "Quá thời gian khôi phục. Hệ thống đang tạm dừng.",
  RECONCILIATION_FAILED: "Không đồng bộ được quyền hoặc kết nối.",
  AUDIT_FAILED: "Không ghi được nhật ký hệ thống.",
  RESTORE_INTERRUPTED: "Tác vụ khôi phục bị gián đoạn.",
  RESTORE_OUTCOME_UNKNOWN: "Chưa xác nhận được kết quả khôi phục. Hệ thống đang tạm dừng.",
  OPEN_PROVIDER_PAYMENTS: "Còn giao dịch thanh toán đang mở.",
  REFUNDS_UNRESOLVED: "Còn giao dịch hoàn tiền cần đối soát.",
  PROFILE_LINKS_CHANGED: "Liên kết hồ sơ tài khoản đã thay đổi.",
} satisfies Record<NonNullable<RestoreStatus["errorCode"]>, TranslationKey>;

function systemError(error: unknown, t: Translator, fallback: TranslationKey): string {
  if (error instanceof SystemRequestError) {
    if (error.status === 401) return t("Phiên đăng nhập đã hết hạn. Đăng nhập lại để tiếp tục.");
    if (error.code === "RESTORE_MAINTENANCE") return t("Hệ thống đang tạm dừng để khôi phục.");
    if (error.code === "RESTORE_DISABLED") return t("Không thể khôi phục");
    if (error.code === "AUDIT_FAILED") return t("Không ghi được nhật ký hệ thống.");
    if (error.code === "RESTORE_PASSWORD_INVALID") return t("Mật khẩu quản trị viên không đúng.");
    if (error.status === 409) return t("Hệ thống đang xử lý tác vụ sao lưu hoặc khôi phục.");
  }
  return t(fallback);
}

function restoreMessage(status: RestoreStatus, t: Translator): string {
  if (status.errorCode) return t(restoreErrors[status.errorCode]);
  if (status.phase === "COMPLETED") return t("Khôi phục cơ sở dữ liệu thành công.");
  return t(phaseLabels[status.phase]);
}

function requiresOfflineRecovery(status: RestoreStatus): boolean {
  return status.errorCode === "RESTORE_OUTCOME_UNKNOWN" || status.errorCode === "RESTORE_TIMED_OUT"
    || status.errorCode === "RECONCILIATION_FAILED" || (status.errorCode === "RESTORE_INTERRUPTED"
      && (status.phase === "RESTORING_DATABASE" || status.phase === "RECONCILING"));
}

function safetyBackupLabel(status: RestoreStatus, t: Translator): string {
  if (status.preRestoreBackupId === null) return "";
  const label = `${t("Bản an toàn")} #${status.preRestoreBackupId}`;
  return status.preRestoreFileName ? `${label} · ${status.preRestoreFileName}` : label;
}

function affectedOrders(status: RestoreStatus, t: Translator): string {
  if (status.paymentConflictCount === 0) return "";
  const ids = status.paymentOrderIds.map((id) => id === 0 ? t("Không rõ mã đơn") : `#${id}`);
  return t("Đơn hàng liên quan ({0}): {1}", [status.paymentConflictCount, ids.join(", ")]);
}

function backupError(code: string, t: Translator): string {
  switch (code) {
    case "ARCHIVE_MISSING": return t("Không tìm thấy tệp sao lưu.");
    case "AUDIT_FAILED": return t("Không ghi được nhật ký hệ thống.");
    case "BACKUP_INTERRUPTED": return t("Tác vụ sao lưu bị gián đoạn.");
    default: return t("Không tạo được bản sao lưu.");
  }
}

export default function AdminSystemPage() {
  const t = useT();
  const role = useAdminRole();
  const isDemo = useIsDemo();
  const toast = useToast();

  const [tab, setTab] = useState<SystemTab>("health");
  const resultRef = useRef<HTMLParagraphElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const modalAttempt = useRef(0);
  const requestKey = useRef<string | null>(null);
  const tabId = useId();
  const [health, setHealth] = useState<{ data: SystemHealth | null; loading: boolean; error: string }>({
    data: null,
    loading: true,
    error: "",
  });
  const [backups, setBackups] = useState<{ data: BackupItem[]; loading: boolean; error: string }>({
    data: [],
    loading: true,
    error: "",
  });
  const [restoreStatus, setRestoreStatus] = useState<RestoreStatus | null>(null);
  const [creatingBackup, setCreatingBackup] = useState(false);
  const [backupJobId, setBackupJobId] = useState<number | null>(null);
  const [backupPollError, setBackupPollError] = useState("");
  const [backupReauthenticate, setBackupReauthenticate] = useState(false);
  const [restoreLookup, setRestoreLookup] = useState<RestoreLookup | null>(null);
  const modalRequestKey = useRef<string | null>(null);
  const [backupListNeedsSignIn, setBackupListNeedsSignIn] = useState(false);
  const [modalOperationId, setModalOperationId] = useState<string | null>(null);
  const [restorePollError, setRestorePollError] = useState("");
  const [reauthenticate, setReauthenticate] = useState(false);

  const [restoreTarget, setRestoreTarget] = useState<BackupItem | null>(null);
  const [restorePassword, setRestorePassword] = useState("");
  const [restoreConfirm, setRestoreConfirm] = useState("");
  const [restoreSubmitting, setRestoreSubmitting] = useState(false);
  const [restoreError, setRestoreError] = useState("");

  const [deleteTarget, setDeleteTarget] = useState<BackupItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const isAdmin = role === "SYSTEM_ADMIN";

  const loadHealth = useCallback(async (signal?: AbortSignal, silent = false) => {
    if (!silent) {
      setHealth((prev) => ({ ...prev, loading: true, error: "" }));
    }
    try {
      const data = await fetchSystemHealth(signal);
      if (!signal?.aborted) {
        setHealth({ data, loading: false, error: "" });
      }
    } catch (err) {
      if (!signal?.aborted) {
        setHealth((prev) => ({
          data: prev.data,
          loading: false,
          error: systemError(err, t, "Không tải được tình trạng hệ thống."),
        }));
      }
    }
  }, [t]);

  const loadBackups = useCallback(async (signal?: AbortSignal, silent = false) => {
    if (!silent) {
      setBackups((prev) => ({ ...prev, loading: true, error: "" }));
    }
    try {
      const list = await fetchBackups(signal);
      if (!signal?.aborted) {
        setBackups({ data: list, loading: false, error: "" });
        setBackupListNeedsSignIn(false);
      }
    } catch (err) {
      if (!signal?.aborted) {
        setBackupListNeedsSignIn(err instanceof SystemRequestError && err.status === 401);
        setBackups((prev) => ({
          data: prev.data,
          loading: false,
          error: systemError(err, t, "Không tải được danh sách sao lưu."),
        }));
      }
    }
  }, [t]);

  useEffect(() => {
    if (!isAdmin || tab !== "health") return;
    const controller = new AbortController();
    void loadHealth(controller.signal, Boolean(health.data));
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadHealth(undefined, true);
      }
    }, 15000);
    return () => {
      controller.abort();
      window.clearInterval(interval);
    };
  }, [isAdmin, tab, loadHealth]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!isAdmin || tab !== "backups") return;
    const controller = new AbortController();
    void loadBackups(controller.signal, backups.data.length > 0);
    return () => controller.abort();
  }, [isAdmin, tab, loadBackups]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (isDemo) return;
    const timer = window.setTimeout(() => {
      const pending = pendingRestore();
      const operationId = sessionStorage.getItem(RESTORE_STORAGE);
      const lookup = pending ?? (isAdmin && operationId ? { kind: "legacy", operationId } as const : null);
      const savedBackup = isAdmin ? Number(sessionStorage.getItem(BACKUP_JOB_STORAGE)) : 0;
      if (lookup) setRestoreLookup(lookup);
      if (Number.isSafeInteger(savedBackup) && savedBackup > 0) setBackupJobId(savedBackup);
      if (lookup || savedBackup > 0) setTab("backups");
    }, 0);
    return () => window.clearTimeout(timer);
  }, [isAdmin, isDemo]);

  const restoreRunning = restoreLookup !== null || (restoreStatus !== null && requiresOfflineRecovery(restoreStatus));
  const backupBusy = creatingBackup || backupJobId !== null;

  useEffect(() => {
    if (isDemo || !restoreLookup || (restoreLookup.kind === "legacy" && !isAdmin)) return;
    const controller = new AbortController();
    let timer: number;
    let missingReads = 0;
    async function poll(lookup: RestoreLookup) {
      try {
        const next = await fetchRestoreStatus(lookup, controller.signal);
        if (controller.signal.aborted) return;
        const matching = (!lookup.operationId || next.operationId === lookup.operationId)
          && (lookup.kind !== "key" || next.targetBackupId === lookup.targetId);
        if (!matching) throw new Error("Unexpected restore operation");
        setRestorePollError("");
        setRestoreStatus(next);
        if (lookup.kind === "key" && modalRequestKey.current === lookup.key) {
          setModalOperationId(next.operationId);
          setRestorePassword("");
          setRestoreConfirm("");
        }
        if (next.state !== "RUNNING") {
          setRestoreLookup(null);
          sessionStorage.removeItem(RESTORE_STORAGE);
          if (!requiresOfflineRecovery(next)) sessionStorage.removeItem(RESTORE_REQUEST_STORAGE);
          if (isAdmin) void loadBackups(undefined, true);
          return;
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        setRestorePollError(systemError(error, t, "Không tải được trạng thái khôi phục."));
        if (error instanceof SystemRequestError && error.status === 401) {
          setReauthenticate(true);
          return;
        }
        if (error instanceof SystemRequestError && error.status === 404) {
          missingReads += 1;
          if (lookup.kind === "legacy" || lookup.operationId || missingReads >= 3) {
            setRestoreLookup(null);
            return;
          }
        }
      }
      timer = window.setTimeout(() => void poll(lookup), 1500);
    }
    void poll(restoreLookup);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [isAdmin, isDemo, restoreLookup, loadBackups, t]);

  useEffect(() => {
    if (!isAdmin || isDemo || backupJobId === null) return;
    const controller = new AbortController();
    let timer: number;
    async function poll(id: number) {
      try {
        const item = await fetchBackupStatus(id, controller.signal);
        if (controller.signal.aborted) return;
        if (item.id !== id) throw new Error("Unexpected backup job");
        setBackupPollError("");
        setBackups((prev) => ({ ...prev, data: [item, ...prev.data.filter((row) => row.id !== id)] }));
        if (item.status !== "RUNNING") {
          setBackupJobId(null);
          sessionStorage.removeItem(BACKUP_STORAGE);
          sessionStorage.removeItem(BACKUP_JOB_STORAGE);
          requestKey.current = null;
          if (item.status === "COMPLETED") toast.success(t("Đã tạo bản sao lưu {0}.", [item.fileName]));
          else toast.error(backupError(item.errorSummary ?? "", t));
          void loadBackups(undefined, true);
          return;
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error instanceof SystemRequestError && error.status === 404) {
          setBackupPollError("");
          setBackupReauthenticate(false);
          setBackupJobId(null);
          sessionStorage.removeItem(BACKUP_STORAGE);
          sessionStorage.removeItem(BACKUP_JOB_STORAGE);
          requestKey.current = null;
          void loadBackups(undefined, true);
          return;
        }
        setBackupPollError(systemError(error, t, "Không tải được danh sách sao lưu."));
        if (error instanceof SystemRequestError && error.status === 401) {
          setBackupReauthenticate(true);
          return;
        }
      }
      timer = window.setTimeout(() => void poll(id), 2000);
    }
    void poll(backupJobId);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [isAdmin, isDemo, backupJobId, loadBackups, t, toast]);

  async function handleCreateBackup() {
    if (backupBusy || isDemo || restoreRunning) return;
    const key = requestKey.current ?? sessionStorage.getItem(BACKUP_STORAGE) ?? crypto.randomUUID();
    requestKey.current = key;
    sessionStorage.setItem(BACKUP_STORAGE, key);
    setCreatingBackup(true);
    setBackupPollError("");
    try {
      const accepted = await createManualBackup(key);
      sessionStorage.setItem(BACKUP_JOB_STORAGE, String(accepted.id));
      setBackupJobId(accepted.id);
      setBackups((prev) => ({
        ...prev, data: [accepted, ...prev.data.filter((item) => item.id !== accepted.id)],
      }));
    } catch (error) {
      setBackupPollError(systemError(error, t, "Không tạo được bản sao lưu."));
    } finally {
      setCreatingBackup(false);
    }
  }

  function resetRestoreForm() {
    modalRequestKey.current = null;
    setModalOperationId(null);
    setRestorePassword("");
    setRestoreConfirm("");
    setRestoreError("");
  }

  function openRestoreDialog(item: BackupItem) {
    modalAttempt.current += 1;
    resetRestoreForm();
    setRestoreTarget(item);
  }

  function closeRestoreDialog() {
    modalAttempt.current += 1;
    resetRestoreForm();
    setRestoreTarget(null);
  }

  async function handleRestoreSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!restoreTarget || restoreSubmitting || restoreRunning || isDemo) return;
    const attempt = modalAttempt.current;
    const pending = pendingRestore();
    const key = pending?.targetId === restoreTarget.id ? pending.key : crypto.randomUUID();
    const lookup = { kind: "key", key, targetId: restoreTarget.id } satisfies RestoreLookup;
    modalRequestKey.current = key;
    sessionStorage.setItem(RESTORE_REQUEST_STORAGE, JSON.stringify(lookup));
    setRestoreSubmitting(true);
    setRestoreError("");
    try {
      const started = await startDatabaseRestore(restoreTarget.id, restorePassword, restoreConfirm, key);
      setReauthenticate(false);
      setRestorePollError("");
      setRestoreStatus(started);
      const accepted = { ...lookup, operationId: started.operationId };
      sessionStorage.setItem(RESTORE_REQUEST_STORAGE, JSON.stringify(accepted));
      setRestoreLookup(accepted);
      if (attempt === modalAttempt.current) {
        setModalOperationId(started.operationId);
        setRestorePassword("");
        setRestoreConfirm("");
      }
    } catch (error) {
      if (!(error instanceof SystemRequestError) || error.status >= 500) {
        setRestoreLookup(lookup);
      } else if (pending?.key !== key) {
        sessionStorage.removeItem(RESTORE_REQUEST_STORAGE);
      }
      if (attempt === modalAttempt.current) {
        setRestoreError(systemError(error, t, "Không thể bắt đầu khôi phục cơ sở dữ liệu."));
      }
    } finally {
      setRestoreSubmitting(false);
    }
  }

  async function handleDeleteConfirm() {
    if (!deleteTarget || deleting || isDemo) return;
    setDeleting(true);
    setDeleteError("");
    try {
      await deleteSystemBackup(deleteTarget.id);
      toast.success(t("Đã xóa bản sao lưu {0}.", [deleteTarget.fileName]));
      setDeleteTarget(null);
      await loadBackups(undefined, true);
    } catch (err) {
      setDeleteError(systemError(err, t, "Không xóa được bản sao lưu."));
    } finally {
      setDeleting(false);
    }
  }

  const modalStatus = restoreTarget && restoreStatus?.operationId === modalOperationId ? restoreStatus : null;
  const modalState = modalStatus?.state;

  useEffect(() => {
    if (modalState) resultRef.current?.focus({ preventScroll: true });
    else if (restoreTarget) passwordRef.current?.focus({ preventScroll: true });
  }, [modalState, restoreTarget]);

  function switchTab(event: React.KeyboardEvent<HTMLDivElement>) {
    const directions = ["ArrowLeft", "ArrowRight", "Home", "End"];
    if (!directions.includes(event.key)) return;
    event.preventDefault();
    const next = event.key === "Home" || (event.key !== "End" && tab === "backups") ? "health" : "backups";
    setTab(next);
    document.getElementById(`${tabId}-tab-${next}`)?.focus();
  }

  const pollFeedback = restorePollError ? (
    <p className="sys-poll-error" role="alert">
      {restorePollError} {reauthenticate ? <a href={SIGN_IN}>{t("Đăng nhập")}</a> : null}
    </p>
  ) : null;

  const cpuPercent = health.data?.host.cpuLoadPercent ?? -1;

  if (!isAdmin) {
    return (
      <div className="sys-wrap">
        <h1>{t("Tình trạng & sao lưu")}</h1>
        {restoreStatus ? (
          <div className="sys-restore-banner" role="status" aria-atomic="true">
            <div className="sys-restore-banner-info">
              <strong>{restoreMessage(restoreStatus, t)}</strong>
              {safetyBackupLabel(restoreStatus, t) ? <small>{safetyBackupLabel(restoreStatus, t)}</small> : null}
              {restoreStatus.paymentConflictCount > 0 ? <small>{affectedOrders(restoreStatus, t)}</small> : null}
            </div>
          </div>
        ) : null}
        {pollFeedback}
        <p><a className="primary" href={SIGN_IN}>{t("Đăng nhập")}</a></p>
      </div>
    );
  }

  return (
    <AdminShellB active="system" title={t("Tình trạng & sao lưu")}>
      <div className="sys-wrap">
        <PageHeader
          title={t("Tình trạng & sao lưu")}
          actions={
            tab === "health" ? (
              <>
                <span className="sys-refresh-note">{t("Tự làm mới mỗi 15 giây")}</span>
                <button
                  type="button"
                  className="secondary"
                  disabled={health.loading}
                  onClick={() => void loadHealth(undefined, false)}
                >
                  <Icon name="refresh-cw" size={16} />
                  <span>{t("Làm mới")}</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="secondary"
                  disabled={backups.loading}
                  onClick={() => void loadBackups(undefined, false)}
                >
                  <Icon name="refresh-cw" size={16} />
                  <span>{t("Làm mới")}</span>
                </button>
                <button
                  type="button"
                  className="primary"
                  data-demo-write="true"
                  disabled={backupBusy || restoreRunning || isDemo}
                  title={isDemo ? DEMO_READ_ONLY_TOOLTIP : undefined}
                  data-demo-tooltip={isDemo ? DEMO_READ_ONLY_TOOLTIP : undefined}
                  aria-busy={backupBusy}
                  onClick={() => void handleCreateBackup()}
                >
                  {backupBusy ? t("Đang sao lưu…") : t("Tạo bản sao lưu")}
                </button>
              </>
            )
          }
        />

        <div className="l3-tabs" role="tablist" aria-label={t("Quản trị hệ thống")} onKeyDown={switchTab}>
          <button
            type="button"
            role="tab"
            id={`${tabId}-tab-health`}
            aria-selected={tab === "health"}
            aria-controls={`${tabId}-panel-health`}
            tabIndex={tab === "health" ? 0 : -1}
            onClick={() => setTab("health")}
          >
            {t("Tình trạng")}
          </button>
          <button
            type="button"
            role="tab"
            id={`${tabId}-tab-backups`}
            aria-selected={tab === "backups"}
            aria-controls={`${tabId}-panel-backups`}
            tabIndex={tab === "backups" ? 0 : -1}
            onClick={() => setTab("backups")}
          >
            {t("Sao lưu & khôi phục")}
          </button>
        </div>

        <section id={`${tabId}-panel-health`} role="tabpanel" aria-labelledby={`${tabId}-tab-health`} tabIndex={0} hidden={tab !== "health"} className="sys-wrap">
            {health.error && !health.data ? (
              <div className="catalog-error" role="alert">
                <p>{health.error}</p>
                <button type="button" className="secondary btn-sm" onClick={() => void loadHealth()}>
                  {t("Thử lại")}
                </button>
              </div>
            ) : null}

            {health.loading && !health.data ? (
              <>
                <div className="sys-metrics">
                  <CardSkeleton height={116} />
                  <CardSkeleton height={116} />
                  <CardSkeleton height={116} />
                  <CardSkeleton height={116} />
                </div>
                <TableSkeleton rows={4} columns={4} />
              </>
            ) : health.data ? (
              <>
                {health.error ? (
                  <p className="catalog-error" role="alert">{health.error}</p>
                ) : null}
                <div className="sys-metrics">
                  <div className="sys-card">
                    <div className="sys-card-head">
                      <span>{t("CPU máy chủ")}</span>
                      <Icon name="cpu" size={16} />
                    </div>
                    <strong className="sys-metric-val">
                      {cpuPercent >= 0 ? `${cpuPercent.toFixed(1)}%` : "—"}
                    </strong>
                    <div className="sys-meter" aria-hidden="true" style={{ visibility: cpuPercent < 0 ? "hidden" : undefined }}>
                      {cpuPercent >= 0 ? (
                        <span className={meterTone(cpuPercent)} style={{ width: `${Math.min(100, cpuPercent)}%` }} />
                      ) : null}
                    </div>
                    <span className="sys-metric-sub">
                      {t("{0} nhân · Load {1}", [
                        health.data.host.availableProcessors,
                        health.data.host.systemLoadAverage >= 0 ? health.data.host.systemLoadAverage.toFixed(2) : "—",
                      ])}
                    </span>
                  </div>

                  <div className="sys-card">
                    <div className="sys-card-head">
                      <span>{t("RAM máy chủ")}</span>
                      <Icon name="server" size={16} />
                    </div>
                    <strong className="sys-metric-val">{health.data.host.ramUsedPercent.toFixed(1)}%</strong>
                    <div className="sys-meter" aria-hidden="true">
                      <span
                        className={meterTone(health.data.host.ramUsedPercent)}
                        style={{ width: `${Math.min(100, Math.max(0, health.data.host.ramUsedPercent))}%` }}
                      />
                    </div>
                    <span className="sys-metric-sub">
                      {formatBytes(health.data.host.ramUsedBytes)} / {formatBytes(health.data.host.ramTotalBytes)}
                    </span>
                  </div>

                  <div className="sys-card">
                    <div className="sys-card-head">
                      <span>JVM Heap</span>
                      <Icon name="zap" size={16} />
                    </div>
                    <strong className="sys-metric-val">{health.data.jvm.heapUsedPercent.toFixed(1)}%</strong>
                    <div className="sys-meter" aria-hidden="true">
                      <span
                        className={meterTone(health.data.jvm.heapUsedPercent)}
                        style={{ width: `${Math.min(100, Math.max(0, health.data.jvm.heapUsedPercent))}%` }}
                      />
                    </div>
                    <span className="sys-metric-sub">
                      {formatBytes(health.data.jvm.heapUsedBytes)} / {formatBytes(health.data.jvm.heapMaxBytes)}
                    </span>
                  </div>

                  <div className="sys-card">
                    <div className="sys-card-head">
                      <span>{t("Dung lượng đĩa")}</span>
                      <Icon name="hard-drive" size={16} />
                    </div>
                    <div className="sys-disk-list">
                      {health.data.host.disks.map((disk) => (
                        <div className="sys-disk-item" key={disk.key}>
                          <div className="sys-disk-row">
                            <strong>{t.text(disk.label)}</strong>
                            <span>{disk.usedPercent.toFixed(1)}%</span>
                          </div>
                          <div className="sys-meter" aria-hidden="true">
                            <span
                              className={meterTone(disk.usedPercent)}
                              style={{ width: `${Math.min(100, Math.max(0, disk.usedPercent))}%` }}
                            />
                          </div>
                          <span className="sys-metric-sub">
                            {formatBytes(disk.usedBytes)} / {formatBytes(disk.totalBytes)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="sys-panels">
                  <div className="sys-panel">
                    <div className="sys-panel-head">
                      <h2>{t("Dịch vụ phụ thuộc")}</h2>
                      <span className="meta">{formatDateTime(health.data.checkedAt)}</span>
                    </div>
                    <div className="sys-table-wrap">
                      <table role="table" className="sys-table sys-services-table">
                        <thead role="rowgroup">
                          <tr role="row">
                            <th role="columnheader" scope="col" id={`${tabId}-services-name`}>{t("Dịch vụ")}</th>
                            <th role="columnheader" scope="col" id={`${tabId}-services-status`}>{t("Trạng thái")}</th>
                            <th role="columnheader" scope="col" id={`${tabId}-services-latency`} className="num">{t("Độ trễ")}</th>
                            <th role="columnheader" scope="col" id={`${tabId}-services-detail`}>{t("Chi tiết")}</th>
                          </tr>
                        </thead>
                        <tbody role="rowgroup">
                          {health.data.services.map((svc) => (
                            <tr role="row" key={svc.name}>
                              <td role="cell" headers={`${tabId}-services-name`} className="sys-svc-name"><strong>{t.text(SERVICE_LABEL[svc.name] ?? svc.name)}</strong></td>
                              <td role="cell" headers={`${tabId}-services-status`} className="sys-svc-status nowrap">
                                <StatusBadge
                                  status={svc.status === "UP" ? "ACTIVE" : "LOCKED"}
                                  tone={svc.status === "UP" ? "green" : "red"}
                                  label={svc.status === "UP" ? t("Hoạt động") : t("Ngừng hoạt động")}
                                />
                              </td>
                              <td role="cell" headers={`${tabId}-services-latency`} className="num sys-svc-latency nowrap">{formatLatency(svc.latencyMs)}</td>
                              <td role="cell" headers={`${tabId}-services-detail`} className="meta sys-svc-detail">{serviceDetail(svc, t)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="sys-stack">
                    <div className="sys-panel">
                      <div className="sys-panel-head">
                        <h2>{t("Thông tin ứng dụng")}</h2>
                      </div>
                      <dl className="sys-dl">
                        <div className="sys-dl-row">
                          <dt>{t("Phiên bản")}</dt>
                          <dd>{health.data.app.version || "—"}</dd>
                        </div>
                        {health.data.app.buildTime ? (
                          <div className="sys-dl-row">
                            <dt>{t("Thời điểm build")}</dt>
                            <dd>{formatDateTime(health.data.app.buildTime)}</dd>
                          </div>
                        ) : null}
                        <div className="sys-dl-row">
                          <dt>Flyway</dt>
                          <dd>{health.data.app.flywayVersion ? `V${health.data.app.flywayVersion}` : "—"}</dd>
                        </div>
                        <div className="sys-dl-row">
                          <dt>{t("Thời gian chạy")}</dt>
                          <dd>{formatUptime(health.data.jvm.uptimeSeconds)}</dd>
                        </div>
                        <div className="sys-dl-row">
                          <dt>Java</dt>
                          <dd>{health.data.jvm.javaVersion || "—"}</dd>
                        </div>
                      </dl>
                    </div>

                    <div className="sys-panel">
                      <div className="sys-panel-head">
                        <h2>{t("Cấu hình tích hợp")}</h2>
                      </div>
                      <div className="sys-integrations">
                        {health.data.integrations.map((item) => (
                          <div className="sys-int-row" key={item.name}>
                            <div className="sys-int-name">
                              <strong>{t.text(INTEGRATION_LABEL[item.name] ?? item.provider)}</strong>
                              <small>{item.provider} · {item.mode}</small>
                            </div>
                            <StatusBadge
                              status={item.configured ? "ENABLED" : "DISABLED"}
                              tone={item.configured ? "green" : "gray"}
                              label={item.configured ? t("Đã cấu hình") : t("Chưa cấu hình")}
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </>
            ) : null}
          </section>
          <section id={`${tabId}-panel-backups`} role="tabpanel" aria-labelledby={`${tabId}-tab-backups`} tabIndex={0} hidden={tab !== "backups"} className="sys-wrap">
            {!modalStatus ? pollFeedback : null}
            {backupPollError ? (
              <p className="sys-poll-error" role="alert">
                {backupPollError} {backupReauthenticate ? <a href={SIGN_IN}>{t("Đăng nhập")}</a> : null}
              </p>
            ) : null}
            {backupListNeedsSignIn ? <p><a href={SIGN_IN}>{t("Đăng nhập")}</a></p> : null}
            {restoreStatus ? (
              <div
                className={`sys-restore-banner ${restoreStatus.state.toLowerCase()}`}
                role={restoreStatus.state === "FAILED" ? "alert" : "status"}
              >
                <div className="sys-restore-banner-info">
                  <strong>
                    {restoreStatus.state === "RUNNING"
                      ? t("Đang khôi phục: {0}", [restoreStatus.targetFileName ?? ""])
                      : restoreStatus.state === "COMPLETED"
                        ? t("Đã khôi phục: {0}", [restoreStatus.targetFileName ?? ""])
                        : t("Khôi phục thất bại: {0}", [restoreStatus.targetFileName ?? ""])}
                  </strong>
                  <small>
                    {restoreMessage(restoreStatus, t)}
                  </small>
                  {safetyBackupLabel(restoreStatus, t) ? <small>{safetyBackupLabel(restoreStatus, t)}</small> : null}
                  {restoreStatus.paymentConflictCount > 0 ? <small>{affectedOrders(restoreStatus, t)}</small> : null}
                </div>
                <StatusBadge
                  status={restoreStatus.state}
                  tone={restoreStatus.state === "COMPLETED" ? "green" : restoreStatus.state === "FAILED" ? "red" : "blue"}
                  label={
                    restoreStatus.state === "RUNNING"
                      ? t("Đang chạy")
                      : restoreStatus.state === "COMPLETED"
                        ? t("Hoàn tất")
                        : t("Thất bại")
                  }
                />
              </div>
            ) : null}

            {backups.error ? (
              <div className="catalog-error" role="alert">
                <p>{backups.error}</p>
                <button type="button" className="secondary btn-sm" onClick={() => void loadBackups()}>
                  {t("Thử lại")}
                </button>
              </div>
            ) : null}

            {backups.loading && backups.data.length === 0 ? (
              <TableSkeleton rows={5} columns={7} />
            ) : (
              <div className="sys-panel">
                <div className="sys-table-wrap">
                  <table role="table" className="sys-table sys-backups-table">
                    <thead role="rowgroup">
                      <tr role="row">
                        <th role="columnheader" scope="col" id={`${tabId}-backups-file`}>{t("Tệp sao lưu")}</th>
                        <th role="columnheader" scope="col" id={`${tabId}-backups-kind`}>{t("Loại")}</th>
                        <th role="columnheader" scope="col" id={`${tabId}-backups-status`}>{t("Trạng thái")}</th>
                        <th role="columnheader" scope="col" id={`${tabId}-backups-size`} className="num">{t("Dung lượng")}</th>
                        <th role="columnheader" scope="col" id={`${tabId}-backups-by`}>{t("Người tạo")}</th>
                        <th role="columnheader" scope="col" id={`${tabId}-backups-time`}>{t("Thời gian")}</th>
                        <th role="columnheader" scope="col" id={`${tabId}-backups-actions`} className="actions-col">{t("Thao tác")}</th>
                      </tr>
                    </thead>
                    <tbody role="rowgroup">
                      {backups.data.length === 0 ? (
                        <tr role="row">
                          <td role="cell" colSpan={7} className="sys-empty sys-bk-empty">
                            {t("Chưa có bản sao lưu nào.")}
                          </td>
                        </tr>
                      ) : (
                        backups.data.map((item) => (
                          <tr role="row" key={item.id}>
                            <td role="cell" headers={`${tabId}-backups-file`} className="sys-bk-file">
                              <span className="sys-file">{item.fileName}</span>
                              {item.errorSummary ? <span className="sys-err">{backupError(item.errorSummary, t)}</span> : null}
                            </td>
                            <td role="cell" headers={`${tabId}-backups-kind`} className="sys-bk-kind nowrap">
                              <StatusBadge
                                status={item.kind}
                                tone={KIND_TONE[item.kind]}
                                label={t.text(KIND_LABEL[item.kind])}
                              />
                            </td>
                            <td role="cell" headers={`${tabId}-backups-status`} className="sys-bk-status nowrap">
                              <StatusBadge
                                status={item.status}
                                tone={BACKUP_STATUS_TONE[item.status]}
                                label={t.text(BACKUP_STATUS_LABEL[item.status])}
                              />
                            </td>
                            <td role="cell" headers={`${tabId}-backups-size`} className="num sys-bk-size nowrap">{formatBytes(item.sizeBytes)}</td>
                            <td role="cell" headers={`${tabId}-backups-by`} className="sys-bk-by nowrap">{item.createdBy === "SYSTEM" ? t("Hệ thống") : item.createdBy ?? "—"}</td>
                            <td role="cell" headers={`${tabId}-backups-time`} className="sys-bk-time nowrap">{formatDateTime(item.createdAt)}</td>
                            <td role="cell" headers={`${tabId}-backups-actions`} className="sys-bk-actions nowrap">
                              <div className="sys-actions">
                                {isDemo || item.status !== "COMPLETED" ? (
                                  <button
                                    type="button"
                                    className="secondary btn-sm"
                                    disabled
                                    title={isDemo ? DEMO_READ_ONLY_TOOLTIP : undefined}
                                    data-demo-tooltip={isDemo ? DEMO_READ_ONLY_TOOLTIP : undefined}
                                  >
                                    <Icon name="download" size={14} />
                                    <span>{t("Tải xuống")}</span>
                                  </button>
                                ) : (
                                  <a
                                    className="secondary btn-sm"
                                    href={`/api/admin/system/backups/${item.id}/download`}
                                    download={item.fileName}
                                  >
                                    <Icon name="download" size={14} />
                                    <span>{t("Tải xuống")}</span>
                                  </a>
                                )}
                                <button
                                  type="button"
                                  className="secondary btn-sm"
                                  data-demo-write="true"
                                  disabled={isDemo || !item.restorable || restoreRunning || restoreSubmitting || backupBusy}
                                  title={isDemo ? DEMO_READ_ONLY_TOOLTIP : undefined}
                                  data-demo-tooltip={isDemo ? DEMO_READ_ONLY_TOOLTIP : undefined}
                                  onClick={() => openRestoreDialog(item)}
                                >
                                  <Icon name="rotate-ccw" size={14} />
                                  <span>{item.restorable || isDemo ? t("Khôi phục dữ liệu") : t("Không thể khôi phục")}</span>
                                </button>
                                <button
                                  type="button"
                                  className="danger btn-sm"
                                  data-demo-write="true"
                                  disabled={isDemo || !item.deletable || restoreRunning || backupBusy}
                                  title={
                                    isDemo
                                      ? DEMO_READ_ONLY_TOOLTIP
                                      : !item.deletable
                                        ? t("Không thể xóa bản sao lưu an toàn trước khôi phục gần nhất.")
                                        : undefined
                                  }
                                  data-demo-tooltip={isDemo ? DEMO_READ_ONLY_TOOLTIP : undefined}
                                  onClick={() => {
                                    setDeleteError("");
                                    setDeleteTarget(item);
                                  }}
                                >
                                  {t("Xóa")}
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
      </div>

      <AdminModal
        open={restoreTarget !== null}
        title={t("Khôi phục cơ sở dữ liệu")}
        description={restoreTarget ? restoreTarget.fileName : undefined}
        size="md"
        onClose={closeRestoreDialog}
        closeLabel={t("Đóng")}
        footer={
          modalStatus ? (
            <>
              <button type="button" className="secondary" onClick={closeRestoreDialog}>{t("Đóng")}</button>
              {modalStatus.state === "FAILED" && !requiresOfflineRecovery(modalStatus) ? (
                <button type="button" className="primary" onClick={resetRestoreForm}>{t("Thử lại")}</button>
              ) : null}
            </>
          ) : (
            <>
              <button type="button" className="secondary" onClick={closeRestoreDialog}>{t("Hủy")}</button>
              <button
                type="submit"
                form="sys-restore-form"
                className="danger solid"
                data-demo-write="true"
                disabled={isDemo || !canSubmitRestore(restorePassword, restoreConfirm, restoreSubmitting || restoreRunning)}
                aria-busy={restoreSubmitting}
              >
                {restoreSubmitting ? t("Đang khởi chạy…") : t("Xác nhận khôi phục")}
              </button>
            </>
          )
        }
      >
        {restoreTarget ? (
          modalStatus ? (
            <div>
              <p className="adm-modal-text" role="status" aria-atomic="true" ref={resultRef} tabIndex={-1}>
                {restoreMessage(modalStatus, t)}
              </p>
              {safetyBackupLabel(modalStatus, t) ? <p className="adm-modal-text">{safetyBackupLabel(modalStatus, t)}</p> : null}
              {modalStatus.paymentConflictCount > 0 ? (
                <p className="adm-modal-text">
                  {affectedOrders(modalStatus, t)}
                </p>
              ) : null}
              {pollFeedback}
              <ul className="sys-steps">
                {RESTORE_PHASES.map((phase, index) => {
                  const current = RESTORE_PHASES.findIndex((value) => value === modalStatus.phase);
                  const done = modalStatus.state === "COMPLETED" || index < current;
                  const active = index === current;
                  const failed = active && modalStatus.state === "FAILED";
                  return (
                    <li key={phase} className={`sys-step${done ? " done" : active ? " active" : ""}`}>
                      <span>{t(phaseLabels[phase])}</span>
                      <StatusBadge
                        tone={done ? "green" : failed ? "red" : active ? "blue" : "gray"}
                        status={modalStatus.state}
                        label={done ? t("Hoàn tất") : failed ? t("Thất bại") : active ? t("Đang chạy") : t("Chờ")}
                      />
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : (
            <>
              <div className="sys-warn" role="alert">
                {t("Khôi phục sẽ thay thế dữ liệu nghiệp vụ. Hệ thống sẽ tạo bản sao lưu an toàn và yêu cầu đăng nhập lại.")}
              </div>
              <form id="sys-restore-form" className="sys-form" onSubmit={(e) => void handleRestoreSubmit(e)}>
                <label>
                  <span>{t("Mật khẩu quản trị viên")}</span>
                  <input
                    type="password"
                    ref={passwordRef}
                    autoComplete="current-password"
                    value={restorePassword}
                    onChange={(e) => setRestorePassword(e.target.value)}
                    disabled={restoreSubmitting}
                    required
                  />
                </label>
                <label>
                  <span>{t("Nhập {0} để xác nhận", [RESTORE_CONFIRM_TEXT])}</span>
                  <input
                    type="text"
                    value={restoreConfirm}
                    onChange={(e) => setRestoreConfirm(e.target.value)}
                    placeholder={RESTORE_CONFIRM_TEXT}
                    disabled={restoreSubmitting}
                    required
                  />
                </label>
                {restoreError ? <p className="catalog-error" role="alert">{restoreError}</p> : null}
              </form>
            </>
          )
        ) : null}
      </AdminModal>

      <ConfirmDialog
        open={deleteTarget !== null}
        title={t("Xóa bản sao lưu?")}
        message={deleteTarget ? deleteTarget.fileName : undefined}
        confirmLabel={t("Xóa")}
        cancelLabel={t("Hủy")}
        tone="danger"
        busy={deleting}
        error={deleteError}
        onConfirm={() => void handleDeleteConfirm()}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
      />
    </AdminShellB>
  );
}
