package com.springboot.fasearch.modules.system.config;

import java.nio.file.Path;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import lombok.Getter;

@Component
@Getter
public class SystemBackupProperties {

    private final Path backupDir;
    private final String pgDumpBin;
    private final String pgRestoreBin;
    private final String psqlBin;
    private final boolean restoreEnabled;
    private final int retentionCount;
    private final boolean autoEnabled;
    private final String autoCron;
    private final int timeoutSeconds;
    private final Path dataDir;
    private final String appVersion;
    private final String buildTime;

    public SystemBackupProperties(String backupDir, String pgDumpBin, String pgRestoreBin,
            int retentionCount, boolean autoEnabled, String autoCron, int timeoutSeconds, String dataDir,
            String appVersion, String buildTime) {
        this(backupDir, pgDumpBin, pgRestoreBin, retentionCount, autoEnabled, autoCron, timeoutSeconds,
                dataDir, appVersion, buildTime, "/usr/bin/psql", false);
    }

    @Autowired
    public SystemBackupProperties(
            @Value("${fasearch.backup.dir:/var/lib/fasearch/backups}") String backupDir,
            @Value("${fasearch.backup.pg-dump-bin:/usr/bin/pg_dump}") String pgDumpBin,
            @Value("${fasearch.backup.pg-restore-bin:/usr/bin/pg_restore}") String pgRestoreBin,
            @Value("${fasearch.backup.retention-count:7}") int retentionCount,
            @Value("${fasearch.backup.auto-enabled:false}") boolean autoEnabled,
            @Value("${fasearch.backup.auto-cron:0 0 3 * * *}") String autoCron,
            @Value("${fasearch.backup.timeout-seconds:600}") int timeoutSeconds,
            @Value("${fasearch.system.data-dir:${product.image.upload-dir:uploads/products}}") String dataDir,
            @Value("${fasearch.system.app-version:0.0.1-SNAPSHOT}") String appVersion,
            @Value("${fasearch.system.build-time:}") String buildTime,
            @Value("${fasearch.backup.psql-bin:/usr/bin/psql}") String psqlBin,
            @Value("${fasearch.backup.restore-enabled:false}") boolean restoreEnabled) {
        this.backupDir = Path.of(backupDir).toAbsolutePath().normalize();
        this.pgDumpBin = pgDumpBin;
        this.pgRestoreBin = pgRestoreBin;
        this.psqlBin = psqlBin;
        this.restoreEnabled = restoreEnabled;
        this.retentionCount = Math.max(1, retentionCount);
        this.autoEnabled = autoEnabled;
        this.autoCron = autoCron;
        this.timeoutSeconds = Math.max(10, timeoutSeconds);
        this.dataDir = Path.of(dataDir).toAbsolutePath().normalize();
        this.appVersion = appVersion;
        this.buildTime = buildTime == null ? "" : buildTime.trim();
    }
}
