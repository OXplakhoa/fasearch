package com.springboot.fasearch.modules.catalog.service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.catalog.dto.request.TranslationUpdateReq;
import com.springboot.fasearch.modules.catalog.dto.response.AdminProductTranslationRes;
import com.springboot.fasearch.modules.catalog.dto.response.BatchEnqueueRes;
import com.springboot.fasearch.modules.catalog.entity.CatalogAiJob;
import com.springboot.fasearch.modules.catalog.entity.CatalogAiJobStatus;
import com.springboot.fasearch.modules.catalog.entity.CatalogAiJobType;
import com.springboot.fasearch.modules.catalog.entity.ProductTranslation;
import com.springboot.fasearch.modules.catalog.provider.ProductTranslationProvider;
import com.springboot.fasearch.modules.catalog.repository.CatalogAiJobRepository;
import com.springboot.fasearch.modules.catalog.repository.ProductTranslationRepository;
import com.springboot.fasearch.modules.product.entity.Product;
import com.springboot.fasearch.modules.product.repository.ProductRepository;
import com.springboot.fasearch.modules.publish.entity.PublicationStatus;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class ProductTranslationService {

    public static final Set<String> SUPPORTED_TRANSLATION_LANGS = Set.of("en", "ja");

    private final ProductRepository productRepository;
    private final ProductTranslationRepository translationRepository;
    private final CatalogAiJobRepository jobRepository;
    private final ProductTranslationProvider translationProvider;

    public static String computeSourceHash(Product product) {
        String payload = (product.getProductName() == null ? "" : product.getProductName().trim())
                + "\n"
                + (product.getDescription() == null ? "" : product.getDescription().trim());
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(payload.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    public static List<String> protectedTokens(Product product) {
        List<String> tokens = new ArrayList<>();
        if (product.getBrand() != null && product.getBrand().getName() != null && !product.getBrand().getName().isBlank()) {
            tokens.add(product.getBrand().getName().trim());
        }
        if (product.getModelCode() != null && !product.getModelCode().isBlank()) {
            tokens.add(product.getModelCode().trim());
        }
        return tokens;
    }

    @Transactional(readOnly = true)
    public AdminProductTranslationRes getAdminTranslations(Long productId) {
        Product product = requireProduct(productId);
        List<ProductTranslation> rows = translationRepository.findByProduct_IdOrderByLangAsc(product.getId());
        Map<String, ProductTranslation> byLang = new HashMap<>();
        for (ProductTranslation row : rows) {
            byLang.put(row.getLang(), row);
        }
        CatalogAiJob job = jobRepository.findByProductIdAndJobType(product.getId(), CatalogAiJobType.TRANSLATE_PRODUCT)
                .orElse(null);

        return AdminProductTranslationRes.builder()
                .productId(product.getId())
                .viName(product.getProductName())
                .viDescription(product.getDescription())
                .brandName(product.getBrand() != null ? product.getBrand().getName() : null)
                .modelCode(product.getModelCode())
                .en(toEntry("en", byLang.get("en")))
                .ja(toEntry("ja", byLang.get("ja")))
                .jobStatus(job != null ? job.getStatus().name() : null)
                .jobError(job != null ? job.getLastError() : null)
                .geminiConfigured(translationProvider.isConfigured())
                .build();
    }

    @Transactional
    public AdminProductTranslationRes updateTranslation(Long productId, String rawLang, TranslationUpdateReq req, Long actorId) {
        String lang = normalizeTargetLang(rawLang);
        Product product = requireProduct(productId);
        String sourceHash = computeSourceHash(product);
        LocalDateTime now = LocalDateTime.now();

        ProductTranslation row = translationRepository.findByProduct_IdAndLang(product.getId(), lang)
                .orElseGet(() -> ProductTranslation.builder()
                        .product(product)
                        .lang(lang)
                        .build());

        row.setProductName(blankToNull(req.getProductName()));
        row.setDescription(blankToNull(req.getDescription()));
        // Manual edit locks by default unless staff explicitly unlocks.
        row.setLocked(req.getLocked() != null ? req.getLocked() : Boolean.TRUE);
        row.setNeedsReview(Boolean.FALSE);
        row.setSourceHash(sourceHash);
        row.setUpdatedAt(now);
        row.setUpdatedBy(actorId);
        translationRepository.save(row);

        return getAdminTranslations(productId);
    }

    /**
     * Applies AI-generated translations for unlocked languages only.
     * Locked translations are never overwritten.
     */
    @Transactional
    public void applyAiTranslations(Long productId, Map<String, ProductTranslationProvider.TranslationSuggestion> generated) {
        Product product = productRepository.findById(productId).orElse(null);
        if (product == null || Boolean.TRUE.equals(product.getIsDeleted())) {
            return;
        }
        String sourceHash = computeSourceHash(product);
        LocalDateTime now = LocalDateTime.now();

        for (String lang : SUPPORTED_TRANSLATION_LANGS) {
            ProductTranslationProvider.TranslationSuggestion sug = generated.get(lang);
            if (sug == null || sug.productName() == null || sug.productName().isBlank()) {
                continue;
            }
            ProductTranslation row = translationRepository.findByProduct_IdAndLang(productId, lang)
                    .orElseGet(() -> ProductTranslation.builder()
                            .product(product)
                            .lang(lang)
                            .locked(Boolean.FALSE)
                            .build());
            if (Boolean.TRUE.equals(row.getLocked())) {
                continue;
            }
            row.setProductName(sug.productName().trim());
            row.setDescription(blankToNull(sug.description()));
            row.setNeedsReview(Boolean.FALSE);
            row.setSourceHash(sourceHash);
            row.setUpdatedAt(now);
            translationRepository.save(row);
        }
    }

    /**
     * Handles VI source changes (on save or publish):
     * - Locked translations with changed VI hash are flagged needsReview = true.
     * - Unlocked/missing translations trigger a PENDING TRANSLATE_PRODUCT outbox job.
     * - Also ensures an ENRICH_ATTRIBUTES outbox job is queued if none exists yet.
     */
    @Transactional
    public void onProductSourceChanged(Long productId) {
        Product product = productRepository.findById(productId).orElse(null);
        if (product == null || Boolean.TRUE.equals(product.getIsDeleted())) {
            return;
        }
        String currentHash = computeSourceHash(product);
        List<ProductTranslation> existing = translationRepository.findByProduct_IdOrderByLangAsc(productId);
        Map<String, ProductTranslation> byLang = new HashMap<>();
        for (ProductTranslation row : existing) {
            byLang.put(row.getLang(), row);
        }

        boolean needsTranslationJob = false;
        for (String lang : SUPPORTED_TRANSLATION_LANGS) {
            ProductTranslation row = byLang.get(lang);
            if (row == null) {
                needsTranslationJob = true;
                continue;
            }
            boolean hashChanged = row.getSourceHash() == null || !row.getSourceHash().equals(currentHash);
            if (hashChanged) {
                if (Boolean.TRUE.equals(row.getLocked())) {
                    row.setNeedsReview(Boolean.TRUE);
                    translationRepository.save(row);
                } else {
                    needsTranslationJob = true;
                }
            }
        }

        if (needsTranslationJob) {
            upsertPendingJob(productId, CatalogAiJobType.TRANSLATE_PRODUCT, currentHash);
        }
        if (jobRepository.findByProductIdAndJobType(productId, CatalogAiJobType.ENRICH_ATTRIBUTES).isEmpty()) {
            upsertPendingJob(productId, CatalogAiJobType.ENRICH_ATTRIBUTES, currentHash);
        }
    }

    @Transactional
    public BatchEnqueueRes enqueueForProduct(Long productId) {
        Product product = requireProduct(productId);
        String currentHash = computeSourceHash(product);
        upsertPendingJob(product.getId(), CatalogAiJobType.TRANSLATE_PRODUCT, currentHash);
        long pending = jobRepository.countByStatus(CatalogAiJobStatus.PENDING);
        return BatchEnqueueRes.builder()
                .enqueuedCount(1)
                .pendingCount(pending)
                .geminiConfigured(translationProvider.isConfigured())
                .build();
    }

    @Transactional
    public BatchEnqueueRes enqueueAllPublished() {
        List<Product> published = productRepository.findAll().stream()
                .filter(p -> !Boolean.TRUE.equals(p.getIsDeleted()) && p.getPublicationStatus() == PublicationStatus.PUBLISHED)
                .toList();
        int count = 0;
        for (Product p : published) {
            String hash = computeSourceHash(p);
            upsertPendingJob(p.getId(), CatalogAiJobType.TRANSLATE_PRODUCT, hash);
            count++;
        }
        long pending = jobRepository.countByStatus(CatalogAiJobStatus.PENDING);
        return BatchEnqueueRes.builder()
                .enqueuedCount(count)
                .pendingCount(pending)
                .geminiConfigured(translationProvider.isConfigured())
                .build();
    }

    @Transactional(readOnly = true)
    public Set<String> unlockedTargetLangs(Long productId) {
        List<ProductTranslation> rows = translationRepository.findByProduct_IdOrderByLangAsc(productId);
        Set<String> locked = new LinkedHashSet<>();
        for (ProductTranslation r : rows) {
            if (Boolean.TRUE.equals(r.getLocked())) {
                locked.add(r.getLang());
            }
        }
        Set<String> targets = new LinkedHashSet<>();
        for (String lang : SUPPORTED_TRANSLATION_LANGS) {
            if (!locked.contains(lang)) {
                targets.add(lang);
            }
        }
        return targets;
    }

    @Transactional(readOnly = true)
    public Map<Long, LocalizedText> resolveLocalizedMap(Collection<Product> products, String rawLang) {
        String lang = CatalogTaxonomyService.normalizeLang(rawLang);
        if ("vi".equals(lang) || products == null || products.isEmpty()) {
            return Collections.emptyMap();
        }
        List<Long> ids = products.stream().map(Product::getId).toList();
        List<ProductTranslation> rows = translationRepository.findByProduct_IdInAndLang(ids, lang);
        Map<Long, ProductTranslation> byProduct = new HashMap<>();
        for (ProductTranslation row : rows) {
            byProduct.put(row.getProduct().getId(), row);
        }
        Map<Long, LocalizedText> out = new HashMap<>();
        for (Product p : products) {
            ProductTranslation tr = byProduct.get(p.getId());
            if (tr != null) {
                String name = tr.getProductName() != null && !tr.getProductName().isBlank()
                        ? tr.getProductName()
                        : p.getProductName();
                String desc = tr.getDescription() != null && !tr.getDescription().isBlank()
                        ? tr.getDescription()
                        : p.getDescription();
                out.put(p.getId(), new LocalizedText(name, desc));
            }
        }
        return out;
    }

    public LocalizedText resolveLocalized(Product product, String rawLang) {
        String lang = CatalogTaxonomyService.normalizeLang(rawLang);
        if ("vi".equals(lang)) {
            return new LocalizedText(product.getProductName(), product.getDescription());
        }
        return resolveLocalizedMap(List.of(product), lang)
                .getOrDefault(product.getId(), new LocalizedText(product.getProductName(), product.getDescription()));
    }

    public void upsertPendingJob(Long productId, CatalogAiJobType type, String sourceHash) {
        LocalDateTime now = LocalDateTime.now();
        CatalogAiJob job = jobRepository.findByProductIdAndJobType(productId, type)
                .orElseGet(() -> CatalogAiJob.builder()
                        .productId(productId)
                        .jobType(type)
                        .createdAt(now)
                        .build());
        job.setStatus(CatalogAiJobStatus.PENDING);
        job.setSourceHash(sourceHash);
        if (!translationProvider.isConfigured()) {
            job.setLastError("GEMINI_API_KEY chưa được cấu hình; đang chờ.");
        } else {
            job.setLastError(null);
        }
        job.setUpdatedAt(now);
        jobRepository.save(job);
    }

    private Product requireProduct(Long productId) {
        Product product = productRepository.findById(productId)
                .orElseThrow(() -> new AppException(ErrorCode.PRODUCT_NOT_FOUND));
        if (Boolean.TRUE.equals(product.getIsDeleted())) {
            throw new AppException(ErrorCode.PRODUCT_NOT_FOUND);
        }
        return product;
    }

    private static String normalizeTargetLang(String lang) {
        if (lang == null) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Ngôn ngữ dịch phải là 'en' hoặc 'ja'.");
        }
        String norm = lang.trim().toLowerCase(Locale.ROOT);
        if (!SUPPORTED_TRANSLATION_LANGS.contains(norm)) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Ngôn ngữ dịch chỉ hỗ trợ 'en' hoặc 'ja'.");
        }
        return norm;
    }

    private static AdminProductTranslationRes.Entry toEntry(String lang, ProductTranslation row) {
        if (row == null) {
            return AdminProductTranslationRes.Entry.builder()
                    .lang(lang)
                    .locked(false)
                    .needsReview(false)
                    .build();
        }
        return AdminProductTranslationRes.Entry.builder()
                .lang(lang)
                .productName(row.getProductName())
                .description(row.getDescription())
                .locked(Boolean.TRUE.equals(row.getLocked()))
                .needsReview(Boolean.TRUE.equals(row.getNeedsReview()))
                .sourceHash(row.getSourceHash())
                .updatedAt(row.getUpdatedAt())
                .build();
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    public record LocalizedText(String productName, String description) {
    }
}
