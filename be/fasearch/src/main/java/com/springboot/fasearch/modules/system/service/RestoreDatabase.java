package com.springboot.fasearch.modules.system.service;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.TreeMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import javax.sql.DataSource;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.springboot.fasearch.modules.system.config.SystemBackupProperties;
import com.springboot.fasearch.modules.system.service.JdbcUrlParser.DbTarget;
import com.springboot.fasearch.modules.system.service.ProcessExecutor.ProcessResult;
import com.zaxxer.hikari.HikariDataSource;

@Component
class RestoreDatabase {
    private static final String SCHEMA_STRUCTURE = """
            WITH schemas AS (
                SELECT oid, nspname FROM pg_namespace
                WHERE nspname NOT IN ('pg_catalog', 'information_schema', 'fasearch_system')
                  AND nspname NOT LIKE 'pg_toast%' AND nspname NOT LIKE 'pg_temp_%'
            )
            SELECT string_agg(item, E'\\n' ORDER BY item COLLATE "C") FROM (
                SELECT jsonb_build_array('column', n.nspname, t.relname, a.attname,
                       row_number() OVER (PARTITION BY t.oid ORDER BY a.attnum),
                       format_type(a.atttypid, a.atttypmod), a.attnotnull, a.attidentity, a.attgenerated,
                       a.attcollation::regcollation::text, pg_get_expr(d.adbin, d.adrelid))::text AS item
                FROM pg_attribute a JOIN pg_class t ON t.oid = a.attrelid JOIN schemas n ON n.oid = t.relnamespace
                LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
                WHERE a.attnum > 0 AND NOT a.attisdropped AND t.relkind IN ('r', 'p', 'f')
                UNION ALL
                SELECT jsonb_build_array('constraint', n.nspname, t.relname, con.conname,
                       pg_get_constraintdef(con.oid))::text
                FROM pg_constraint con JOIN pg_class t ON t.oid = con.conrelid
                JOIN schemas n ON n.oid = t.relnamespace
                WHERE con.contype <> 'c'
                UNION ALL
                SELECT jsonb_build_array('trigger', n.nspname, t.relname, tr.tgname, tr.tgenabled,
                       pg_get_triggerdef(tr.oid))::text
                FROM pg_trigger tr JOIN pg_class t ON t.oid = tr.tgrelid JOIN schemas n ON n.oid = t.relnamespace
                WHERE NOT tr.tgisinternal
                UNION ALL
                SELECT jsonb_build_array('function', n.nspname, pg_get_functiondef(p.oid))::text
                FROM pg_proc p JOIN schemas n ON n.oid = p.pronamespace WHERE p.prokind IN ('f', 'p', 'w')
                UNION ALL
                SELECT jsonb_build_array('view', n.nspname, t.relname, pg_get_viewdef(t.oid))::text
                FROM pg_class t JOIN schemas n ON n.oid = t.relnamespace WHERE t.relkind IN ('v', 'm')
            ) s
            """;

    private static final String EXPRESSION_STRUCTURE = """
            WITH schemas AS (
                SELECT oid, nspname FROM pg_namespace
                WHERE nspname NOT IN ('pg_catalog', 'information_schema', 'fasearch_system')
                  AND nspname NOT LIKE 'pg_toast%' AND nspname NOT LIKE 'pg_temp_%'
            )
            SELECT name, definition FROM (
                SELECT jsonb_build_array('check', n.nspname, t.relname, con.conname)::text AS name,
                       pg_get_constraintdef(con.oid) AS definition
                FROM pg_constraint con JOIN pg_class t ON t.oid = con.conrelid
                JOIN schemas n ON n.oid = t.relnamespace WHERE con.contype = 'c'
                UNION ALL
                SELECT jsonb_build_array('index', n.nspname, t.relname)::text, pg_get_indexdef(t.oid)
                FROM pg_class t JOIN schemas n ON n.oid = t.relnamespace WHERE t.relkind IN ('i', 'I')
            ) expressions ORDER BY name COLLATE "C"
            """;

