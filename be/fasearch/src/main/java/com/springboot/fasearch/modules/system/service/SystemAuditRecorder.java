package com.springboot.fasearch.modules.system.service;

import java.util.LinkedHashMap;
import java.util.Map;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;

import lombok.RequiredArgsConstructor;

@Component
@RequiredArgsConstructor
public class SystemAuditRecorder {
    public record ActorSnapshot(Long accountId, String username, String role) {
        public static ActorSnapshot system() {
            return new ActorSnapshot(null, "SYSTEM", "SYSTEM");
        }
    }

    enum Action { CREATE, DOWNLOAD, RESTORE, DELETE }
    enum Outcome { RUNNING, COMPLETED, FAILED }

    private final JdbcTemplate jdbc;
    private final ObjectMapper json = new ObjectMapper();

    void record(ActorSnapshot actor, Action action, Long backupId, String fileName, Outcome outcome, String operation) {
        var changes = new LinkedHashMap<String, Map<String, String>>();
        changes.put("status", Map.of("after", outcome.name()));
        if (operation != null) {
            changes.put("operation", Map.of("after", operation));
        }
        try {
            jdbc.update("""
                    INSERT INTO fasearch_system.backup_audit
                        (actor_id, actor_username, actor_role, action, object_type, object_id, object_label, changes)
                    VALUES (?, ?, ?, ?, 'SYSTEM_BACKUP', ?, ?, CAST(? AS jsonb))
                    """, actor.accountId(), actor.username(), actor.role(), action.name(), backupId.toString(), fileName,
                    json.writeValueAsString(changes));
        } catch (RuntimeException | JsonProcessingException ex) {
            throw new AppException(ErrorCode.AUDIT_FAILED);
        }
    }
}
