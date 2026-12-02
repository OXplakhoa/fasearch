package com.springboot.fasearch.modules.system.service;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import com.springboot.fasearch.modules.system.config.SystemBackupProperties;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

@Slf4j
@Component
@RequiredArgsConstructor
public class ScheduledAutoBackupTask {

    private final SystemBackupProperties properties;
    private final SystemBackupService backupService;

    @Scheduled(cron = "${fasearch.backup.auto-cron:0 0 3 * * *}")
    public void runScheduledBackup() {
        if (!properties.isAutoEnabled()) {
            return;
        }
        try {
            backupService.startAutomaticBackup();
        } catch (Exception e) {
            log.warn("Scheduled auto backup skipped or failed");
        }
    }
}
