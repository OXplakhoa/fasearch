package com.springboot.fasearch.modules.system.service;

import static com.springboot.fasearch.modules.system.dto.response.RestoreStatusRes.Failure.*;
import static com.springboot.fasearch.modules.system.dto.response.RestoreStatusRes.Phase.DRAINING;
import static com.springboot.fasearch.modules.system.dto.response.RestoreStatusRes.Phase.PREFLIGHT;
import static com.springboot.fasearch.modules.system.dto.response.RestoreStatusRes.Phase.PRE_RESTORE_BACKUP;
import static com.springboot.fasearch.modules.system.dto.response.RestoreStatusRes.Phase.RECONCILING;
import static com.springboot.fasearch.modules.system.dto.response.RestoreStatusRes.Phase.RESTORING_DATABASE;
import static com.springboot.fasearch.modules.system.service.SystemAuditRecorder.Action.*;
import static com.springboot.fasearch.modules.system.service.SystemAuditRecorder.Outcome.*;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.NoSuchFileException;
import java.nio.file.Path;
import java.security.DigestInputStream;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.TreeSet;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.atomic.AtomicBoolean;

import javax.sql.DataSource;

import org.springframework.beans.factory.DisposableBean;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.cache.CacheManager;
import org.springframework.context.event.EventListener;
import org.springframework.core.io.InputStreamResource;
import org.springframework.core.io.Resource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.springboot.fasearch.common.enums.AccountStatus;
import com.springboot.fasearch.common.enums.RoleType;
import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.auth.entity.Account;
import com.springboot.fasearch.modules.auth.repository.AccountRepository;
import com.springboot.fasearch.modules.system.config.SystemBackupProperties;
import com.springboot.fasearch.modules.system.dto.request.RestoreBackupReq;
import com.springboot.fasearch.modules.system.dto.response.BackupItemRes;
import com.springboot.fasearch.modules.system.dto.response.RestoreStatusRes;
import com.springboot.fasearch.modules.system.dto.response.RestoreStatusRes.Failure;
import com.springboot.fasearch.modules.system.entity.BackupKind;
import com.springboot.fasearch.modules.system.entity.BackupStatus;
import com.springboot.fasearch.modules.system.entity.SystemBackup;
import com.springboot.fasearch.modules.system.repository.SystemBackupRepository;
import com.springboot.fasearch.modules.system.service.RestoreDatabase.Manifest;
import com.springboot.fasearch.modules.system.service.SystemAuditRecorder.ActorSnapshot;
import com.springboot.fasearch.security.SecurityUtils;
import com.zaxxer.hikari.HikariDataSource;

import jakarta.persistence.EntityManagerFactory;
import lombok.extern.slf4j.Slf4j;

@Slf4j
@Service
public class SystemBackupService implements DisposableBean {
    public static final String CONFIRM_PHRASE = "RESTORE";
    private static final DateTimeFormatter FILE_TIME = DateTimeFormatter.ofPattern("yyyyMMdd-HHmmss").withZone(ZoneOffset.UTC);

    public record BackupDownload(String fileName, Resource resource, long sizeBytes) {}

    private final SystemBackupProperties props;
    private final SystemBackupRepository backups;
    private final AccountRepository accounts;
    private final PasswordEncoder passwords;
    private final SystemAuditRecorder audit;
    private final JdbcTemplate jdbc;
    private final TransactionTemplate tx;
    private final DataSource dataSource;
    private final ObjectProvider<EntityManagerFactory> entityManager;
    private final ObjectProvider<CacheManager> caches;
    private final RestoreDatabase db;
    private final BackupFiles files;
    private final RestoreMaintenance maintenance;
    private final ObjectMapper json = new ObjectMapper()
            .registerModule(new com.fasterxml.jackson.datatype.jsr310.JavaTimeModule())
            .disable(com.fasterxml.jackson.databind.SerializationFeature.WRITE_DATES_AS_TIMESTAMPS);
    private final AtomicBoolean reserved = new AtomicBoolean();
    private final ExecutorService worker = Executors.newSingleThreadExecutor(runnable -> {
        Thread thread = new Thread(runnable, "fasearch-backup-worker");
        thread.setDaemon(true);
        return thread;
    });

