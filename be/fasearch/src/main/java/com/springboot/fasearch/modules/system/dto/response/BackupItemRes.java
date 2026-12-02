package com.springboot.fasearch.modules.system.dto.response;

import java.time.Instant;

import com.springboot.fasearch.modules.system.entity.BackupKind;
import com.springboot.fasearch.modules.system.entity.BackupStatus;

public record BackupItemRes(
        Long id,
        String fileName,
        Instant createdAt,
        Instant completedAt,
        long sizeBytes,
        String createdBy,
        BackupKind kind,
        BackupStatus status,
        String errorSummary,
        boolean deletable,
        boolean restorable) {
}
