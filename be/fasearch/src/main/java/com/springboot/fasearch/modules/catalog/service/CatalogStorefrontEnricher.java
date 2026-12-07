package com.springboot.fasearch.modules.catalog.service;

import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.springboot.fasearch.modules.catalog.dto.response.PublicProductAttributeRes;
import com.springboot.fasearch.modules.product.dto.response.ProductDetailRes;
import com.springboot.fasearch.modules.product.dto.response.ProductRes;
import com.springboot.fasearch.modules.product.entity.Product;
import com.springboot.fasearch.modules.product.repository.ProductRepository;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/** Adds localized names/descriptions, spec list and size-chart flag to storefront product responses. */
@Slf4j
@Service
@RequiredArgsConstructor
public class CatalogStorefrontEnricher {

    private final ProductRepository productRepository;
    private final ProductTranslationService translationService;
    private final ProductAttributeService attributeService;
    private final SizeChartService sizeChartService;

    /** Replaces productName with the translation of {@code lang}; falls back to VI when none exists. */
    @Transactional(readOnly = true)
    public void localizeList(List<ProductRes> items, String lang) {
        if (items == null || items.isEmpty() || "vi".equals(CatalogTaxonomyService.normalizeLang(lang))) {
            return;
        }
        List<Long> ids = items.stream().map(ProductRes::getId).toList();
        List<Product> products = productRepository.findAllById(ids);
        Map<Long, ProductTranslationService.LocalizedText> map = translationService.resolveLocalizedMap(products, lang);
        for (ProductRes item : items) {
            ProductTranslationService.LocalizedText text = map.get(item.getId());
            if (text != null && text.productName() != null && !text.productName().isBlank()) {
                item.setProductName(text.productName());
            }
        }
    }

    @Transactional(readOnly = true)
    public void enrichDetail(ProductDetailRes detail, String lang, boolean localize) {
        if (detail == null || detail.getId() == null) {
            return;
        }
        String effective = CatalogTaxonomyService.normalizeLang(lang);
        List<PublicProductAttributeRes> attributes = attributeService.getPublicAttributes(detail.getId(), effective);
        detail.setAttributes(attributes);
        detail.setHasSizeChart(sizeChartService.getForProduct(detail.getId()).isPresent());
        if (localize && !"vi".equals(effective)) {
            productRepository.findById(detail.getId()).ifPresent(product -> {
                ProductTranslationService.LocalizedText text = translationService.resolveLocalized(product, effective);
                if (text.productName() != null && !text.productName().isBlank()) {
                    detail.setProductName(text.productName());
                }
                if (text.description() != null && !text.description().isBlank()) {
                    detail.setDescription(text.description());
                }
            });
        }
    }

    /** Called after staff edit a product so locked translations get flagged and unlocked ones re-queued. */
    public void afterProductUpdated(Long productId) {
        try {
            translationService.onProductSourceChanged(productId);
        } catch (RuntimeException e) {
            log.warn("Catalog translation hook deferred for product [{}]: {}", productId, e.getMessage());
        }
    }
}