    private static final String STRING_LITERAL = "'(?:[^']|'')*'";
    private static final String VARCHAR_LITERAL = STRING_LITERAL + "::character varying";
    private static final Pattern VARCHAR_ELEMENT = Pattern.compile(VARCHAR_LITERAL);
    // PostgreSQL reparses a varchar-array-to-text-array cast as casts on each literal element.
    private static final Pattern EXPRESSION_TOKENS = Pattern.compile(
            "\\(ARRAY\\[(?<elements>" + VARCHAR_LITERAL + "(?:, " + VARCHAR_LITERAL + ")*)\\]\\)::text\\[\\]"
                    + "|E'(?:''|\\\\.|[^'\\\\])*'|" + STRING_LITERAL + "|\"(?:\"\"|[^\"])*\"");

    private static final String PROFILE_LINKS = """
            SELECT concat(profile.kind, ':', profile.id, ':', profile.account_id)
            FROM (
                SELECT 'customer' AS kind, ma_kh AS id, ma_tk AS account_id FROM khach_hang WHERE NOT da_xoa
                UNION ALL
                SELECT 'employee', ma_nv, ma_tk FROM nhan_vien WHERE NOT da_xoa
            ) profile JOIN tai_khoan a ON a.ma_tk = profile.account_id
            WHERE NOT a.da_xoa
            ORDER BY 1
            """;

    private static final String PAYMENT_STATE = """
            WITH events(order_id, kind, body) AS (
                SELECT ma_don_hang, 'attempt', to_jsonb(a) FROM payment_attempt a
                UNION ALL
                SELECT COALESCE(e.ma_don_hang, a.ma_don_hang), 'event', to_jsonb(e)
                FROM payment_event e LEFT JOIN payment_attempt a USING (ma_payment_attempt)
                UNION ALL
                SELECT ma_don_hang, 'invoice', to_jsonb(i) FROM hoa_don i
                WHERE trang_thai IN ('PAID', 'REFUNDED')
                   OR EXISTS (SELECT FROM thanh_toan t WHERE t.ma_hoa_don = i.ma_hoa_don)
                UNION ALL
                SELECT i.ma_don_hang, 'payment', to_jsonb(t)
                FROM thanh_toan t JOIN hoa_don i USING (ma_hoa_don)
                UNION ALL
                SELECT order_id, 'refund_attempt', to_jsonb(a)
                FROM order_return_refund_attempt a JOIN order_return r ON r.id = a.return_id
                UNION ALL
                SELECT order_id, 'refund', to_jsonb(r) FROM order_return r
                WHERE refund_id IS NOT NULL OR refunded_at IS NOT NULL OR status = 'REFUNDED'
            )
            SELECT COALESCE(order_id, 0),
                   encode(sha256(convert_to(string_agg(kind || ':' || body::text, E'\n'
                       ORDER BY kind COLLATE "C", body::text COLLATE "C"), 'UTF8')), 'hex')
            FROM events GROUP BY COALESCE(order_id, 0)
            """;
    private static final TypeReference<Map<Long, String>> PAYMENT_TYPE = new TypeReference<>() {};
    private final JdbcTemplate jdbc;
    private final TransactionTemplate snapshotTx;
    private final TransactionTemplate writeTx;
    private final SystemBackupProperties props;
    private final ProcessExecutor executor;
    private final BackupFiles files;
    private final ObjectMapper json = new ObjectMapper();
    private final DataSource dataSource;
    private final String url;
    private final String user;
    private final String password;

