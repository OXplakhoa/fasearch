export const RESTORE_CONFIRM_TEXT = "RESTORE";

export type DiskMetrics = {
  key: string;
  label: string;
  usedBytes: number;
  totalBytes: number;
  freeBytes: number;
  usedPercent: number;
};

export type HostMetrics = {
  cpuLoadPercent: number;
  systemLoadAverage: number;
  availableProcessors: number;
  ramUsedBytes: number;
  ramTotalBytes: number;
  ramUsedPercent: number;
  disks: DiskMetrics[];
};

export type JvmMetrics = {
  heapUsedBytes: number;
  heapCommittedBytes: number;
  heapMaxBytes: number;
  heapUsedPercent: number;
  uptimeSeconds: number;
  javaVersion: string;
};

export type AppInfo = {
  version: string;
  buildTime: string;
  flywayVersion: string;
};

export type ServiceHealth = {
  name: string;
  status: "UP" | "DOWN";
  latencyMs: number;
  detailCode: "PROBE_OK" | "UNEXPECTED_PROBE" | "UNREACHABLE" | "HTTP_STATUS" | "QDRANT_COLLECTION"
    | "UNHEALTHY_PAYLOAD" | "AI_UNREACHABLE";
  httpStatus: number | null;
  collection: string | null;
  points: number | null;
};

export type IntegrationStatus = {
  name: string;
  provider: string;
  configured: boolean;
  mode: string;
};

export type SystemHealth = {
  checkedAt: string;
  host: HostMetrics;
  jvm: JvmMetrics;
  app: AppInfo;
  services: ServiceHealth[];
  integrations: IntegrationStatus[];
};

export type BackupKind = "MANUAL" | "AUTO" | "PRE_RESTORE";
export type BackupStatus = "RUNNING" | "COMPLETED" | "FAILED";

export type BackupItem = {
  id: number;
  fileName: string;
  createdAt: string;
  completedAt: string | null;
  sizeBytes: number;
  createdBy: string | null;
  kind: BackupKind;
  status: BackupStatus;
  errorSummary: string | null;
  deletable: boolean;
  restorable: boolean;
};

export const RESTORE_PHASES = ["DRAINING", "PREFLIGHT", "PRE_RESTORE_BACKUP", "RESTORING_DATABASE", "RECONCILING"] as const;

export type RestoreStatus = {
  state: "RUNNING" | "COMPLETED" | "FAILED";
  operationId: string;
  targetBackupId: number;
  targetFileName: string;
  preRestoreBackupId: number | null;
  preRestoreFileName: string | null;
  phase: (typeof RESTORE_PHASES)[number] | "COMPLETED";
  startedAt: string;
  finishedAt: string | null;
  errorCode: "DRAIN_FAILED" | "ARCHIVE_INCOMPATIBLE" | "ARCHIVE_INVALID" | "PAYMENTS_CHANGED"
    | "SAFETY_BACKUP_FAILED" | "RESTORE_FAILED" | "RESTORE_TIMED_OUT" | "RECONCILIATION_FAILED" | "AUDIT_FAILED"
    | "RESTORE_INTERRUPTED" | "RESTORE_OUTCOME_UNKNOWN" | "OPEN_PROVIDER_PAYMENTS"
    | "REFUNDS_UNRESOLVED" | "PROFILE_LINKS_CHANGED" | null;
  paymentOrderIds: number[];
  paymentConflictCount: number;
};

export class SystemRequestError extends Error {
  readonly status: number;
  readonly code: string | undefined;

  constructor(status: number, code?: string) {
    super("System request failed");
    this.status = status;
    this.code = code;
  }
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unitIdx = 0;
  while (value >= 1024 && unitIdx < units.length - 1) {
    value /= 1024;
    unitIdx += 1;
  }
  return `${value.toFixed(value >= 100 ? 0 : 1)} ${units[unitIdx]}`;
}

export function formatUptime(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) return "—";
  const total = Math.floor(seconds);
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

export function formatLatency(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms) || ms < 0) return "—";
  return `${Math.round(ms)} ms`;
}

export function canSubmitRestore(password: string, confirmText: string, busy: boolean): boolean {
  return !busy && password.trim().length > 0 && confirmText.trim() === RESTORE_CONFIRM_TEXT;
}

async function readApi<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: "no-store", ...init });
  const payload: { success?: boolean; errorCode?: string; code?: unknown; result: T } | null = await response.json().catch(() => null);
  if (!response.ok || !payload?.success) {
    throw new SystemRequestError(response.status, payload?.errorCode ?? (typeof payload?.code === "string" ? payload.code : undefined));
  }
  return payload.result;
}

export function fetchSystemHealth(signal?: AbortSignal): Promise<SystemHealth> {
  return readApi<SystemHealth>("/api/admin/system/health", { signal });
}

export function fetchBackups(signal?: AbortSignal): Promise<BackupItem[]> {
  return readApi<BackupItem[]>("/api/admin/system/backups", { signal });
}

export type RestoreLookup = { kind: "key"; key: string; targetId: number; operationId?: string } | { kind: "legacy"; operationId: string };

export function fetchRestoreStatus(lookup: RestoreLookup, signal?: AbortSignal): Promise<RestoreStatus> {
  const url = "/api/admin/system/backups/restore-status";
  if (lookup.kind === "key") {
    return readApi<RestoreStatus>(url, { signal, headers: { "x-restore-status-key": lookup.key } });
  }
  return readApi<RestoreStatus>(`${url}?operationId=${encodeURIComponent(lookup.operationId)}`, { signal });
}

export function fetchBackupStatus(id: number, signal?: AbortSignal): Promise<BackupItem> {
  return readApi<BackupItem>(`/api/admin/system/backups/${id}`, { signal });
}

export function createManualBackup(key: string): Promise<BackupItem> {
  return readApi<BackupItem>("/api/admin/system/backups", { method: "POST", headers: { "idempotency-key": key } });
}

export function startDatabaseRestore(id: number, password: string, confirmText: string, key: string): Promise<RestoreStatus> {
  return readApi<RestoreStatus>(`/api/admin/system/backups/${id}/restore`, {
    method: "POST",
    headers: { "content-type": "application/json", "idempotency-key": key },
    body: JSON.stringify({ password, confirmText: confirmText.trim() }),
  });
}

export function deleteSystemBackup(id: number): Promise<void> {
  return readApi<void>(`/api/admin/system/backups/${id}`, { method: "DELETE" });
}
