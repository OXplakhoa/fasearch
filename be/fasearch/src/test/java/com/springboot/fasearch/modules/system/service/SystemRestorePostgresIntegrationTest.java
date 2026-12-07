package com.springboot.fasearch.modules.system.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.doAnswer;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.BooleanSupplier;
import java.util.function.Supplier;

import org.junit.jupiter.api.Test;
import org.flywaydb.core.Flyway;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.MockMvcPrint;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.publish.AiSyncBootRecovery;
import com.springboot.fasearch.modules.publish.repository.ProductAiSyncRepository;
import com.springboot.fasearch.modules.system.dto.request.RestoreBackupReq;
import com.springboot.fasearch.modules.system.dto.response.BackupItemRes;
import com.springboot.fasearch.modules.system.dto.response.RestoreStatusRes;
import com.springboot.fasearch.modules.system.dto.response.RestoreStatusRes.Failure;
import com.springboot.fasearch.modules.system.dto.response.RestoreStatusRes.Phase;
import com.springboot.fasearch.modules.system.dto.response.RestoreStatusRes.State;
import com.springboot.fasearch.modules.system.entity.BackupKind;
import com.springboot.fasearch.modules.system.entity.BackupStatus;
import com.springboot.fasearch.modules.system.service.PgProcessCommandBuilder.ProcessSpec;
import com.springboot.fasearch.security.JwtProvider;
import com.springboot.fasearch.security.TestAuthorities;

@SpringBootTest(properties = {"notifications.worker-enabled=false", "publish.ai.reconcile-initial-delay-ms=3600000",
        "logging.level.com.springboot.fasearch.client.BrevoMailClient=OFF",
        "fasearch.backup.restore-enabled=true", "fasearch.backup.auto-enabled=false", "fasearch.backup.retention-count=1", "fasearch.backup.timeout-seconds=90"})
@AutoConfigureMockMvc(print = MockMvcPrint.NONE)
@EnabledIfEnvironmentVariable(named = "SYSADMIN2_TEST_PORT", matches = "[0-9]+")
class SystemRestorePostgresIntegrationTest {
    private static final String ROOT = "/api/v1/admin/system/backups";
    private static final String AUTH = "Authorization";
    private static final String ADMIN = "sysadmin_fixture";
    private static final String AUDITOR = "restore_operator_fixture";
    private static final String DEMO = "restore_demo_fixture";
    private static final String ORIGINAL_PASSWORD = "test-only-original";
    private static final String CURRENT_PASSWORD = "test-only-current";
    private static final ObjectMapper JSON = new ObjectMapper();