    public SystemBackupService(SystemBackupProperties props, SystemBackupRepository backups, AccountRepository accounts,
            PasswordEncoder passwords, SystemAuditRecorder audit, JdbcTemplate jdbc, PlatformTransactionManager transactions,
            DataSource dataSource, ObjectProvider<EntityManagerFactory> entityManager, ObjectProvider<CacheManager> caches,
            RestoreDatabase db, BackupFiles files, RestoreMaintenance maintenance) {
        this.props = props;
        this.backups = backups;
        this.accounts = accounts;
        this.passwords = passwords;
        this.audit = audit;
        this.jdbc = jdbc;
        this.tx = new TransactionTemplate(transactions);
        this.dataSource = dataSource;
        this.entityManager = entityManager;
        this.caches = caches;
        this.db = db;
        this.files = files;
        this.maintenance = maintenance;
    }

    @Override
    public void destroy() {
        worker.shutdown();
    }

    @EventListener(ApplicationReadyEvent.class)
    public void finishInterruptedBackups() {
        if (!reserved.compareAndSet(false, true)) {
            return;
        }
        try {
            if (maintenance.isClosed()) {
                finishInterruptedRestores();
                return;
            }
            for (BackupKind kind : BackupKind.values()) {
                for (SystemBackup row : backups.findByKindAndStatusOrderByCreatedAtDescIdDesc(kind, BackupStatus.RUNNING)) {
                    finishFailedBackup(row, ActorSnapshot.system(), "BACKUP_INTERRUPTED");
                }
            }
            finishInterruptedRestores();
        } finally {
            reserved.set(false);
        }
    }

    private void finishInterruptedRestores() {
        for (var status : jdbc.query("""
                SELECT status_json FROM fasearch_system.restore_operation WHERE status_json::jsonb->>'state' = 'RUNNING'
                """, (rs, index) -> readStatus(rs.getString(1)))) {
            finishRestore(status.finish(RESTORE_INTERRUPTED, List.of(), 0), ActorSnapshot.system());
        }
    }

    public List<BackupItemRes> listBackups() {
        boolean demo = SecurityUtils.isDemoAccount();
        Long protectedId = protectedBackupId();
        return backups.findAllByOrderByCreatedAtDescIdDesc().stream().map(row -> item(row, protectedId, demo)).toList();
    }

    public BackupItemRes getBackup(Long id) {
        return item(requireBackup(id), protectedBackupId(), false);
    }