    RestoreDatabase(JdbcTemplate jdbc, PlatformTransactionManager transactionManager, SystemBackupProperties props,
            ProcessExecutor executor, BackupFiles files, DataSource dataSource,
            @Value("${spring.datasource.url:}") String url,
            @Value("${spring.datasource.username:}") String user,
            @Value("${spring.datasource.password:}") String password) {
        this.jdbc = jdbc;
        this.props = props;
        this.executor = executor;
        this.files = files;
        this.dataSource = dataSource;
        this.url = url;
        this.user = user;
        this.password = password;
        snapshotTx = new TransactionTemplate(transactionManager);
        snapshotTx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        snapshotTx.setIsolationLevel(TransactionDefinition.ISOLATION_REPEATABLE_READ);
        snapshotTx.setReadOnly(true);
        writeTx = new TransactionTemplate(transactionManager);
    }

    record Manifest(String schemaHash, String payments, String profiles) {}

    Manifest snapshot(Path archive) {
        return snapshotTx.execute(status -> {
            String snapshot = jdbc.queryForObject("SELECT pg_export_snapshot()", String.class);
            try {
                var digest = sha256();
                String structure = jdbc.queryForObject(SCHEMA_STRUCTURE, String.class);
                digest.update((structure == null ? "" : structure).getBytes(StandardCharsets.UTF_8));
                jdbc.query(EXPRESSION_STRUCTURE, (org.springframework.jdbc.core.RowCallbackHandler) row -> {
                    digest.update((byte) 0);
                    digest.update(row.getString("name").getBytes(StandardCharsets.UTF_8));
                    digest.update((byte) 0);
                    digest.update(canonicalExpression(row.getString("definition")).getBytes(StandardCharsets.UTF_8));
                });
                String historyHash = jdbc.queryForObject("""
                        SELECT encode(sha256(convert_to(COALESCE(string_agg(
                            jsonb_build_array(installed_rank, version, description, type, script, checksum, success)::text,
                            ',' ORDER BY installed_rank), ''), 'UTF8')), 'hex')
                        FROM flyway_schema_history
                        """, String.class);
                digest.update(historyHash.getBytes(StandardCharsets.UTF_8));
                String roleHash = jdbc.queryForObject("""
                        SELECT encode(sha256(convert_to(COALESCE(jsonb_agg(v ORDER BY ma_vai_tro)::text, ''), 'UTF8')), 'hex')
                        FROM vai_tro v
                        """, String.class);
                digest.update(roleHash.getBytes(StandardCharsets.UTF_8));
                Map<Long, String> payments = new TreeMap<>();
                jdbc.query(PAYMENT_STATE, (org.springframework.jdbc.core.RowCallbackHandler)
                        row -> payments.put(row.getLong(1), row.getString(2)));
                if (archive != null && !succeeded(dump(archive, snapshot))) {
                    throw new IOException("BACKUP_FAILED");
                }
                return new Manifest(HexFormat.of().formatHex(digest.digest()), json.writeValueAsString(payments),
                        json.writeValueAsString(jdbc.queryForList(PROFILE_LINKS, String.class)));
            } catch (IOException ex) {
                throw new IllegalStateException("BACKUP_SNAPSHOT_FAILED");
            }
        });
    }

    static String canonicalExpression(String definition) {
        Matcher tokens = EXPRESSION_TOKENS.matcher(definition);
        StringBuilder result = new StringBuilder();
        while (tokens.find()) {
            String elements = tokens.group("elements");
            if (elements != null) {
                String normalized = "ARRAY[" + VARCHAR_ELEMENT.matcher(elements).replaceAll("($0)::text") + "]";
                tokens.appendReplacement(result, Matcher.quoteReplacement(normalized));
            }
        }
        return tokens.appendTail(result).toString();
    }

    Map<Long, String> payments(String snapshot) throws IOException {
        return json.readValue(snapshot, PAYMENT_TYPE);
    }

    boolean preflight(Path archive) {
        return succeeded(executor.execute(PgProcessCommandBuilder.preflight(props.getPgRestoreBin(), archive),
                props.getTimeoutSeconds()));
    }

    boolean keepsProfileLinks(String target, String current) throws IOException {
        var type = new TypeReference<List<String>>() {};
        return json.readValue(target, type).equals(json.readValue(current, type));
    }

