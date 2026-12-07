package com.springboot.fasearch.modules.publish;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import com.springboot.fasearch.modules.publish.service.impl.AiSyncIndexMaintenanceService;
import com.springboot.fasearch.modules.system.service.RestoreMaintenance;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/**
 * Nightly AI index reconciliation (default 03:17 local time): detects missing published products
 * and orphan Qdrant entries and enqueues them through the durable outbox.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class AiSyncNightlyReconciler {

    private final AiSyncIndexMaintenanceService maintenanceService;
    private final RestoreMaintenance restoreMaintenance;

    @Scheduled(cron = "${publish.ai.nightly-reconcile-cron:0 17 3 * * *}")
    public void runNightlyReconcile() {
        try (var lease = restoreMaintenance.enter()) {
            if (lease == null) {
                return;
            }
            var result = maintenanceService.reconcileIndex();
            if (result.isSkippedAlreadyRunning()) {
                log.info("Nightly AI index reconcile skipped: already running");
            } else {
                log.info("Nightly AI index reconcile finished: missingEnqueued={}, orphanEnqueued={}",
                        result.getMissingEnqueued(), result.getOrphanEnqueued());
            }
        } catch (RuntimeException e) {
            log.warn("Nightly AI index reconcile failed: {}", e.getMessage());
        }
    }
}
