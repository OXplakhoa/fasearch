package com.springboot.fasearch.modules.system.dto.response;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record RestoreStatusRes(
        State state,
        UUID operationId,
        Long targetBackupId,
        String targetFileName,
        Long preRestoreBackupId,
        String preRestoreFileName,
        Phase phase,
        Instant startedAt,
        Instant finishedAt,
        Failure errorCode,
        List<Long> paymentOrderIds,
        int paymentConflictCount) {

    public enum State { RUNNING, COMPLETED, FAILED }

    public enum Phase { DRAINING, PREFLIGHT, PRE_RESTORE_BACKUP, RESTORING_DATABASE, RECONCILING, COMPLETED }

    public enum Failure {
        DRAIN_FAILED, ARCHIVE_INCOMPATIBLE, ARCHIVE_INVALID, PAYMENTS_CHANGED, SAFETY_BACKUP_FAILED,
        RESTORE_FAILED, RESTORE_TIMED_OUT, RECONCILIATION_FAILED, AUDIT_FAILED, RESTORE_INTERRUPTED,
        RESTORE_OUTCOME_UNKNOWN, OPEN_PROVIDER_PAYMENTS, REFUNDS_UNRESOLVED, PROFILE_LINKS_CHANGED
    }

    public RestoreStatusRes advance(Phase next, Long safetyId, String safetyFile) {
        return new RestoreStatusRes(State.RUNNING, operationId, targetBackupId, targetFileName,
                safetyId, safetyFile, next, startedAt, null, null, List.of(), 0);
    }

    public RestoreStatusRes finish(Failure failure, List<Long> orderIds, int conflictCount) {
        return new RestoreStatusRes(failure == null ? State.COMPLETED : State.FAILED,
                operationId, targetBackupId, targetFileName, preRestoreBackupId, preRestoreFileName,
                failure == null ? Phase.COMPLETED : phase, startedAt, Instant.now(), failure, orderIds, conflictCount);
    }
}