    @TempDir static Path storage;
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired SystemBackupService service;
    @Autowired RestoreMaintenance maintenance;
    @Autowired RestoreDatabase restoreDatabase;
    @Autowired BackupFiles backupFiles;
    @Autowired PlatformTransactionManager transactions;
    @Autowired ProductAiSyncRepository aiJobs;
    @Autowired com.springboot.fasearch.modules.returns.RefundIntentStore refundIntents;
    @Autowired com.springboot.fasearch.modules.system.config.SystemBackupProperties properties;
    @Autowired JwtProvider jwt;
    @Autowired PasswordEncoder passwords;
    @MockitoSpyBean SystemProcessExecutor executor;

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        int port = Integer.parseInt(System.getenv("SYSADMIN2_TEST_PORT"));
        if (port < 10000 || port == 55442 || port == 55460 || port == 18164 || port == 18181) {
            throw new IllegalArgumentException("Use a dedicated throwaway PostgreSQL port.");
        }
        String url = "jdbc:postgresql://127.0.0.1:" + port + "/fasearch_sysadmin2_test";
        var testDataSource = new DriverManagerDataSource(url, "sysadmin2test", "");
        Flyway.configure().dataSource(testDataSource).locations("classpath:db/migration", "classpath:db/seed")
                .target("53").load().migrate();
        new JdbcTemplate(testDataSource).update("""
                INSERT INTO activity_log (actor_username, actor_role, action, object_type, object_id, object_label, changes)
                VALUES ('legacy_operator', 'SYSTEM_ADMIN', 'CREATE', 'SYSTEM_BACKUP', '77', 'legacy-v53.dump', '{}'::jsonb)
                """);
        registry.add("spring.datasource.url", () -> url);
        registry.add("spring.datasource.username", () -> "sysadmin2test");
        registry.add("spring.datasource.password", () -> "");
        registry.add("fasearch.backup.dir", () -> storage.resolve("backups").toString());
    }

    @Test
    void applicationRestoreCoversMaintenanceAtomicitySecurityCatalogAndAudit() throws Exception {
        assertThat(jdbc.queryForObject("SELECT current_database()", String.class)).isEqualTo("fasearch_sysadmin2_test");
        Long schemaCount = scalar("SELECT count(*) FROM flyway_schema_history");
        jdbc.execute("""
                CREATE TABLE restore_probe_parent (id bigint PRIMARY KEY,
                    tag varchar DEFAULT 'A' CHECK (tag IN ('A'::varchar, 'B'::varchar)))
                """);
        jdbc.execute("CREATE FUNCTION restore_probe_fn() RETURNS int LANGUAGE SQL AS 'SELECT 1'");
        jdbc.execute("CREATE INDEX restore_probe_tag_idx ON restore_probe_parent (tag) WHERE tag IN ('A'::varchar, 'B'::varchar)");
        jdbc.execute("CREATE TABLE restore_probe_child (id bigint PRIMARY KEY, parent_id bigint REFERENCES restore_probe_parent(id))");
        jdbc.execute("INSERT INTO restore_probe_parent VALUES (1)");
        jdbc.execute("INSERT INTO restore_probe_child VALUES (11, 1)");
        Long order = scalar("INSERT INTO don_hang(ma_don,trang_thai,tong_tien) VALUES ('RESTORE-FIXTURE','PENDING',100) RETURNING ma_don_hang");
        Long adminId = account(ADMIN, ORIGINAL_PASSWORD, false);
        Long demoId = account(DEMO, ORIGINAL_PASSWORD, false);
        String revokedToken = accessToken(ADMIN, adminId, 0);
        assertLegacyAudit(revokedToken);
        assertSchemaChangesDetected();
        ReflectionTestUtils.setField(properties, "restoreEnabled", false);
        try {
            mvc.perform(restoreRequest(revokedToken, 1, UUID.randomUUID(), ORIGINAL_PASSWORD))
                    .andExpect(status().isConflict()).andExpect(jsonPath("$.errorCode").value("RESTORE_DISABLED"));
            assertThat(maintenance.isClosed()).isFalse();
            assertThat(scalar("SELECT count(*) FROM fasearch_system.restore_operation")).isZero();
        } finally {
            ReflectionTestUtils.setField(properties, "restoreEnabled", true);
        }

        var processEntered = new CountDownLatch(1);
        var resumeBackup = new CountDownLatch(1);
        var delayNext = new AtomicBoolean(true);
        doAnswer(invocation -> {
            ProcessSpec spec = invocation.getArgument(0);
            if (spec.command().contains("--format=custom") && delayNext.getAndSet(false)) {
                processEntered.countDown();
                if (!resumeBackup.await(10, TimeUnit.SECONDS)) throw new IllegalStateException("test latch timed out");
            }
            return invocation.callRealMethod();
        }).when(executor).execute(any(), anyInt());

        UUID key = UUID.randomUUID();
        Long source;
        try {
            source = startBackup(revokedToken, key);
            assertThat(processEntered.await(10, TimeUnit.SECONDS)).isTrue();
            assertThat(startBackup(revokedToken, key)).isEqualTo(source);
            mvc.perform(get(ROOT + "/" + source).header(AUTH, revokedToken))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.result.status").value("RUNNING"));
        } finally {
            resumeBackup.countDown();
        }
        assertThat(complete(source).restorable()).isTrue();
        assertThat(scalar("SELECT count(*) FROM fasearch_system.system_backup WHERE request_key = ?", key)).isOne();

        jdbc.execute("INSERT INTO restore_probe_parent VALUES (2)");
        jdbc.execute("INSERT INTO restore_probe_child VALUES (22, 2)");
        jdbc.update("UPDATE tai_khoan SET mat_khau=?, token_version=1 WHERE ma_tk=?", passwords.encode(CURRENT_PASSWORD), adminId);
        jdbc.update("UPDATE tai_khoan SET is_demo=true WHERE ma_tk=?", demoId);
        jdbc.execute("DELETE FROM quyen_vai_tro WHERE ma_quyen='ORDER_VIEW'");
        Long operatorId = account(AUDITOR, CURRENT_PASSWORD, false);
        String operatorToken = accessToken(AUDITOR, operatorId, 0);
        long disposable = startBackup(operatorToken, UUID.randomUUID());
        complete(disposable);
        mvc.perform(restoreRequest(operatorToken, source, UUID.randomUUID(), "wrong-password"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.errorCode").value("RESTORE_PASSWORD_INVALID"));
        assertProfileGuard(operatorToken, source);
        assertFinanceGuards(operatorToken, order);

        // This lease represents a payment request admitted before the fence closed.
        UUID blockedId;
        UUID blockedKey = UUID.randomUUID();
        try (var write = maintenance.enter()) {
            blockedId = startRestore(operatorToken, source, blockedKey);
            waitUntil(maintenance::isClosed);
            mvc.perform(post("/api/v1/payments/stripe/webhook")).andExpect(status().isServiceUnavailable())
                    .andExpect(header().string("Retry-After", "10"));
            mvc.perform(get("/api/v1/payments/vnpay/ipn")).andExpect(status().isOk())
                    .andExpect(jsonPath("$.RspCode").value("99"));
            mvc.perform(get(ROOT + "/restore-progress").header("X-Restore-Status-Key", blockedKey.toString()))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.result.phase").value("DRAINING"));
            mvc.perform(get(ROOT + "/restore-progress").header("X-Restore-Status-Key", blockedKey.toString())
                    .header(AUTH, accessToken(DEMO, demoId, 0))).andExpect(status().isForbidden());
            mvc.perform(get(ROOT + "/restore-progress")).andExpect(status().isUnauthorized());
            mvc.perform(get(ROOT + "/restore-progress").header("X-Restore-Status-Key", UUID.randomUUID().toString()))
                    .andExpect(status().isNotFound());
            try (var pool = Executors.newSingleThreadExecutor()) {
                assertThat(pool.submit(() -> asAdmin(() -> conflict(() -> service.startRestore(source, confirmation(), UUID.randomUUID()))))
                        .get(3, TimeUnit.SECONDS)).isEqualTo(ErrorCode.DATA_CONFLICT);
                assertThat(pool.submit(() -> asAdmin(() -> conflict(() -> { service.deleteBackup(source); return null; })))
                        .get(3, TimeUnit.SECONDS)).isEqualTo(ErrorCode.DATA_CONFLICT);
            }
            jdbc.update("""
                    INSERT INTO payment_event(provider,provider_event_id,ma_don_hang,payload_sha256,status)
                    VALUES ('STRIPE','sysadmin-fixture',?,?,'PROCESSED')
                    """, order, "a".repeat(64));
        }
        RestoreStatusRes blocked = terminal(blockedId, true);
        assertThat(blocked.errorCode()).isEqualTo(Failure.PAYMENTS_CHANGED);
        assertThat(blocked.paymentOrderIds()).containsExactly(order);
        assertThat(blocked.preRestoreBackupId()).isNull();
        jdbc.execute("DELETE FROM payment_event WHERE provider_event_id='sysadmin-fixture'");

        // Replay a real archive with one data entry omitted. FK creation fails after table replacement.
        var failNext = new AtomicBoolean(true);
        doAnswer(invocation -> {
            ProcessSpec spec = invocation.getArgument(0);
            if (spec.command().contains("--clean") && spec.command().stream().noneMatch("--file=/dev/null"::equals) && failNext.getAndSet(false)) {
                return new SystemProcessExecutor().execute(withMissingParentData(spec), 90);
            }
            return invocation.callRealMethod();
        }).when(executor).execute(any(), anyInt());

        var failed = terminal(startRestore(operatorToken, source), true);
        assertThat(failed.phase()).isEqualTo(Phase.RESTORING_DATABASE);
        assertThat(failed.errorCode()).isEqualTo(Failure.RESTORE_FAILED);
        assertThat(scalar("SELECT count(*) FROM restore_probe_child")).isEqualTo(2);
        assertThat(scalar("SELECT count(*) FROM flyway_schema_history")).isEqualTo(schemaCount);
        assertThat(scalar("SELECT count(*) FROM pg_constraint WHERE conrelid='restore_probe_child'::regclass AND contype='f'")).isOne();
        assertThat(complete(failed.preRestoreBackupId()).status()).isEqualTo(BackupStatus.COMPLETED);
        assertThat(accessDenied(operatorToken)).isEqualTo(401);

        assertThat(scalar("SELECT count(*) FROM fasearch_system.restore_commit_receipt WHERE operation_id = ?", failed.operationId())).isZero();
        var dropCommitAck = new AtomicBoolean(true);
        doAnswer(invocation -> {
            ProcessSpec spec = invocation.getArgument(0);
            var result = (ProcessExecutor.ProcessResult) invocation.callRealMethod();
            if (spec.command().contains("--single-transaction") && dropCommitAck.getAndSet(false)) {
                assertThat(result.exitCode()).isZero();
                return new ProcessExecutor.ProcessResult(2, false);
            }
            return result;
        }).when(executor).execute(any(), anyInt());
        String beforeSuccess = accessToken(AUDITOR, operatorId, 0);
        UUID lostResponseKey = UUID.randomUUID();
        UUID successfulOperation;
        long safety;
        try (var pool = Executors.newSingleThreadExecutor()) {
            var finished = terminal(pool.submit(() -> startRestore(beforeSuccess, source, lostResponseKey)).get(5, TimeUnit.SECONDS), true);
            assertThat(finished.state()).isEqualTo(State.COMPLETED);
            safety = finished.preRestoreBackupId();
            successfulOperation = finished.operationId();
        }
        assertThat(scalar("SELECT count(*) FROM restore_probe_child")).isOne();
        assertThat(scalar("SELECT count(*) FROM fasearch_system.restore_commit_receipt WHERE operation_id = ?", successfulOperation)).isOne();
        assertThat(scalar("SELECT count(*) FROM fasearch_system.refund_intent WHERE completed_at IS NOT NULL")).isOne();
        assertThat(scalar("SELECT count(*) FROM flyway_schema_history")).isEqualTo(schemaCount);
        assertThat(complete(source).id()).isEqualTo(source);
        assertThat(complete(safety).createdBy()).isEqualTo(AUDITOR);
        assertThat(complete(safety).deletable()).isFalse();
        assertThat(scalar("SELECT count(*) FROM fasearch_system.backup_audit WHERE object_type='SYSTEM_BACKUP' AND action='CREATE' AND object_id=?", Long.toString(safety))).isEqualTo(2);
        assertThat(scalar("SELECT count(*) FROM quyen_vai_tro WHERE ma_quyen='ORDER_VIEW'")).isZero();
        assertThat(accessDenied(revokedToken)).isEqualTo(401);
        assertThat(accessDenied(beforeSuccess)).isEqualTo(401);
        login(ADMIN, ORIGINAL_PASSWORD, 401);
        login(ADMIN, CURRENT_PASSWORD, 200);
        login(AUDITOR, CURRENT_PASSWORD, 200);

        String afterSuccess = accessToken(AUDITOR, operatorId, 0);
        assertThat(startRestore(afterSuccess, source, lostResponseKey)).isEqualTo(successfulOperation);
        mvc.perform(restoreRequest(afterSuccess, safety, lostResponseKey, CURRENT_PASSWORD))
                .andExpect(status().isConflict());
        assertThat(scalar("SELECT count(*) FROM fasearch_system.restore_commit_receipt")).isOne();
        var roundTrip = terminal(startRestore(afterSuccess, safety), true);
        assertThat(roundTrip.state()).describedAs("safety replay outcome %s", roundTrip.errorCode()).isEqualTo(State.COMPLETED);
        assertThat(scalar("SELECT count(*) FROM restore_probe_child")).isEqualTo(2);
        String current = accessToken(AUDITOR, operatorId, 0);
        mvc.perform(delete(ROOT + "/" + disposable).header(AUTH, current)).andExpect(status().isOk());

        long missing = startBackup(current, UUID.randomUUID());
        Files.delete(storage.resolve("backups").resolve(complete(missing).fileName()));
        assertThat(service.getBackup(missing).errorSummary()).isEqualTo("ARCHIVE_MISSING");
        jdbc.update("""
                UPDATE fasearch_system.system_backup SET status='FAILED',error_summary='raw provider diagnostics'
                WHERE id=?
                """, missing);
        String demo = accessToken(DEMO, demoId, 0);
        String demoList = mvc.perform(get(ROOT).header(AUTH, demo)).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        assertThat(demoList).contains("BACKUP_FAILED").doesNotContain(AUDITOR, "raw provider diagnostics");
        mvc.perform(get(ROOT + "/restore-status").param("operationId", failed.operationId().toString()).header(AUTH, demo))
                .andExpect(status().isForbidden());

        long auditTarget = startBackup(current, UUID.randomUUID());
        complete(auditTarget);
        jdbc.execute("""
                ALTER TABLE fasearch_system.backup_audit ADD CONSTRAINT simulate_audit_failure
                CHECK (action <> 'DELETE' OR changes->'status'->>'after' <> 'COMPLETED') NOT VALID
                """);
        try {
            mvc.perform(delete(ROOT + "/" + auditTarget).header(AUTH, current))
                    .andExpect(status().isInternalServerError()).andExpect(jsonPath("$.errorCode").value("AUDIT_FAILED"));
            assertThat(service.getBackup(auditTarget).errorSummary()).isEqualTo("ARCHIVE_MISSING");
            assertThat(scalar("SELECT count(*) FROM fasearch_system.backup_audit WHERE action='DELETE' AND object_id=?", String.valueOf(auditTarget))).isOne();
        } finally {
            jdbc.execute("ALTER TABLE fasearch_system.backup_audit DROP CONSTRAINT simulate_audit_failure");
        }

        service.startAutomaticBackup();
        waitUntil(() -> autoCount() == 1 && !reserved());
        service.startAutomaticBackup();
        waitUntil(() -> !reserved() && autoCount() == 1);
        assertThat(scalar("SELECT count(*) FROM fasearch_system.backup_audit WHERE action='DELETE' AND changes->'operation'->>'after'='RETENTION'")).isEqualTo(2);

        assertTimeoutAndMountLoss(source, current, operatorId);
        testRejectedSubmission(source);
    }

    private void assertLegacyAudit(String token) throws Exception {
        Long id = scalar("SELECT id FROM fasearch_system.backup_audit WHERE object_label='legacy-v53.dump'");
        mvc.perform(get("/api/v1/admin/audit").param("q", "legacy-v53.dump").header(AUTH, token))
                .andExpect(status().isOk()).andExpect(jsonPath("$.result.totalElements").value(1))
                .andExpect(jsonPath("$.result.content[0].id").value(id));
        mvc.perform(get("/api/v1/admin/audit/" + id).header(AUTH, token))
                .andExpect(status().isOk()).andExpect(jsonPath("$.result.objectLabel").value("legacy-v53.dump"));
        org.assertj.core.api.Assertions.assertThatThrownBy(() ->
                jdbc.update("UPDATE fasearch_system.backup_audit SET object_label = 'changed' WHERE id=?", id))
                .hasMessageContaining("append-only");
        org.assertj.core.api.Assertions.assertThatThrownBy(() ->
                jdbc.update("DELETE FROM fasearch_system.backup_audit WHERE id=?", id))
                .hasMessageContaining("append-only");
        assertThat(scalar("SELECT count(*) FROM pg_trigger WHERE tgrelid='activity_log'::regclass AND tgenabled='O'"))
                .isOne();
    }

    private void assertSchemaChangesDetected() {
        String before = restoreDatabase.snapshot(null).schemaHash();
        jdbc.execute("ALTER TABLE restore_probe_parent ALTER COLUMN tag SET DEFAULT 'B'");
        assertThat(restoreDatabase.snapshot(null).schemaHash()).isNotEqualTo(before);
        jdbc.execute("ALTER TABLE restore_probe_parent ALTER COLUMN tag SET DEFAULT 'A'");
        jdbc.execute("ALTER TABLE restore_probe_parent DROP CONSTRAINT restore_probe_parent_tag_check");
        jdbc.execute("ALTER TABLE restore_probe_parent ADD CONSTRAINT restore_probe_parent_tag_check CHECK (tag IN ('A'::varchar,'C'::varchar))");
        assertThat(restoreDatabase.snapshot(null).schemaHash()).isNotEqualTo(before);
        jdbc.execute("ALTER TABLE restore_probe_parent DROP CONSTRAINT restore_probe_parent_tag_check");
        jdbc.execute("ALTER TABLE restore_probe_parent ADD CONSTRAINT restore_probe_parent_tag_check CHECK (tag IN ('A'::varchar,'B'::varchar))");
        jdbc.execute("DROP INDEX restore_probe_tag_idx");
        jdbc.execute("CREATE INDEX restore_probe_tag_idx ON restore_probe_parent (tag) WHERE tag IN ('A'::varchar, 'C'::varchar)");
        assertThat(restoreDatabase.snapshot(null).schemaHash()).isNotEqualTo(before);
        jdbc.execute("DROP INDEX restore_probe_tag_idx");
        jdbc.execute("CREATE INDEX restore_probe_tag_idx ON restore_probe_parent (tag) WHERE tag IN ('A'::varchar, 'B'::varchar)");
        jdbc.execute("CREATE OR REPLACE FUNCTION restore_probe_fn() RETURNS int LANGUAGE SQL AS 'SELECT 2'");
        assertThat(restoreDatabase.snapshot(null).schemaHash()).isNotEqualTo(before);
        jdbc.execute("CREATE OR REPLACE FUNCTION restore_probe_fn() RETURNS int LANGUAGE SQL AS 'SELECT 1'");
        jdbc.execute("ALTER TABLE tai_khoan DISABLE TRIGGER activity_account");
        assertThat(restoreDatabase.snapshot(null).schemaHash()).isNotEqualTo(before);
        jdbc.execute("ALTER TABLE tai_khoan ENABLE TRIGGER activity_account");
        assertThat(restoreDatabase.snapshot(null).schemaHash()).isEqualTo(before);
    }

    private void assertProfileGuard(String token, long source) throws Exception {
        mvc.perform(post("/api/v1/auth/register").contentType("application/json").content("""
                {"username":"restore_buyer_fixture","password":"test-only-current","email":"buyer-fixture@example.invalid",
                 "firstName":"Fixture","lastName":"Buyer","phoneNumber":"0900000431"}
                """)).andExpect(status().isCreated());
        long customerAccount = scalar("SELECT ma_tk FROM tai_khoan WHERE ten_dang_nhap='restore_buyer_fixture'");
        assertThat(scalar("SELECT count(*) FROM khach_hang WHERE ma_tk=?", customerAccount)).isOne();
        jdbc.update("UPDATE tai_khoan SET trang_thai='ACTIVE' WHERE ma_tk=?", customerAccount);
        assertThat(terminal(startRestore(token, source), true).errorCode()).isEqualTo(Failure.PROFILE_LINKS_CHANGED);
        assertThat(scalar("SELECT count(*) FROM khach_hang WHERE ma_tk=? AND NOT da_xoa", customerAccount)).isOne();
        jdbc.update("UPDATE tai_khoan SET da_xoa=true WHERE ma_tk=?", customerAccount);

        mvc.perform(post("/api/v1/auth/accounts").header(AUTH, token).contentType("application/json").content("""
                {"username":"restore_staff_fixture","password":"test-only-current",
                 "email":"staff-fixture@example.invalid","role":"STAFF"}
                """)).andExpect(status().isCreated());
        long staff = scalar("SELECT ma_tk FROM tai_khoan WHERE ten_dang_nhap='restore_staff_fixture'");
        mvc.perform(post("/api/v1/users/employees").header(AUTH, token).contentType("application/json").content("""
                {"firstName":"Staff","lastName":"Fixture","phoneNumber":"0900000432","cccd":"000000000432","accountId":%d}
                """.formatted(staff))).andExpect(status().isCreated());
        assertThat(terminal(startRestore(token, source), true).errorCode()).isEqualTo(Failure.PROFILE_LINKS_CHANGED);
        assertThat(scalar("SELECT count(*) FROM nhan_vien WHERE ma_tk=? AND NOT da_xoa", staff)).isOne();
        jdbc.update("UPDATE tai_khoan SET da_xoa=true WHERE ma_tk=?", staff);
    }

    private void assertFinanceGuards(String token, long order) throws Exception {
        jdbc.update("""
                INSERT INTO payment_attempt (ma_don_hang, provider, provider_reference, amount, currency, status, idempotency_key)
                VALUES (?, 'VNPAY', 'restore-fixture', 100, 'VND', 'PENDING', 'restore-fixture')
                """, order);
        long withOpen = startBackup(token, UUID.randomUUID());
        complete(withOpen);
        var open = terminal(startRestore(token, withOpen), true);
        assertThat(open.errorCode()).isEqualTo(Failure.OPEN_PROVIDER_PAYMENTS);
        assertThat(open.paymentOrderIds()).containsExactly(order);
        assertThat(open.preRestoreBackupId()).isNull();
        jdbc.update("UPDATE payment_attempt SET status='FAILED' WHERE idempotency_key='restore-fixture'");
        assertThat(terminal(startRestore(token, withOpen), true).errorCode()).isEqualTo(Failure.OPEN_PROVIDER_PAYMENTS);
        jdbc.update("DELETE FROM payment_attempt WHERE idempotency_key='restore-fixture'");

        UUID refundKey = UUID.randomUUID();
        var tx = new TransactionTemplate(transactions);
        var providerSuccesses = new java.util.HashSet<UUID>();
        tx.executeWithoutResult(status -> {
            refundIntents.begin(refundKey, order, java.math.BigDecimal.TEN);
            assertThat(providerSuccesses.add(refundKey)).isTrue();
            refundIntents.complete(refundKey);
            status.setRollbackOnly();
        });
        var refund = terminal(startRestore(token, withOpen), true);
        assertThat(refund.errorCode()).isEqualTo(Failure.REFUNDS_UNRESOLVED);
        assertThat(refund.paymentOrderIds()).containsExactly(order);
        assertThat(refund.preRestoreBackupId()).isNull();
        org.assertj.core.api.Assertions.assertThatThrownBy(() ->
                refundIntents.begin(UUID.randomUUID(), order, java.math.BigDecimal.TEN)).isInstanceOf(AppException.class);
        tx.executeWithoutResult(status -> {
            refundIntents.begin(refundKey, order, java.math.BigDecimal.TEN);
            assertThat(providerSuccesses.add(refundKey)).isFalse();
            refundIntents.complete(refundKey);
        });
    }

    private void assertTimeoutAndMountLoss(long source, String token, long operatorId) throws Exception {
        doAnswer(invocation -> {
            ProcessSpec spec = invocation.getArgument(0);
            return spec.command().contains("--single-transaction")
                    ? new ProcessExecutor.ProcessResult(-1, true) : invocation.callRealMethod();
        }).when(executor).execute(any(), anyInt());

        UUID key = UUID.randomUUID();
        var timeout = terminal(startRestore(token, source, key), false);
        assertThat(timeout.errorCode()).isEqualTo(Failure.RESTORE_TIMED_OUT);
        assertThat(timeout.preRestoreBackupId()).isNotNull();
        assertThat(scalar("SELECT count(*) FROM fasearch_system.restore_accounts")).isPositive();
        assertThat(scalar("SELECT count(*) FROM fasearch_system.restore_commit_receipt WHERE operation_id = ?", timeout.operationId())).isZero();
        mvc.perform(get(ROOT + "/restore-progress").header("X-Restore-Status-Key", key.toString()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.result.errorCode").value("RESTORE_TIMED_OUT"))
                .andExpect(jsonPath("$.result.preRestoreBackupId").value(timeout.preRestoreBackupId()));
        var restartedFence = new RestoreMaintenance(new RestoreControlStore(backupFiles, jdbc));
        assertThat(restartedFence.isClosed()).isTrue();
        long job = scalar("""
                INSERT INTO san_pham (ten_sp, gia_ban, trang_thai)
                VALUES ('Restore recovery fixture', 100, 'DRAFT') RETURNING ma_sp
                """);
        jdbc.update("INSERT INTO product_ai_sync (ma_sp, phien_ban, trang_thai) VALUES (?, 1, 'RUNNING')", job);
        var bootRecovery = new AiSyncBootRecovery(aiJobs, restartedFence, transactions);
        bootRecovery.run(null);
        assertThat(jdbc.queryForObject("SELECT trang_thai FROM product_ai_sync WHERE ma_sp=?", String.class, job))
                .isEqualTo("RUNNING");

        Path mount = storage.resolve("backups");
        Path original = Files.move(mount, storage.resolve("original-mount"));
        try {
            var missing = new RestoreControlStore(backupFiles, jdbc);
            assertThat(new RestoreMaintenance(missing).isClosed()).isTrue();
            assertThat(missing.epoch()).isNotNull();
            backupFiles.prepare();
            var replaced = new RestoreControlStore(backupFiles, jdbc);
            assertThat(new RestoreMaintenance(replaced).isClosed()).isTrue();
            assertThat(replaced.epoch()).isEqualTo(missing.epoch());
        } finally {
            Files.deleteIfExists(mount);
            Files.move(original, mount);
        }
        assertThat(jwt.validateToken(token.substring("Bearer ".length()))).isFalse();
        String current = accessToken(AUDITOR, operatorId, 0);
        assertThat(new RestoreSessionEpoch(new RestoreControlStore(backupFiles, jdbc)).current())
                .isEqualTo(jdbc.queryForObject("SELECT session_epoch::text FROM fasearch_system.restore_control", String.class));
        assertThat(jwt.validateToken(current.substring("Bearer ".length()))).isTrue();
        restoreDatabase.discardSecuritySnapshot();
        restartedFence.reopen(timeout.operationId());
        bootRecovery.recover();
        assertThat(jdbc.queryForObject("SELECT trang_thai FROM product_ai_sync WHERE ma_sp=?", String.class, job))
                .isEqualTo("PENDING");
        // The simulated restart cleared the durable marker. Reopen the original test context too.
        maintenance.reopen(null);
    }

    private void testRejectedSubmission(long target) {
        var worker = (java.util.concurrent.ExecutorService) ReflectionTestUtils.getField(service, "worker");
        worker.shutdown();
        for (int i = 0; i < 2; i++) {
            assertThat(asAdmin(() -> conflict(() -> service.startRestore(target, confirmation(), UUID.randomUUID()))))
                    .isEqualTo(ErrorCode.INTERNAL_SERVER_ERROR);
            assertThat(reserved()).isFalse();
        }
    }

    private long autoCount() {
        return service.listBackups().stream().filter(item -> item.kind() == BackupKind.AUTO && item.status() == BackupStatus.COMPLETED).count();
    }

    private boolean reserved() {
        return ((AtomicBoolean) ReflectionTestUtils.getField(service, "reserved")).get();
    }

    private ProcessSpec withMissingParentData(ProcessSpec spec) throws Exception {
        Path archive = Path.of(spec.command().getLast());
        Path list = storage.resolve("omit-parent.list");
        var process = new ProcessBuilder(spec.command().getFirst(), "-l", archive.toString())
                .redirectOutput(list.toFile()).redirectError(ProcessBuilder.Redirect.DISCARD).start();
        if (process.waitFor() != 0) throw new IllegalStateException("Could not read fixture archive table of contents");
        var lines = Files.readAllLines(list);
        assertThat(lines.stream().filter(line -> line.contains("TABLE DATA public restore_probe_parent"))).hasSize(1);
        Files.write(list, lines.stream().filter(line -> !line.contains("TABLE DATA public restore_probe_parent")).toList());
        var args = new ArrayList<>(spec.command());
        args.add(1, "--use-list=" + list);
        return new ProcessSpec(args, spec.env());
    }

    private long account(String username, String raw, boolean demo) {
        return scalar("""
                INSERT INTO tai_khoan(ten_dang_nhap,mat_khau,trang_thai,ma_vai_tro,is_demo)
                SELECT ?,?,'ACTIVE',ma_vai_tro,? FROM vai_tro WHERE ten_vai_tro='SYSTEM_ADMIN'
                RETURNING ma_tk
                """, username, passwords.encode(raw), demo);
    }

    private long scalar(String sql, Object... args) {
        return jdbc.queryForObject(sql, Long.class, args);
    }

    private int accessDenied(String token) throws Exception {
        return mvc.perform(get(ROOT).header(AUTH, token)).andReturn().getResponse().getStatus();
    }

    private String accessToken(String username, long id, long version) {
        return "Bearer " + jwt.generateToken(username, "SYSTEM_ADMIN", id, version);
    }

    private void login(String username, String password, int expected) throws Exception {
        mvc.perform(post("/api/v1/auth/login").contentType("application/json")
                .content(JSON.writeValueAsString(java.util.Map.of("username", username, "password", password))))
                .andExpect(status().is(expected));
    }

    private long startBackup(String token, UUID key) throws Exception {
        return result(mvc.perform(post(ROOT).header(AUTH, token).header("Idempotency-Key", key.toString()))
                .andExpect(status().isAccepted()).andReturn().getResponse().getContentAsString()).get("id").longValue();
    }

    private UUID startRestore(String token, long source) throws Exception {
        return startRestore(token, source, UUID.randomUUID());
    }

    private UUID startRestore(String token, long source, UUID key) throws Exception {
        return UUID.fromString(result(mvc.perform(restoreRequest(token, source, key, CURRENT_PASSWORD))
                .andExpect(status().isAccepted()).andReturn().getResponse().getContentAsString()).get("operationId").asText());
    }

    private org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder restoreRequest(
            String token, long source, UUID key, String password) throws Exception {
        return post(ROOT + "/" + source + "/restore").header(AUTH, token).header("Idempotency-Key", key.toString())
                .contentType("application/json").content(JSON.writeValueAsString(new RestoreBackupReq(password, "RESTORE")));
    }

    private JsonNode result(String body) throws Exception {
        return JSON.readTree(body).get("result");
    }

    private RestoreBackupReq confirmation() {
        return new RestoreBackupReq(CURRENT_PASSWORD, "RESTORE");
    }

    private BackupItemRes complete(long id) throws Exception {
        waitUntil(() -> service.getBackup(id).status() != BackupStatus.RUNNING && !reserved());
        BackupItemRes item = service.getBackup(id);
        assertThat(item.status()).describedAs("backup %s, error %s", id, item.errorSummary()).isEqualTo(BackupStatus.COMPLETED);
        return item;
    }

    private RestoreStatusRes terminal(UUID id, boolean reopened) throws Exception {
        waitUntil(() -> service.getRestoreStatus(id).state() != State.RUNNING && !reserved());
        assertThat(maintenance.isClosed()).isNotEqualTo(reopened);
        return service.getRestoreStatus(id);
    }

    private void waitUntil(BooleanSupplier condition) throws Exception {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(110);
        while (!condition.getAsBoolean() && System.nanoTime() < deadline) Thread.sleep(25);
        assertThat(condition.getAsBoolean()).isTrue();
    }

    private <T> T asAdmin(Supplier<T> call) {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(AUDITOR, null, TestAuthorities.systemAdmin()));
        try {
            return call.get();
        } finally {
            SecurityContextHolder.clearContext();
        }
    }

    private ErrorCode conflict(Supplier<Object> call) {
        try {
            call.get();
            throw new AssertionError("Expected operation conflict or failure");
        } catch (AppException ex) {
            return ex.getErrorCode();
        }
    }
}
