package com.springboot.fasearch.modules.publish;

import java.util.List;

import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import com.springboot.fasearch.modules.system.service.RestoreMaintenance;

import com.springboot.fasearch.modules.publish.entity.AiSyncStatus;
import com.springboot.fasearch.modules.publish.entity.ProductAiSync;
import com.springboot.fasearch.modules.publish.repository.ProductAiSyncRepository;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

@Slf4j
@Component
@RequiredArgsConstructor
public class AiSyncBootRecovery implements ApplicationRunner {

    private final ProductAiSyncRepository aiSyncRepository;
    private final RestoreMaintenance maintenance;
    private final PlatformTransactionManager transactions;
    private boolean recovered;

    @Override
    public void run(ApplicationArguments args) {
        recover();
    }

    @Scheduled(fixedDelay = 30000, initialDelay = 30000)
    public synchronized void recover() {
        if (recovered) {
            return;
        }
        try (var lease = maintenance.enter()) {
            if (lease != null) {
                new TransactionTemplate(transactions).executeWithoutResult(status -> recoverJobs());
                recovered = true;
            }
        }
    }

    private void recoverJobs() {
        List<ProductAiSync> stuck = aiSyncRepository.findByStatus(AiSyncStatus.RUNNING);
        for (ProductAiSync sync : stuck) {
            sync.setStatus(AiSyncStatus.PENDING);
            sync.setLastError("Worker interrupted; re-queued on boot");
            aiSyncRepository.save(sync);
        }
        if (!stuck.isEmpty()) {
            log.info("Re-queued {} interrupted AI sync job(s)", stuck.size());
        }
    }
}
