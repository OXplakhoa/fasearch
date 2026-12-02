package com.springboot.fasearch.modules.system.service;

import java.io.IOException;
import java.util.Objects;
import java.util.UUID;

import org.springframework.boot.sql.init.dependency.DependsOnDatabaseInitialization;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import lombok.extern.slf4j.Slf4j;

@Component
@DependsOnDatabaseInitialization
@Slf4j
class RestoreControlStore {
    private static final String STORE_FILE = "restore-control-id";
    private final BackupFiles files;
    private final JdbcTemplate jdbc;
    private volatile Binding binding;
    private final boolean unavailable;

    RestoreControlStore(BackupFiles files, JdbcTemplate jdbc) {
        this.files = files;
        this.jdbc = jdbc;
        boolean invalid = false;
        try {
            binding = jdbc.query("""
                    SELECT store_id, session_epoch, operation_id FROM fasearch_system.restore_control
                    """, (row, index) -> new Binding(row.getObject(1, UUID.class),
                            row.getObject(2, UUID.class), row.getObject(3, UUID.class)))
                    .stream().findFirst().orElse(null);
            if (binding == null) {
                importLegacyState();
            }
            if (binding != null) {
                verifyMount(binding);
            }
        } catch (RuntimeException | IOException ex) {
            log.error("Restore control store unavailable. Maintenance stays active.");
            invalid = true;
        }
        unavailable = invalid;
    }

    private void importLegacyState() throws IOException {
        UUID epoch = readId("session-epoch");
        String marker = files.readControl("restore-in-progress");
        UUID previousStore = readId(STORE_FILE);
        if (previousStore != null) {
            throw new IOException("RESTORE_CONTROL_BINDING_MISSING");
        }
        if (marker != null || epoch != null) {
            UUID operation = marker == null ? null : UUID.fromString(marker.lines().findFirst().orElseThrow());
            initialize(epoch, operation);
        } else if (Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT EXISTS (SELECT FROM fasearch_system.restore_operation WHERE
                    status_json::jsonb->>'phase' IN ('RESTORING_DATABASE', 'RECONCILING', 'COMPLETED'))
                """, Boolean.class))) {
            throw new IOException("RESTORE_LEGACY_CONTROL_MISSING");
        }
    }

    boolean startsClosed() {
        return unavailable || (binding != null && binding.operation() != null);
    }

    String epoch() {
        return binding == null || binding.epoch() == null ? null : binding.epoch().toString();
    }

    void arm(UUID operationId) throws IOException {
        if (unavailable) {
            throw new IOException("RESTORE_CONTROL_UNAVAILABLE");
        }
        UUID epoch = UUID.randomUUID();
        if (binding == null) {
            initialize(epoch, operationId);
        } else {
            verifyMount(binding);
            if (jdbc.update("""
                    UPDATE fasearch_system.restore_control SET session_epoch = ?, operation_id = ?
                    WHERE store_id = ? AND operation_id IS NULL
                    """, epoch, operationId, binding.id()) != 1) {
                throw new IOException("RESTORE_CONTROL_CONFLICT");
            }
            binding = new Binding(binding.id(), epoch, operationId);
        }
    }

    void disarm(UUID operationId) throws IOException {
        verifyMount(binding);
        if (jdbc.update("""
                UPDATE fasearch_system.restore_control SET operation_id = NULL WHERE store_id = ? AND operation_id = ?
                """, binding.id(), operationId) != 1) {
            throw new IOException("RESTORE_CONTROL_CONFLICT");
        }
        binding = new Binding(binding.id(), binding.epoch(), null);
    }

    private void initialize(UUID epoch, UUID operationId) throws IOException {
        UUID id = UUID.randomUUID();
        files.writeControl(STORE_FILE, id.toString());
        jdbc.update("""
                INSERT INTO fasearch_system.restore_control (store_id, session_epoch, operation_id) VALUES (?, ?, ?)
                """, id, epoch, operationId);
        binding = new Binding(id, epoch, operationId);
    }

    private void verifyMount(Binding expected) throws IOException {
        if (!Objects.equals(readId(STORE_FILE), expected.id())) {
            throw new IOException("RESTORE_CONTROL_MOUNT_MISMATCH");
        }
    }

    private UUID readId(String file) throws IOException {
        String value = files.readControl(file);
        return value == null ? null : UUID.fromString(value);
    }

    private record Binding(UUID id, UUID epoch, UUID operation) {}
}
