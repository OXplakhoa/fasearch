package com.springboot.fasearch.modules.system.service;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import com.springboot.fasearch.modules.system.service.JdbcUrlParser.DbTarget;

public final class PgProcessCommandBuilder {
    public record ProcessSpec(List<String> command, Map<String, String> env) {
        @Override
        public String toString() {
            return "PostgreSQL process";
        }
    }

    private PgProcessCommandBuilder() {
    }

    static ProcessSpec buildDump(String bin, DbTarget target, String user, String password,
            Path output, String snapshot) {
        var args = new ArrayList<>(List.of(bin, "--format=custom",
                "--no-owner", "--no-privileges", "--exclude-schema=fasearch_system", "--no-password",
                "--file", output.toString()));
        if (snapshot != null) {
            args.add("--snapshot=" + snapshot);
        }
        args.addAll(connection(target, user));
        return new ProcessSpec(List.copyOf(args), environment(password, "fasearch-backup"));
    }

    static ProcessSpec renderReplay(String bin, Path archive, Path sql) {
        return new ProcessSpec(List.of(bin, "--clean", "--if-exists", "--no-owner", "--no-privileges",
                "--exit-on-error", "--file", sql.toString(), archive.toString()), Map.of());
    }

    static ProcessSpec replay(String bin, DbTarget target, String user, String password, Path sql,
            java.util.UUID operationId, String applicationName) {
        var args = new ArrayList<>(List.of(bin, "--no-psqlrc", "--no-password", "--single-transaction",
                "--set=ON_ERROR_STOP=1", "--file", sql.toString(), "--command",
                "INSERT INTO fasearch_system.restore_commit_receipt (operation_id) VALUES ('" + operationId + "')"));
        args.addAll(connection(target, user));
        return new ProcessSpec(List.copyOf(args), environment(password, applicationName));
    }

    static ProcessSpec preflight(String bin, Path archive) {
        return new ProcessSpec(List.of(bin, "--exit-on-error", "--file=/dev/null", archive.toString()), Map.of());
    }

    private static List<String> connection(DbTarget target, String user) {
        if (user == null || user.isBlank()) {
            throw new IllegalArgumentException("BACKUP_USER_MISSING");
        }
        return List.of("-h", target.host(), "-p", Integer.toString(target.port()), "-U", user, "-d", target.database());
    }

    private static Map<String, String> environment(String password, String applicationName) {
        return Map.of("PGPASSWORD", password == null ? "" : password, "PGCONNECT_TIMEOUT", "15",
                "PGAPPNAME", applicationName);
    }
}