    public RestoreStatusRes getRestoreStatus(UUID operationId) {
        return jdbc.query("""
                SELECT status_json FROM fasearch_system.restore_operation WHERE id = ?
                """, (rs, index) -> readStatus(rs.getString(1)), operationId).stream().findFirst()
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND));
    }

    public BackupItemRes startManualBackup(UUID requestKey) {
        var previous = backups.findByRequestKey(requestKey);
        if (previous.isPresent()) {
            return item(previous.get(), protectedBackupId(), false);
        }
        return startBackup(BackupKind.MANUAL, currentActor(), requestKey);
    }

    public void startAutomaticBackup() {
        startBackup(BackupKind.AUTO, ActorSnapshot.system(), null);
    }

    private BackupItemRes startBackup(BackupKind kind, ActorSnapshot actor, UUID requestKey) {
        reserve();
        try {
            if (requestKey != null) {
                var previous = backups.findByRequestKey(requestKey);
                if (previous.isPresent()) {
                    reserved.set(false);
                    return item(previous.get(), protectedBackupId(), false);
                }
            }
            SystemBackup row = beginBackup(kind, actor, requestKey);
            try {
                worker.execute(() -> {
                    try {
                        completeBackup(row, actor);
                        if (kind == BackupKind.AUTO) {
                            prune();
                        }
                    } catch (RuntimeException ex) {
                        log.warn("Backup job failed (id={})", row.getId());
                    } finally {
                        reserved.set(false);
                    }
                });
            } catch (RejectedExecutionException ex) {
                finishFailedBackup(row, actor, "BACKUP_INTERRUPTED");
                throw new AppException(ErrorCode.INTERNAL_SERVER_ERROR);
            }
            return item(row, null, false);
        } catch (RuntimeException ex) {
            reserved.set(false);
            throw ex;
        }
    }

    public RestoreStatusRes getRestoreProgress(UUID key) {
        return findRestoreRequest(keyHash(key)).map(RestoreRequest::status)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND));
    }

    public RestoreStatusRes startRestore(Long id, RestoreBackupReq request, UUID requestKey) {
        if (!props.isRestoreEnabled()) {
            throw new AppException(ErrorCode.RESTORE_DISABLED);
        }
        if (request == null || request.getConfirmText() == null || !CONFIRM_PHRASE.equals(request.getConfirmText().trim())) {
            throw new AppException(ErrorCode.INVALID_REQUEST);
        }
        ActorSnapshot actor = verifyPassword(request.getPassword());
        String key = keyHash(requestKey);
        var previous = findRestoreRequest(key);
        if (previous.isPresent()) {
            return previous.get().forActorAndTarget(actor.accountId(), id);
        }
        reserve();
        try {
            previous = findRestoreRequest(key);
            if (previous.isPresent()) {
                reserved.set(false);
                return previous.get().forActorAndTarget(actor.accountId(), id);
            }
            SystemBackup target = requireCompleted(id);
            Path archive = requireArchive(target);
            UUID operationId = UUID.randomUUID();
            var initial = new RestoreStatusRes(RestoreStatusRes.State.RUNNING, operationId, id, target.getFileName(),
                    null, null, DRAINING, Instant.now(), null, null, List.of(), 0);
            tx.executeWithoutResult(status -> {
                jdbc.update("""
                        INSERT INTO fasearch_system.restore_operation (id, status_json, request_key_hash, actor_id, target_backup_id)
                        VALUES (?, ?, ?, ?, ?)
                        """, operationId, encodeStatus(initial), key, actor.accountId(), id);
                restoreAudit(actor, initial, RUNNING);
            });
            try {
                worker.execute(() -> runRestore(initial, target, archive, actor));
            } catch (RejectedExecutionException ex) {
                finishRestore(initial.finish(DRAIN_FAILED, List.of(), 0), actor);
                throw new AppException(ErrorCode.INTERNAL_SERVER_ERROR);
            }
            return initial;
        } catch (RuntimeException ex) {
            reserved.set(false);
            throw ex;
        }
    }

    private java.util.Optional<RestoreRequest> findRestoreRequest(String keyHash) {
        return jdbc.query("""
                SELECT actor_id, target_backup_id, status_json FROM fasearch_system.restore_operation
                WHERE request_key_hash = ?
                """, (row, index) -> new RestoreRequest(row.getLong(1), row.getLong(2), readStatus(row.getString(3))),
                keyHash).stream().findFirst();
    }

    private record RestoreRequest(long actorId, long targetId, RestoreStatusRes status) {
        RestoreStatusRes forActorAndTarget(Long actor, Long target) {
            if (!Objects.equals(actorId, actor) || !Objects.equals(targetId, target)) {
                throw new AppException(ErrorCode.DATA_CONFLICT);
            }
            return status;
        }
    }

    private static String keyHash(UUID key) {
        if (key == null || key.version() != 4 || key.variant() != 2) {
            throw new AppException(ErrorCode.INVALID_REQUEST);
        }
        return HexFormat.of().formatHex(RestoreDatabase.sha256().digest(
                key.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8)));
    }

    private void runRestore(RestoreStatusRes status, SystemBackup target, Path archive, ActorSnapshot actor) {
        Failure failure = DRAIN_FAILED;
        List<Long> conflicts = List.of();
        boolean drained = false;
        boolean marked = false;
        boolean safe = true;
        Path replay = null;
        try {
            failure = ARCHIVE_INVALID;
            verifyProviders();
            failure = DRAIN_FAILED;
            drained = true;
            maintenance.drain(Duration.ofSeconds(props.getTimeoutSeconds()));
            failure = ARCHIVE_INVALID;
            status = status.advance(PREFLIGHT, null, null);
            saveStatus(status);
            if (target.getArchiveSha256() == null || target.getSchemaSha256() == null
                    || target.getPaymentSnapshot() == null || target.getProfileSnapshot() == null) {
                throw new RestoreCheck(ARCHIVE_INCOMPATIBLE);
            }
            if (!target.getArchiveSha256().equals(hash(archive)) || !db.preflight(archive)) {
                throw new RestoreCheck(ARCHIVE_INVALID);
            }
            verifyCompatible(target, db.snapshot(null));
            verifyProviders();
            replay = db.prepareReplay(archive);

            failure = SAFETY_BACKUP_FAILED;
            status = status.advance(PRE_RESTORE_BACKUP, null, null);
            saveStatus(status);
            SystemBackup safety = completeBackup(beginBackup(BackupKind.PRE_RESTORE, actor, null), actor);
            status = status.advance(PRE_RESTORE_BACKUP, safety.getId(), safety.getFileName());
            saveStatus(status);
            verifyCompatible(target, new Manifest(safety.getSchemaSha256(), safety.getPaymentSnapshot(),
                    safety.getProfileSnapshot()));
            db.captureSecurity();

            failure = RESTORE_OUTCOME_UNKNOWN;
            status = status.advance(RESTORING_DATABASE, safety.getId(), safety.getFileName());
            saveStatus(status);
            marked = true;
            safe = false;
            maintenance.markRestore(status.operationId());
            String applicationName = "fasearch-restore-" + status.operationId();
            var result = db.restore(replay, status.operationId(), applicationName);
            if (result.timedOut() || !db.restoreSessionEnded(applicationName)) {
                throw new RestoreCheck(RESTORE_TIMED_OUT);
            }
            if (!db.committed(status.operationId())) {
                // psql reports 3 for a failed SQL script with ON_ERROR_STOP. The ended session and
                // absent same-transaction receipt establish rollback before removing the fence.
                if (result.exitCode() == 3) {
                    evictConnectionsAndCaches();
                    db.discardSecuritySnapshot();
                    safe = true;
                    throw new RestoreCheck(RESTORE_FAILED);
                }
                throw new RestoreCheck(RESTORE_OUTCOME_UNKNOWN);
            }

            failure = RECONCILIATION_FAILED;
            status = status.advance(RECONCILING, safety.getId(), safety.getFileName());
            saveStatus(status);
            evictConnectionsAndCaches();
            db.reconcileSecurity();
            db.discardSecuritySnapshot();
            safe = true;
            failure = null;
        } catch (RestoreCheck ex) {
            failure = ex.failure;
            conflicts = ex.orderIds;
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
        } catch (RuntimeException | IOException ex) {
            if ((ex instanceof AppException app && app.getErrorCode() == ErrorCode.AUDIT_FAILED)) {
                failure = AUDIT_FAILED;
            }
        }

        if (replay != null) {
            try {
                Files.deleteIfExists(replay);
            } catch (IOException ex) {
                log.warn("Restore SQL cleanup failed (operation={})", status.operationId());
            }
        }
        try {
            RestoreStatusRes result = status.finish(failure, conflicts.stream().limit(50).toList(), conflicts.size());
            finishRestore(result, actor);
        } catch (RuntimeException ex) {
            log.error("Restore outcome audit failed (operation={})", status.operationId());
            try {
                saveStatus(status.finish(safe ? AUDIT_FAILED : failure, List.of(), 0));
            } catch (RuntimeException ignored) {
                log.error("Restore outcome unavailable (operation={})", status.operationId());
            }
        } finally {
            try {
                if (safe && drained) {
                    maintenance.reopen(marked ? status.operationId() : null);
                } else if (!safe) {
                    log.error("Restore remains fenced (operation={}, phase={}, failure={})",
                            status.operationId(), status.phase(), failure);
                }
            } catch (IOException | RuntimeException ex) {
                log.error("Restore marker cleanup failed (operation={})", status.operationId());
                try {
                    saveStatus(status.finish(RECONCILIATION_FAILED, List.of(), 0));
                } catch (RuntimeException ignored) {
                    log.error("Restore outcome unavailable (operation={})", status.operationId());
                }
            } finally {
                reserved.set(false);
            }
        }
    }

    private void verifyProviders() throws RestoreCheck {
        var openPayments = db.openProviderOrders();
        if (!openPayments.isEmpty()) {
            throw new RestoreCheck(OPEN_PROVIDER_PAYMENTS, openPayments);
        }
        var pendingRefunds = db.unresolvedRefundOrders();
        if (!pendingRefunds.isEmpty()) {
            throw new RestoreCheck(REFUNDS_UNRESOLVED, pendingRefunds);
        }
    }

    private void verifyCompatible(SystemBackup target, Manifest current) throws IOException, RestoreCheck {
        if (!target.getSchemaSha256().equals(current.schemaHash())) {
            throw new RestoreCheck(ARCHIVE_INCOMPATIBLE);
        }
        Map<Long, String> oldPayments = db.payments(target.getPaymentSnapshot());
        Map<Long, String> currentPayments = db.payments(current.payments());
        var ids = new TreeSet<>(oldPayments.keySet());
        ids.addAll(currentPayments.keySet());
        ids.removeIf(id -> Objects.equals(oldPayments.get(id), currentPayments.get(id)));
        if (!ids.isEmpty()) {
            throw new RestoreCheck(PAYMENTS_CHANGED, List.copyOf(ids));
        }
        if (!db.keepsProfileLinks(target.getProfileSnapshot(), current.profiles())) {
            throw new RestoreCheck(PROFILE_LINKS_CHANGED);
        }
    }

    private void finishRestore(RestoreStatusRes status, ActorSnapshot actor) {
        tx.executeWithoutResult(transaction -> {
            saveStatus(status);
            restoreAudit(actor, status, status.errorCode() == null ? COMPLETED : FAILED);
        });
    }

    private void restoreAudit(ActorSnapshot actor, RestoreStatusRes status, SystemAuditRecorder.Outcome outcome) {
        audit.record(actor, RESTORE, status.targetBackupId(), status.targetFileName(), outcome, status.operationId().toString());
    }

    private void saveStatus(RestoreStatusRes status) {
        if (jdbc.update("UPDATE fasearch_system.restore_operation SET status_json = ? WHERE id = ?",
                encodeStatus(status), status.operationId()) != 1) {
            throw new IllegalStateException("RESTORE_STATUS_MISSING");
        }
    }

    private String encodeStatus(RestoreStatusRes status) {
        try {
            return json.writeValueAsString(status);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("RESTORE_STATUS_WRITE_FAILED");
        }
    }

    private RestoreStatusRes readStatus(String status) {
        try {
            return json.readValue(status, RestoreStatusRes.class);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("RESTORE_STATUS_READ_FAILED");
        }
    }

    private SystemBackup beginBackup(BackupKind kind, ActorSnapshot actor, UUID requestKey) {
        Instant now = Instant.now();
        String name = "fasearch-" + kind.name().toLowerCase(java.util.Locale.ROOT).replace('_', '-')
                + "-" + FILE_TIME.format(now) + "-" + UUID.randomUUID() + ".dump";
        return tx.execute(status -> {
            SystemBackup row = backups.save(SystemBackup.builder().kind(kind).createdAt(now)
                    .createdByAccountId(actor.accountId()).createdByUsername(actor.username()).fileName(name)
                    .requestKey(requestKey).status(BackupStatus.RUNNING).build());
            audit.record(actor, CREATE, row.getId(), name, RUNNING, kind.name());
            return row;
        });
    }

    private SystemBackup completeBackup(SystemBackup row, ActorSnapshot actor) {
        Path temp = null;
        try {
            temp = files.temporaryFile();
            Manifest manifest = db.snapshot(temp);
            long size = Files.size(temp);
            if (size == 0) {
                throw new IOException("ARCHIVE_EMPTY");
            }
            String hash = hash(temp);
            files.publish(temp, files.destination(row.getFileName()));
            return tx.execute(status -> {
                SystemBackup current = requireBackup(row.getId());
                current.setSchemaSha256(manifest.schemaHash());
                current.setPaymentSnapshot(manifest.payments());
                current.setProfileSnapshot(manifest.profiles());
                current.setArchiveSha256(hash);
                current.setSizeBytes(size);
                current.setCompletedAt(Instant.now());
                current.setStatus(BackupStatus.COMPLETED);
                audit.record(actor, CREATE, current.getId(), current.getFileName(), COMPLETED, current.getKind().name());
                return backups.save(current);
            });
        } catch (RuntimeException | IOException ex) {
            String code = (ex instanceof AppException app && app.getErrorCode() == ErrorCode.AUDIT_FAILED) ? "AUDIT_FAILED" : "BACKUP_FAILED";
            finishFailedBackup(row, actor, code);
            throw new IllegalStateException(code);
        } finally {
            if (temp != null) {
                try {
                    Files.deleteIfExists(temp);
                } catch (IOException ex) {
                    log.warn("Backup temporary file cleanup failed (id={})", row.getId());
                }
            }
        }
    }

    private void finishFailedBackup(SystemBackup row, ActorSnapshot actor, String code) {
        try {
            tx.executeWithoutResult(status -> {
                markFailed(row.getId(), code);
                audit.record(actor, CREATE, row.getId(), row.getFileName(), FAILED, row.getKind().name());
            });
        } catch (RuntimeException ex) {
            tx.executeWithoutResult(status -> markFailed(row.getId(), "AUDIT_FAILED"));
            throw new AppException(ErrorCode.AUDIT_FAILED);
        }
    }

    private void markFailed(Long id, String code) {
        SystemBackup current = requireBackup(id);
        current.setStatus(BackupStatus.FAILED);
        current.setCompletedAt(Instant.now());
        current.setErrorSummary(code);
        backups.save(current);
    }

    public BackupDownload openDownload(Long id) {
        reserve();
        try {
            SystemBackup row = requireCompleted(id);
            Path archive = requireArchive(row);
            audit.record(currentActor(), DOWNLOAD, id, row.getFileName(), COMPLETED, null);
            return new BackupDownload(row.getFileName(), new InputStreamResource(files.open(archive)), row.getSizeBytes());
        } catch (IOException ex) {
            throw new AppException(ErrorCode.RESOURCE_NOT_FOUND);
        } finally {
            reserved.set(false);
        }
    }

    public void deleteBackup(Long id) {
        reserve();
        try {
            SystemBackup row = requireBackup(id);
            if (row.getStatus() == BackupStatus.RUNNING || Objects.equals(id, protectedBackupId())) {
                throw new AppException(ErrorCode.DELETE_NOT_ALLOWED);
            }
            delete(row, currentActor(), row.getKind().name());
        } finally {
            reserved.set(false);
        }
    }

    private void prune() {
        var history = backups.findByKindAndStatusOrderByCreatedAtDescIdDesc(BackupKind.AUTO, BackupStatus.COMPLETED);
        for (SystemBackup row : history.stream().skip(props.getRetentionCount()).toList()) {
            delete(row, ActorSnapshot.system(), "RETENTION");
        }
    }

    private void delete(SystemBackup row, ActorSnapshot actor, String operation) {
        audit.record(actor, DELETE, row.getId(), row.getFileName(), RUNNING, operation);
        try {
            Path path = files.archive(row.getFileName());
            Files.delete(path);
            files.syncDirectory();
        } catch (NoSuchFileException ignored) {
            // A missing archive is still removable from the catalog.
        } catch (IOException ex) {
            audit.record(actor, DELETE, row.getId(), row.getFileName(), FAILED, operation);
            throw new AppException(ErrorCode.INTERNAL_SERVER_ERROR);
        }
        tx.executeWithoutResult(status -> {
            audit.record(actor, DELETE, row.getId(), row.getFileName(), COMPLETED, operation);
            backups.deleteById(row.getId());
        });
    }

    private void evictConnectionsAndCaches() {
        if (dataSource instanceof HikariDataSource hikari && hikari.getHikariPoolMXBean() != null) {
            hikari.getHikariPoolMXBean().softEvictConnections();
        }
        var emf = entityManager.getIfAvailable();
        if (emf != null && emf.getCache() != null) {
            emf.getCache().evictAll();
        }
        var manager = caches.getIfAvailable();
        if (manager != null) {
            for (String name : manager.getCacheNames()) {
                var cache = manager.getCache(name);
                if (cache != null) {
                    cache.clear();
                }
            }
        }
    }

    private ActorSnapshot verifyPassword(String rawPassword) {
        Account account = SecurityUtils.getCurrentUsername().flatMap(accounts::findByUsername)
                .orElseThrow(() -> new AppException(ErrorCode.UNAUTHORIZED));
        if (account.getStatus() != AccountStatus.ACTIVE || Boolean.TRUE.equals(account.getIsDemo())
                || account.getRole() == null || account.getRole().getName() != RoleType.SYSTEM_ADMIN) {
            throw new AppException(ErrorCode.FORBIDDEN);
        }
        if (rawPassword == null || !passwords.matches(rawPassword, account.getPassword())) {
            throw new AppException(ErrorCode.RESTORE_PASSWORD_INVALID);
        }
        return new ActorSnapshot(account.getId(), account.getUsername(), RoleType.SYSTEM_ADMIN.name());
    }

    private ActorSnapshot currentActor() {
        return SecurityUtils.getCurrentUsername().flatMap(accounts::findByUsername)
                .map(account -> new ActorSnapshot(account.getId(), account.getUsername(), RoleType.SYSTEM_ADMIN.name()))
                .orElseThrow(() -> new AppException(ErrorCode.UNAUTHORIZED));
    }

    private void reserve() {
        if (maintenance.isClosed() || !reserved.compareAndSet(false, true)) {
            throw new AppException(ErrorCode.DATA_CONFLICT);
        }
    }

    private SystemBackup requireBackup(Long id) {
        return backups.findById(id).orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND));
    }

    private SystemBackup requireCompleted(Long id) {
        SystemBackup backup = requireBackup(id);
        if (backup.getStatus() != BackupStatus.COMPLETED) {
            throw new AppException(ErrorCode.DATA_CONFLICT);
        }
        return backup;
    }

    private Path requireArchive(SystemBackup row) {
        try {
            Path path = files.archive(row.getFileName());
            if (Files.size(path) != row.getSizeBytes()) {
                throw new IOException("ARCHIVE_SIZE_MISMATCH");
            }
            return path;
        } catch (IOException ex) {
            throw new AppException(ErrorCode.RESOURCE_NOT_FOUND);
        }
    }

    private String hash(Path path) throws IOException {
        var digest = RestoreDatabase.sha256();
        try (var in = new DigestInputStream(files.open(path), digest)) {
            in.transferTo(java.io.OutputStream.nullOutputStream());
        }
        return HexFormat.of().formatHex(digest.digest());
    }

    private Long protectedBackupId() {
        return backups.findByKindAndStatusOrderByCreatedAtDescIdDesc(BackupKind.PRE_RESTORE, BackupStatus.COMPLETED)
                .stream().filter(this::available).map(SystemBackup::getId).findFirst().orElse(null);
    }

    private boolean available(SystemBackup row) {
        try {
            requireArchive(row);
            return true;
        } catch (AppException ex) {
            return false;
        }
    }

    private BackupItemRes item(SystemBackup row, Long protectedId, boolean demo) {
        boolean missing = row.getStatus() == BackupStatus.COMPLETED && !available(row);
        BackupStatus status = missing ? BackupStatus.FAILED : row.getStatus();
        String error = status == BackupStatus.FAILED
                ? (demo ? "BACKUP_FAILED" : missing ? "ARCHIVE_MISSING" : safeBackupCode(row.getErrorSummary())) : null;
        boolean deletable = !demo && status != BackupStatus.RUNNING && !Objects.equals(protectedId, row.getId());
        return new BackupItemRes(row.getId(), row.getFileName(), row.getCreatedAt(), row.getCompletedAt(),
                row.getSizeBytes(), demo ? null : row.getCreatedByUsername(), row.getKind(), status, error, deletable,
                props.isRestoreEnabled() && !demo && status == BackupStatus.COMPLETED
                        && row.getArchiveSha256() != null && row.getProfileSnapshot() != null);
    }

    private static String safeBackupCode(String error) {
        if ("AUDIT_FAILED".equals(error) || "BACKUP_INTERRUPTED".equals(error)) {
            return error;
        }
        return "BACKUP_FAILED";
    }

    private static class RestoreCheck extends Exception {
        private final Failure failure;
        private final List<Long> orderIds;

        RestoreCheck(Failure failure) {
            this(failure, List.of());
        }

        RestoreCheck(Failure failure, List<Long> orderIds) {
            this.failure = failure;
            this.orderIds = orderIds;
        }
    }
}