    List<Long> openProviderOrders() {
        return jdbc.queryForList("""
                SELECT DISTINCT ma_don_hang FROM payment_attempt
                WHERE status IN ('CREATED', 'PENDING', 'SETTLEMENT_PENDING', 'REVIEW_REQUIRED')
                   OR ((status IN ('FAILED', 'CANCELLED') OR (provider = 'VNPAY' AND status = 'EXPIRED'))
                       AND (nullif(provider_session_id, '') IS NOT NULL
                            OR provider_reference NOT LIKE 'SKELETON-%'))
                ORDER BY ma_don_hang
                """, Long.class);
    }

    List<Long> unresolvedRefundOrders() {
        return jdbc.queryForList("""
                SELECT order_id FROM fasearch_system.refund_intent WHERE completed_at IS NULL
                UNION
                SELECT r.order_id FROM order_return r JOIN hoa_don i ON i.ma_don_hang = r.order_id
                WHERE r.status = 'RECEIVED' AND r.refund_amount > 0 AND i.payment_method_code = 'STRIPE'
                ORDER BY 1
                """, Long.class);
    }

    Path prepareReplay(Path archive) throws IOException {
        Path sql = files.temporaryFile();
        boolean ready = false;
        try {
            ready = succeeded(executor.execute(PgProcessCommandBuilder.renderReplay(
                    props.getPgRestoreBin(), archive, sql), props.getTimeoutSeconds()));
            if (!ready) {
                throw new IOException("RESTORE_ARCHIVE_DECODE_FAILED");
            }
            return sql;
        } finally {
            if (!ready) {
                Files.deleteIfExists(sql);
            }
        }
    }

    ProcessResult restore(Path sql, UUID operationId, String applicationName) {
        return executor.execute(PgProcessCommandBuilder.replay(props.getPsqlBin(), target(),
                username(), password(), sql, operationId, applicationName), props.getTimeoutSeconds());
    }

