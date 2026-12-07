package com.springboot.fasearch.modules.catalog.service;

import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

import com.springboot.fasearch.modules.publish.ProductPublishedEvent;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

@Slf4j
@Component
@RequiredArgsConstructor
public class CatalogProductEventListener {

    private final ProductTranslationService translationService;

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void onPublished(ProductPublishedEvent event) {
        safeHandle(event.productId());
    }

    private void safeHandle(Long productId) {
        if (productId == null) {
            return;
        }
        try {
            translationService.onProductSourceChanged(productId);
        } catch (RuntimeException e) {
            log.warn("Catalog enrichment/translation hook deferred for product [{}]: {}", productId, e.getMessage());
        }
    }
}
