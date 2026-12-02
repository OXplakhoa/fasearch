package com.springboot.fasearch.modules.system.repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

import com.springboot.fasearch.modules.system.entity.BackupKind;
import com.springboot.fasearch.modules.system.entity.BackupStatus;
import com.springboot.fasearch.modules.system.entity.SystemBackup;

public interface SystemBackupRepository extends JpaRepository<SystemBackup, Long> {

    Optional<SystemBackup> findByRequestKey(UUID requestKey);

    List<SystemBackup> findAllByOrderByCreatedAtDescIdDesc();

    Optional<SystemBackup> findTopByKindAndStatusOrderByCreatedAtDescIdDesc(BackupKind kind, BackupStatus status);

    List<SystemBackup> findByKindAndStatusOrderByCreatedAtDescIdDesc(BackupKind kind, BackupStatus status);
}
