package com.springboot.fasearch.modules.system.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.file.Path;
import java.util.UUID;

import org.junit.jupiter.api.Test;

import com.springboot.fasearch.modules.system.service.JdbcUrlParser.DbTarget;
import com.springboot.fasearch.modules.system.service.PgProcessCommandBuilder.ProcessSpec;

class PgProcessCommandBuilderTest {

    @Test
    void dumpPassesPasswordOnlyInEnvironmentAndNeverInArgv() {
        String secret = "Sup3r$ecretPw!";
        ProcessSpec spec = PgProcessCommandBuilder.buildDump(
                "/usr/bin/pg_dump",
                new DbTarget("127.0.0.1", 55499, "fasearch"),
                "dbuser",
                secret,
                Path.of("/var/lib/fasearch/backups/test.dump"), "snapshot-id");

        assertFalse(spec.command().stream().anyMatch(arg -> arg.contains(secret)));
        assertTrue(spec.command().contains("--format=custom"));
        assertTrue(spec.command().contains("--no-owner"));
        assertTrue(spec.command().contains("--no-privileges"));
        assertEquals("/usr/bin/pg_dump", spec.command().getFirst());
        assertEquals(secret, spec.env().get("PGPASSWORD"));
        assertEquals("15", spec.env().get("PGCONNECT_TIMEOUT"));
        assertTrue(spec.command().contains("--exclude-schema=fasearch_system"));
        assertTrue(spec.command().contains("--snapshot=snapshot-id"));
        assertFalse(spec.toString().contains(secret));
    }

    @Test
    void rendersCleanReplayAndCommitsTheReceiptInTheSamePsqlTransaction() {
        var replayPath = Path.of("/var/lib/fasearch/backups/replay.part");
        ProcessSpec render = PgProcessCommandBuilder.renderReplay(
                "/usr/bin/pg_restore", Path.of("/var/lib/fasearch/backups/test.dump"), replayPath);
        assertTrue(render.command().containsAll(java.util.List.of("--clean", "--if-exists", "--exit-on-error",
                "--no-owner", "--no-privileges", replayPath.toString())));
        assertTrue(render.env().isEmpty());

        String fixturePassword = "restore-fixture";
        UUID operation = UUID.randomUUID();
        ProcessSpec replay = PgProcessCommandBuilder.replay("/usr/bin/psql",
                new DbTarget("localhost", 5432, "fasearch"), "dbuser", fixturePassword,
                replayPath, operation, "test-restore");
        assertTrue(replay.command().containsAll(java.util.List.of("--no-psqlrc", "--single-transaction",
                "--set=ON_ERROR_STOP=1", "--file", replayPath.toString(), "--command")));
        assertTrue(replay.command().indexOf("--file") < replay.command().indexOf("--command"));
        assertTrue(replay.command().stream().anyMatch(arg ->
                arg.startsWith("INSERT INTO fasearch_system.restore_commit_receipt") && arg.contains(operation.toString())));
        assertFalse(replay.command().stream().anyMatch(arg -> arg.contains(fixturePassword)));
        assertEquals(fixturePassword, replay.env().get("PGPASSWORD"));
    }
}