    boolean committed(UUID operationId) {
        return Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT EXISTS (SELECT FROM fasearch_system.restore_commit_receipt WHERE operation_id = ?)
                """, Boolean.class, operationId));
    }

    boolean restoreSessionEnded(String applicationName) throws InterruptedException {
        for (int i = 0; i < 50; i++) {
            if (Boolean.TRUE.equals(jdbc.queryForObject("""
                    SELECT NOT EXISTS (SELECT FROM pg_stat_activity WHERE datname = current_database()
                        AND application_name = ?)
                    """, Boolean.class, applicationName))) {
                return true;
            }
            Thread.sleep(200);
        }
        return false;
    }

    void captureSecurity() {
        writeTx.executeWithoutResult(status -> {
            jdbc.execute("""
                    DROP TABLE IF EXISTS fasearch_system.restore_accounts, fasearch_system.restore_permissions,
                        fasearch_system.restore_roles, fasearch_system.restore_role_permissions,
                        fasearch_system.restore_user_roles
                    """);
            jdbc.execute("CREATE TABLE fasearch_system.restore_accounts AS TABLE tai_khoan");
            jdbc.execute("CREATE TABLE fasearch_system.restore_permissions AS TABLE quyen_vai_tro");
            jdbc.execute("""
                    CREATE TABLE IF NOT EXISTS fasearch_system.restore_account_sequence AS
                    SELECT last_value, is_called FROM tai_khoan_ma_tk_seq WITH NO DATA
                    """);
            jdbc.execute("TRUNCATE fasearch_system.restore_account_sequence");
            jdbc.execute("INSERT INTO fasearch_system.restore_account_sequence SELECT last_value, is_called FROM tai_khoan_ma_tk_seq");
            if (Boolean.TRUE.equals(jdbc.queryForObject("SELECT to_regclass('public.roles') IS NOT NULL", Boolean.class))) {
                jdbc.execute("CREATE TABLE fasearch_system.restore_roles AS TABLE roles");
                jdbc.execute("CREATE TABLE fasearch_system.restore_role_permissions AS TABLE role_permissions");
                jdbc.execute("CREATE TABLE fasearch_system.restore_user_roles AS TABLE user_roles");
                jdbc.execute("""
                        CREATE TABLE IF NOT EXISTS fasearch_system.restore_roles_sequence AS
                        SELECT last_value, is_called FROM roles_id_seq WITH NO DATA
                        """);
                jdbc.execute("TRUNCATE fasearch_system.restore_roles_sequence");
                jdbc.execute("INSERT INTO fasearch_system.restore_roles_sequence SELECT last_value, is_called FROM roles_id_seq");
            }
        });
    }

    void reconcileSecurity() {
        writeTx.executeWithoutResult(status -> {
            Boolean wrongIdentity = jdbc.queryForObject("""
                    SELECT EXISTS (SELECT FROM tai_khoan t JOIN fasearch_system.restore_accounts a USING (ma_tk)
                        WHERE t.ngay_tao IS DISTINCT FROM a.ngay_tao)
                    """, Boolean.class);
            if (Boolean.TRUE.equals(wrongIdentity)) {
                throw new IllegalStateException("RESTORE_ACCOUNT_IDENTITY_CONFLICT");
            }
            // Make room for renamed accounts before restoring current usernames and email addresses.
            String prefix = "~" + java.util.UUID.randomUUID().toString().substring(0, 12) + "~";
            jdbc.update("""
                    UPDATE tai_khoan t SET ten_dang_nhap = ? || ma_tk, email = NULL
                    WHERE NOT EXISTS (SELECT FROM fasearch_system.restore_accounts a WHERE a.ma_tk = t.ma_tk
                        AND a.ten_dang_nhap = t.ten_dang_nhap AND a.email IS NOT DISTINCT FROM t.email)
                    """, prefix);
            jdbc.execute("""
                    UPDATE tai_khoan t SET mat_khau = '!RESTORE_DISABLED!', trang_thai = 'LOCKED', is_demo = true, da_xoa = true
                    WHERE NOT EXISTS (SELECT FROM fasearch_system.restore_accounts a WHERE a.ma_tk = t.ma_tk)
                    """);
            jdbc.execute("""
                    INSERT INTO tai_khoan SELECT * FROM fasearch_system.restore_accounts
                    ON CONFLICT (ma_tk) DO UPDATE SET
                        ten_dang_nhap = EXCLUDED.ten_dang_nhap, email = EXCLUDED.email, mat_khau = EXCLUDED.mat_khau,
                        trang_thai = EXCLUDED.trang_thai, ngay_xac_thuc_email = EXCLUDED.ngay_xac_thuc_email,
                        ma_vai_tro = EXCLUDED.ma_vai_tro, da_xoa = EXCLUDED.da_xoa,
                        ngay_xoa = EXCLUDED.ngay_xoa, nguoi_xoa = EXCLUDED.nguoi_xoa, ly_do_xoa = EXCLUDED.ly_do_xoa,
                        token_version = EXCLUDED.token_version, is_demo = EXCLUDED.is_demo
                    WHERE tai_khoan IS DISTINCT FROM EXCLUDED
                    """);
            jdbc.execute("""
                    DELETE FROM quyen_vai_tro p WHERE NOT EXISTS
                        (SELECT FROM fasearch_system.restore_permissions s
                         WHERE s.ma_vai_tro = p.ma_vai_tro AND s.ma_quyen = p.ma_quyen)
                    """);
            jdbc.execute("INSERT INTO quyen_vai_tro SELECT * FROM fasearch_system.restore_permissions ON CONFLICT DO NOTHING");
            if (Boolean.TRUE.equals(jdbc.queryForObject("SELECT to_regclass('public.roles') IS NOT NULL AND to_regclass('fasearch_system.restore_roles') IS NOT NULL", Boolean.class))) {
                jdbc.update("""
                        UPDATE roles r SET name = ? || r.id
                        WHERE NOT EXISTS (SELECT FROM fasearch_system.restore_roles s
                            WHERE s.id = r.id AND LOWER(BTRIM(s.name)) = LOWER(BTRIM(r.name)))
                        """, prefix);
                jdbc.execute("""
                        INSERT INTO roles SELECT * FROM fasearch_system.restore_roles
                        ON CONFLICT (id) DO UPDATE SET
                            name = EXCLUDED.name, description = EXCLUDED.description,
                            is_template = EXCLUDED.is_template, created_at = EXCLUDED.created_at,
                            updated_at = EXCLUDED.updated_at
                        WHERE roles IS DISTINCT FROM EXCLUDED
                        """);
                jdbc.execute("""
                        DELETE FROM role_permissions rp WHERE NOT EXISTS
                            (SELECT FROM fasearch_system.restore_role_permissions s
                             WHERE s.role_id = rp.role_id AND s.permission_code = rp.permission_code)
                        """);
                jdbc.execute("""
                        DELETE FROM user_roles ur WHERE NOT EXISTS
                            (SELECT FROM fasearch_system.restore_user_roles s
                             WHERE s.account_id = ur.account_id AND s.role_id = ur.role_id)
                        """);
                jdbc.execute("""
                        DELETE FROM roles r WHERE NOT EXISTS
                            (SELECT FROM fasearch_system.restore_roles s WHERE s.id = r.id)
                        """);
                jdbc.execute("INSERT INTO role_permissions SELECT * FROM fasearch_system.restore_role_permissions ON CONFLICT DO NOTHING");
                jdbc.execute("INSERT INTO user_roles SELECT * FROM fasearch_system.restore_user_roles ON CONFLICT DO NOTHING");
                jdbc.queryForObject("""
                        SELECT setval(pg_get_serial_sequence('roles','id'),
                            greatest(last_value, (SELECT coalesce(max(id), 1) FROM roles)), true)
                        FROM fasearch_system.restore_roles_sequence
                        """, Long.class);
            }
            jdbc.execute("DELETE FROM email_token");
            jdbc.queryForObject("""
                    SELECT setval(pg_get_serial_sequence('tai_khoan','ma_tk'),
                        greatest(last_value, (SELECT coalesce(max(ma_tk), 1) FROM tai_khoan)), true)
                    FROM fasearch_system.restore_account_sequence
                    """, Long.class);
        });
    }

    void discardSecuritySnapshot() {
        jdbc.execute("""
                DROP TABLE IF EXISTS fasearch_system.restore_accounts,
                    fasearch_system.restore_permissions, fasearch_system.restore_account_sequence,
                    fasearch_system.restore_roles, fasearch_system.restore_role_permissions,
                    fasearch_system.restore_user_roles, fasearch_system.restore_roles_sequence
                """);
    }

    static boolean succeeded(ProcessResult result) {
        return !result.timedOut() && result.exitCode() == 0;
    }

    static MessageDigest sha256() {
        try {
            return MessageDigest.getInstance("SHA-256");
        } catch (java.security.NoSuchAlgorithmException ex) {
            throw new IllegalStateException(ex);
        }
    }

    private ProcessResult dump(Path path, String snapshot) {
        return executor.execute(PgProcessCommandBuilder.buildDump(props.getPgDumpBin(), target(), username(),
                password(), path, snapshot), props.getTimeoutSeconds());
    }

    private DbTarget target() {
        return JdbcUrlParser.parse(url.isBlank() && dataSource instanceof HikariDataSource hikari ? hikari.getJdbcUrl() : url);
    }

    private String username() {
        return user.isBlank() && dataSource instanceof HikariDataSource hikari ? hikari.getUsername() : user;
    }

    private String password() {
        return password.isEmpty() && dataSource instanceof HikariDataSource hikari ? hikari.getPassword() : password;
    }
}
