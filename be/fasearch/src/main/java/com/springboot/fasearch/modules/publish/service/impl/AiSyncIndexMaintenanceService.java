package com.springboot.fasearch.modules.publish.service.impl;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.atomic.AtomicBoolean;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import com.springboot.fasearch.modules.product.entity.Product;
import com.springboot.fasearch.modules.product.repository.ProductRepository;
import com.springboot.fasearch.modules.publish.client.FashionAiPublishClient;
import com.springboot.fasearch.modules.publish.dto.response.AiReconcileRes;
import com.springboot.fasearch.modules.publish.dto.response.AiReindexRes;
import com.springboot.fasearch.modules.publish.entity.AiSyncOperation;
import com.springboot.fasearch.modules.publish.entity.PublicationStatus;

/**
 * Batch maintenance for the AI vector index: full reindex of published products and nightly
 * diff reconciliation between Postgres and Qdrant. Uses short per-batch transactions so live
 * storefront traffic is never blocked.
 */
@Service
public class AiSyncIndexMaintenanceService {

    static final int DEFAULT_BATCH_SIZE = 100;

    private final ProductRepository productRepository;
    private final AiSyncOutboxService aiSyncOutboxService;
    private final FashionAiPublishClient aiPublishClient;
    private final TransactionTemplate transactions;
    private final int batchSize;
    private final AtomicBoolean reconcileRunning = new AtomicBoolean(false);

    @Autowired
    public AiSyncIndexMaintenanceService(
            ProductRepository productRepository,
            AiSyncOutboxService aiSyncOutboxService,
            FashionAiPublishClient aiPublishClient,
            PlatformTransactionManager transactionManager) {
        this(productRepository, aiSyncOutboxService, aiPublishClient,
                new TransactionTemplate(transactionManager), DEFAULT_BATCH_SIZE);
    }

    public AiSyncIndexMaintenanceService(
            ProductRepository productRepository,
            AiSyncOutboxService aiSyncOutboxService,
            FashionAiPublishClient aiPublishClient,
            TransactionTemplate transactions,
            int batchSize) {
        this.productRepository = productRepository;
        this.aiSyncOutboxService = aiSyncOutboxService;
        this.aiPublishClient = aiPublishClient;
        this.transactions = transactions;
        this.batchSize = Math.max(1, batchSize);
    }

    /** Enqueues UPSERT jobs in batches for every currently published product. */
    public AiReindexRes enqueueFullReindex() {
        long afterId = 0L;
        long enqueued = 0L;
        int batches = 0;
        while (true) {
            final long cursor = afterId;
            List<Object[]> rows = productRepository.findPublishedSyncBatch(cursor, batchSize);
            if (rows.isEmpty()) {
                break;
            }
            Long lastId = transactions.execute(status -> {
                long batchLast = cursor;
                for (Object[] row : rows) {
                    long productId = ((Number) row[0]).longValue();
                    long version = ((Number) row[1]).longValue();
                    aiSyncOutboxService.enqueueBatchUpsert(productId, version);
                    batchLast = productId;
                }
                return batchLast;
            });
            enqueued += rows.size();
            batches++;
            afterId = lastId == null ? cursor : lastId;
            if (rows.size() < batchSize) {
                break;
            }
        }
        return AiReindexRes.builder().enqueuedCount(enqueued).batches(batches).build();
    }

    /**
     * Compares published Postgres product IDs against the AI index and enqueues UPSERT for missing
     * products and DELETE for orphans. Never runs two reconciles concurrently in the same process.
     */
    public AiReconcileRes reconcileIndex() {
        if (!reconcileRunning.compareAndSet(false, true)) {
            return AiReconcileRes.builder().skippedAlreadyRunning(true).build();
        }
        try {
            // Query the AI service outside any DB transaction to avoid holding locks over HTTP.
            Set<Long> indexedIds = aiPublishClient.listIndexedProductIds();
            Map<Long, Long> publishedVersions = loadAllPublishedVersions();

            List<Map.Entry<Long, Long>> missing = new ArrayList<>();
            for (Map.Entry<Long, Long> entry : publishedVersions.entrySet()) {
                if (!indexedIds.contains(entry.getKey())) {
                    missing.add(entry);
                }
            }
            List<Long> orphans = new ArrayList<>();
            for (Long id : indexedIds) {
                if (!publishedVersions.containsKey(id)) {
                    orphans.add(id);
                }
            }

            long missingEnqueued = enqueueMissingInBatches(missing);
            long orphanEnqueued = enqueueOrphansInBatches(orphans);
            return AiReconcileRes.builder()
                    .missingEnqueued(missingEnqueued)
                    .orphanEnqueued(orphanEnqueued)
                    .skippedAlreadyRunning(false)
                    .build();
        } finally {
            reconcileRunning.set(false);
        }
    }

    private Map<Long, Long> loadAllPublishedVersions() {
        Map<Long, Long> published = new LinkedHashMap<>();
        long afterId = 0L;
        while (true) {
            List<Object[]> rows = productRepository.findPublishedSyncBatch(afterId, batchSize);
            if (rows.isEmpty()) {
                break;
            }
            for (Object[] row : rows) {
                long productId = ((Number) row[0]).longValue();
                long version = ((Number) row[1]).longValue();
                published.put(productId, version);
                afterId = productId;
            }
            if (rows.size() < batchSize) {
                break;
            }
        }
        return published;
    }

    private long enqueueMissingInBatches(List<Map.Entry<Long, Long>> missing) {
        long count = 0L;
        for (int i = 0; i < missing.size(); i += batchSize) {
            List<Map.Entry<Long, Long>> chunk = missing.subList(i, Math.min(i + batchSize, missing.size()));
            Long batchCount = transactions.execute(status -> {
                long queued = 0L;
                for (Map.Entry<Long, Long> entry : chunk) {
                    if (aiSyncOutboxService.enqueueReconcileIfNotInFlight(
                            entry.getKey(), entry.getValue(), AiSyncOperation.UPSERT)) {
                        queued++;
                    }
                }
                return queued;
            });
            count += batchCount == null ? 0L : batchCount;
        }
        return count;
    }

    private long enqueueOrphansInBatches(List<Long> orphans) {
        long count = 0L;
        for (int i = 0; i < orphans.size(); i += batchSize) {
            List<Long> chunk = orphans.subList(i, Math.min(i + batchSize, orphans.size()));
            Long batchCount = transactions.execute(status -> {
                long queued = 0L;
                for (Long productId : chunk) {
                    // Skip if published concurrently between index read and batch write.
                    Product live = productRepository.findById(productId).orElse(null);
                    if (live != null && !Boolean.TRUE.equals(live.getIsDeleted())
                            && live.getPublicationStatus() == PublicationStatus.PUBLISHED) {
                        continue;
                    }
                    long version = productRepository.findPublicationVersionIncludingDeleted(productId).orElse(1L);
                    if (aiSyncOutboxService.enqueueReconcileIfNotInFlight(
                            productId, version, AiSyncOperation.DELETE)) {
                        queued++;
                    }
                }
                return queued;
            });
            count += batchCount == null ? 0L : batchCount;
        }
        return count;
    }
}
