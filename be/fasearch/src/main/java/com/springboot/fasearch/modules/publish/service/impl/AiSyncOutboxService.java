package com.springboot.fasearch.modules.publish.service.impl;

import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.springboot.fasearch.modules.product.entity.Product;
import com.springboot.fasearch.modules.publish.ProductPublishedEvent;
import com.springboot.fasearch.modules.publish.entity.AiSyncOperation;
import com.springboot.fasearch.modules.publish.repository.ProductAiSyncRepository;

import lombok.RequiredArgsConstructor;

/**
 * Coalescing outbox writer for AI index sync jobs. Ensures at most one pending row per product
 * (newest operation and version win) and triggers after-commit processing in the same transaction.
 */
@Service
@RequiredArgsConstructor
public class AiSyncOutboxService {

    private final ProductAiSyncRepository aiSyncRepository;
    private final ApplicationEventPublisher eventPublisher;

    /** Increments and returns the product's publication version for an index-relevant mutation. */
    public long bumpVersion(Product product) {
        long next = (product.getPublicationVersion() == null ? 0L : product.getPublicationVersion()) + 1L;
        product.setPublicationVersion(next);
        return next;
    }

    /** Enqueues a coalesced UPSERT job in the current transaction and fires the after-commit event. */
    @Transactional
    public void enqueueUpsert(Long productId, Long version) {
        enqueue(productId, version, AiSyncOperation.UPSERT, true);
    }

    /** Enqueues a coalesced DELETE job in the current transaction and fires the after-commit event. */
    @Transactional
    public void enqueueDelete(Long productId, Long version) {
        enqueue(productId, version, AiSyncOperation.DELETE, true);
    }

    /** Enqueues a coalesced job for batch reindex without firing immediate synchronous sync events. */
    @Transactional
    public void enqueueBatchUpsert(Long productId, Long version) {
        enqueue(productId, version, AiSyncOperation.UPSERT, false);
    }

    /** Enqueues a reconcile job only when no identical operation is already PENDING or RUNNING. */
    @Transactional
    public boolean enqueueReconcileIfNotInFlight(Long productId, Long version, AiSyncOperation operation) {
        long safeVersion = version == null ? 1L : version;
        return aiSyncRepository.upsertIfNotInFlight(productId, safeVersion, operation.name()) > 0;
    }

    public boolean hasSyncRecord(Long productId) {
        return aiSyncRepository.existsById(productId);
    }

    private void enqueue(Long productId, Long version, AiSyncOperation operation, boolean publishAfterCommitEvent) {
        long safeVersion = version == null ? 1L : version;
        aiSyncRepository.upsertJob(productId, safeVersion, operation.name());
        if (publishAfterCommitEvent) {
            eventPublisher.publishEvent(new ProductPublishedEvent(productId));
        }
    }
}
