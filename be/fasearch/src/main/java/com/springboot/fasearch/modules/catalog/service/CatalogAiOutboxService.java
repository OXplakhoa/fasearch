package com.springboot.fasearch.modules.catalog.service;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.transaction.annotation.Transactional;

import com.springboot.fasearch.modules.catalog.dto.response.BatchEnqueueRes;
import com.springboot.fasearch.modules.catalog.dto.response.CatalogAiJobRes;
import com.springboot.fasearch.modules.catalog.entity.CatalogAiJob;
import com.springboot.fasearch.modules.catalog.entity.CatalogAiJobStatus;
import com.springboot.fasearch.modules.catalog.entity.CatalogAiJobType;
import com.springboot.fasearch.modules.catalog.provider.AiProviderNotConfiguredException;
import com.springboot.fasearch.modules.catalog.provider.AttributeEnrichmentProvider;
import com.springboot.fasearch.modules.catalog.provider.ProductTranslationProvider;
import com.springboot.fasearch.modules.catalog.repository.CatalogAiJobRepository;
import com.springboot.fasearch.modules.product.entity.Product;
import com.springboot.fasearch.modules.product.repository.ProductRepository;
import com.springboot.fasearch.modules.system.service.RestoreMaintenance;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

@Slf4j
@Service
@RequiredArgsConstructor
public class CatalogAiOutboxService {

    private final CatalogAiJobRepository jobRepository;
    private final ProductRepository productRepository;
    private final CatalogTaxonomyService taxonomyService;
    private final ProductAttributeService attributeService;
    private final ProductTranslationService translationService;
    private final AttributeEnrichmentProvider enrichmentProvider;
    private final ProductTranslationProvider translationProvider;
    private final RestoreMaintenance maintenance;
    private final PlatformTransactionManager transactionManager;

    @Value("${catalog.ai.reconcile-enabled:true}")
    private boolean reconcileEnabled;

    @Transactional
    public BatchEnqueueRes enqueueEnrichment(Long productId) {
        Product product = productRepository.findById(productId)
                .orElseThrow(() -> new com.springboot.fasearch.exception.AppException(
                        com.springboot.fasearch.exception.ErrorCode.PRODUCT_NOT_FOUND));
        String hash = ProductTranslationService.computeSourceHash(product);
        translationService.upsertPendingJob(product.getId(), CatalogAiJobType.ENRICH_ATTRIBUTES, hash);
        long pending = jobRepository.countByStatus(CatalogAiJobStatus.PENDING);
        return BatchEnqueueRes.builder()
                .enqueuedCount(1)
                .pendingCount(pending)
                .geminiConfigured(enrichmentProvider.isConfigured())
                .build();
    }

    @Transactional(readOnly = true)
    public List<CatalogAiJobRes> listJobs(Long productId) {
        List<CatalogAiJob> jobs = productId != null
                ? jobRepository.findByProductIdOrderByJobTypeAsc(productId)
                : jobRepository.findTop20ByStatusOrderByUpdatedAtAsc(CatalogAiJobStatus.PENDING);
        return jobs.stream()
                .map(j -> CatalogAiJobRes.builder()
                        .id(j.getId())
                        .productId(j.getProductId())
                        .jobType(j.getJobType().name())
                        .status(j.getStatus().name())
                        .attempts(j.getAttempts())
                        .lastError(j.getLastError())
                        .updatedAt(j.getUpdatedAt())
                        .build())
                .toList();
    }

    @Scheduled(fixedDelayString = "${catalog.ai.reconcile-interval-ms:30000}",
            initialDelayString = "${catalog.ai.reconcile-initial-delay-ms:20000}")
    public void scheduledReconcile() {
        if (!reconcileEnabled) {
            return;
        }
        try (var lease = maintenance.enter()) {
            if (lease != null) {
                processPendingBatch();
            }
        }
    }

    public void processPendingBatch() {
        for (CatalogAiJob job : jobRepository.findTop20ByStatusOrderByUpdatedAtAsc(CatalogAiJobStatus.PENDING)) {
            try {
                processJob(job.getId());
            } catch (RuntimeException e) {
                log.warn("Catalog AI job [{}] deferred: {}", job.getId(), e.getMessage());
            }
        }
    }

    /** Runs one job in its own transaction (called from the scheduler, so no proxy: explicit template). */
    public void processJob(Long jobId) {
        TransactionTemplate template = new TransactionTemplate(transactionManager);
        template.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        template.executeWithoutResult(status -> runJob(jobId));
    }

    void runJob(Long jobId) {
        CatalogAiJob job = jobRepository.findByIdForUpdate(jobId).orElse(null);
        if (job == null || job.getStatus() == CatalogAiJobStatus.READY) {
            return;
        }
        Product product = productRepository.findById(job.getProductId()).orElse(null);
        if (product == null || Boolean.TRUE.equals(product.getIsDeleted())) {
            job.setStatus(CatalogAiJobStatus.FAILED);
            job.setLastError("Sản phẩm không tồn tại hoặc đã bị xóa.");
            job.setUpdatedAt(LocalDateTime.now());
            jobRepository.save(job);
            return;
        }

        boolean configured = job.getJobType() == CatalogAiJobType.ENRICH_ATTRIBUTES
                ? enrichmentProvider.isConfigured()
                : translationProvider.isConfigured();
        if (!configured) {
            job.setStatus(CatalogAiJobStatus.PENDING);
            job.setLastError("GEMINI_API_KEY chưa được cấu hình; đang chờ.");
            job.setUpdatedAt(LocalDateTime.now());
            jobRepository.save(job);
            return;
        }

        job.setStatus(CatalogAiJobStatus.RUNNING);
        job.setAttempts(job.getAttempts() + 1);
        job.setUpdatedAt(LocalDateTime.now());
        jobRepository.saveAndFlush(job);

        try {
            if (job.getJobType() == CatalogAiJobType.ENRICH_ATTRIBUTES) {
                var lookup = taxonomyService.loadLookup();
                Map<String, AttributeEnrichmentProvider.AttributeSuggestion> suggestions =
                        enrichmentProvider.suggestAttributes(product, lookup.definitions(), lookup.allValues());
                attributeService.applyAiSuggestions(product.getId(), suggestions);
            } else {
                Set<String> targets = translationService.unlockedTargetLangs(product.getId());
                if (!targets.isEmpty()) {
                    Map<String, ProductTranslationProvider.TranslationSuggestion> generated =
                            translationProvider.translate(product, targets, ProductTranslationService.protectedTokens(product));
                    translationService.applyAiTranslations(product.getId(), generated);
                }
            }
            job.setStatus(CatalogAiJobStatus.READY);
            job.setLastError(null);
        } catch (AiProviderNotConfiguredException e) {
            job.setStatus(CatalogAiJobStatus.PENDING);
            job.setLastError(e.getMessage());
        } catch (RuntimeException e) {
            job.setStatus(CatalogAiJobStatus.FAILED);
            job.setLastError("AI job failed: " + e.getMessage());
        }
        job.setUpdatedAt(LocalDateTime.now());
        jobRepository.save(job);
    }
}
