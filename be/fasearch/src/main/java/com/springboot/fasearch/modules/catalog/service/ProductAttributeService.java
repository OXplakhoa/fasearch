package com.springboot.fasearch.modules.catalog.service;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.springboot.fasearch.common.enums.ProductStatus;
import com.springboot.fasearch.common.search.SearchTextNormalizer;
import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.brand.entity.Brand;
import com.springboot.fasearch.modules.catalog.dto.request.ProductAttributesUpdateReq;
import com.springboot.fasearch.modules.catalog.dto.response.AdminProductAttributesRes;
import com.springboot.fasearch.modules.catalog.dto.response.AttributeFacetRes;
import com.springboot.fasearch.modules.catalog.dto.response.JsonlImportRes;
import com.springboot.fasearch.modules.catalog.dto.response.PublicProductAttributeRes;
import com.springboot.fasearch.modules.catalog.entity.AttributeDefinition;
import com.springboot.fasearch.modules.catalog.entity.AttributeSource;
import com.springboot.fasearch.modules.catalog.entity.CatalogAiJob;
import com.springboot.fasearch.modules.catalog.entity.CatalogAiJobType;
import com.springboot.fasearch.modules.catalog.entity.ProductAttribute;
import com.springboot.fasearch.modules.catalog.entity.ProductAttributeLock;
import com.springboot.fasearch.modules.catalog.provider.AttributeEnrichmentProvider.AttributeSuggestion;
import com.springboot.fasearch.modules.catalog.repository.CatalogAiJobRepository;
import com.springboot.fasearch.modules.catalog.repository.ProductAttributeLockRepository;
import com.springboot.fasearch.modules.catalog.repository.ProductAttributeRepository;
import com.springboot.fasearch.modules.inventory.entity.Inventory;
import com.springboot.fasearch.modules.product.entity.Product;
import com.springboot.fasearch.modules.product.entity.ProductVariant;
import com.springboot.fasearch.modules.product.repository.ProductRepository;
import com.springboot.fasearch.modules.publish.entity.PublicationStatus;

import jakarta.persistence.EntityManager;
import jakarta.persistence.Tuple;
import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.CriteriaQuery;
import jakarta.persistence.criteria.Join;
import jakarta.persistence.criteria.JoinType;
import jakarta.persistence.criteria.Predicate;
import jakarta.persistence.criteria.Root;
import jakarta.persistence.criteria.Subquery;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

@Slf4j
@Service
@RequiredArgsConstructor
public class ProductAttributeService {

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final int MAX_ERROR_SAMPLES = 50;

    private final ProductRepository productRepository;
    private final ProductAttributeRepository attributeRepository;
    private final ProductAttributeLockRepository lockRepository;
    private final CatalogAiJobRepository jobRepository;
    private final CatalogTaxonomyService taxonomyService;
    private final EntityManager entityManager;

    @Transactional(readOnly = true)
    public AdminProductAttributesRes getAdminAttributes(Long productId, String lang) {
        Product product = requireProduct(productId);
        String effectiveLang = CatalogTaxonomyService.normalizeLang(lang);
        CatalogTaxonomyService.TaxonomyLookup lookup = taxonomyService.loadLookup();
        List<ProductAttribute> rows = attributeRepository.findByProduct_IdOrderByIdAsc(product.getId());
        Set<String> locked = new LinkedHashSet<>();
        for (ProductAttributeLock lock : lockRepository.findById_ProductId(product.getId())) {
            locked.add(lock.getId().getAttributeCode());
        }
        for (ProductAttribute pa : rows) {
            if (pa.getSource() == AttributeSource.MANUAL) {
                locked.add(pa.getAttributeCode());
            }
        }
        CatalogAiJob job = jobRepository.findByProductIdAndJobType(product.getId(), CatalogAiJobType.ENRICH_ATTRIBUTES)
                .orElse(null);

        List<AdminProductAttributesRes.ProductAttributeItem> items = rows.stream()
                .map(pa -> AdminProductAttributesRes.ProductAttributeItem.builder()
                        .attributeCode(pa.getAttributeCode())
                        .attributeLabel(lookup.attributeLabel(pa.getAttributeCode(), effectiveLang))
                        .valueCode(pa.getValueCode())
                        .valueLabel(lookup.valueLabel(pa.getAttributeCode(), pa.getValueCode(), effectiveLang))
                        .source(pa.getSource().name())
                        .confidence(pa.getConfidence())
                        .locked(locked.contains(pa.getAttributeCode()))
                        .build())
                .toList();

        return AdminProductAttributesRes.builder()
                .productId(product.getId())
                .attributes(items)
                .lockedAttributes(new ArrayList<>(locked))
                .enrichmentJobStatus(job != null ? job.getStatus().name() : null)
                .enrichmentJobError(job != null ? job.getLastError() : null)
                .build();
    }

    @Transactional
    public AdminProductAttributesRes saveManualAttributes(Long productId, ProductAttributesUpdateReq req, Long actorId) {
        Product product = requireProduct(productId);
        CatalogTaxonomyService.TaxonomyLookup lookup = taxonomyService.loadLookup();
        LocalDateTime now = LocalDateTime.now();

        for (ProductAttributesUpdateReq.AttributeSelectionReq sel : req.getAttributes()) {
            String attrCode = sel.getAttributeCode().trim();
            AttributeDefinition def = lookup.definition(attrCode)
                    .orElseThrow(() -> new AppException(ErrorCode.INVALID_REQUEST,
                            "Thuộc tính không thuộc danh mục chuẩn: " + attrCode));

            List<String> cleanedValues = sel.getValueCodes().stream()
                    .filter(v -> v != null && !v.isBlank())
                    .map(String::trim)
                    .distinct()
                    .toList();

            if (!Boolean.TRUE.equals(def.getMultiValue()) && cleanedValues.size() > 1) {
                throw new AppException(ErrorCode.INVALID_REQUEST,
                        "Thuộc tính '" + attrCode + "' chỉ cho phép chọn tối đa 1 giá trị.");
            }

            for (String valCode : cleanedValues) {
                if (lookup.value(attrCode, valCode).isEmpty()) {
                    throw new AppException(ErrorCode.INVALID_REQUEST,
                            "Giá trị '" + valCode + "' không hợp lệ cho thuộc tính '" + attrCode + "'.");
                }
            }

            attributeRepository.deleteByProductIdAndAttributeCode(product.getId(), attrCode);
            attributeRepository.flush();

            for (String valCode : cleanedValues) {
                attributeRepository.save(ProductAttribute.builder()
                        .product(product)
                        .attributeCode(attrCode)
                        .valueCode(valCode)
                        .source(AttributeSource.MANUAL)
                        .confidence(null)
                        .updatedAt(now)
                        .updatedBy(actorId)
                        .build());
            }

            lockRepository.save(ProductAttributeLock.builder()
                    .id(new ProductAttributeLock.ProductAttributeLockId(product.getId(), attrCode))
                    .lockedAt(now)
                    .lockedBy(actorId)
                    .build());
        }

        return getAdminAttributes(productId, "vi");
    }

    @Transactional
    public AdminProductAttributesRes acceptAttribute(Long productId, String attributeCode, Long actorId) {
        Product product = requireProduct(productId);
        CatalogTaxonomyService.TaxonomyLookup lookup = taxonomyService.loadLookup();
        String code = attributeCode == null ? "" : attributeCode.trim();
        if (lookup.definition(code).isEmpty()) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Thuộc tính không hợp lệ: " + attributeCode);
        }
        LocalDateTime now = LocalDateTime.now();
        List<ProductAttribute> rows = attributeRepository.findByProduct_IdAndAttributeCode(product.getId(), code);
        for (ProductAttribute pa : rows) {
            pa.setSource(AttributeSource.MANUAL);
            pa.setUpdatedAt(now);
            pa.setUpdatedBy(actorId);
        }
        if (!rows.isEmpty()) {
            attributeRepository.saveAll(rows);
        }
        lockRepository.save(ProductAttributeLock.builder()
                .id(new ProductAttributeLock.ProductAttributeLockId(product.getId(), code))
                .lockedAt(now)
                .lockedBy(actorId)
                .build());
        return getAdminAttributes(productId, "vi");
    }

    @Transactional
    public AdminProductAttributesRes acceptAll(Long productId, Long actorId) {
        Product product = requireProduct(productId);
        LocalDateTime now = LocalDateTime.now();
        List<ProductAttribute> rows = attributeRepository.findByProduct_IdOrderByIdAsc(product.getId());
        Set<String> attrCodes = new LinkedHashSet<>();
        for (ProductAttribute pa : rows) {
            if (pa.getSource() == AttributeSource.AI) {
                pa.setSource(AttributeSource.MANUAL);
                pa.setUpdatedAt(now);
                pa.setUpdatedBy(actorId);
            }
            attrCodes.add(pa.getAttributeCode());
        }
        if (!rows.isEmpty()) {
            attributeRepository.saveAll(rows);
        }
        for (String code : attrCodes) {
            lockRepository.save(ProductAttributeLock.builder()
                    .id(new ProductAttributeLock.ProductAttributeLockId(product.getId(), code))
                    .lockedAt(now)
                    .lockedBy(actorId)
                    .build());
        }
        return getAdminAttributes(productId, "vi");
    }

    /**
     * Applies AI suggestions for a single product.
     * - Rejects and logs any attribute or value outside the fixed taxonomy.
     * - Never overwrites attributes that are manually edited or accepted (manual-wins).
     */
    @Transactional
    public AiApplySummary applyAiSuggestions(Long productId, Map<String, AttributeSuggestion> suggestions) {
        Product product = productRepository.findById(productId).orElse(null);
        if (product == null || Boolean.TRUE.equals(product.getIsDeleted())) {
            return new AiApplySummary(false, 0, 0, 1, List.of("Sản phẩm #" + productId + " không tồn tại hoặc đã xóa."));
        }
        CatalogTaxonomyService.TaxonomyLookup lookup = taxonomyService.loadLookup();
        Set<String> lockedAttrs = new HashSet<>();
        for (ProductAttributeLock lock : lockRepository.findById_ProductId(productId)) {
            lockedAttrs.add(lock.getId().getAttributeCode());
        }
        for (ProductAttribute existing : attributeRepository.findByProduct_IdOrderByIdAsc(productId)) {
            if (existing.getSource() == AttributeSource.MANUAL) {
                lockedAttrs.add(existing.getAttributeCode());
            }
        }

        int applied = 0;
        int skippedManual = 0;
        int rejected = 0;
        List<String> errors = new ArrayList<>();
        LocalDateTime now = LocalDateTime.now();

        for (Map.Entry<String, AttributeSuggestion> entry : suggestions.entrySet()) {
            String rawAttr = entry.getKey();
            String attrCode = rawAttr == null ? "" : rawAttr.trim();
            var defOpt = lookup.definition(attrCode);
            if (defOpt.isEmpty()) {
                rejected++;
                String msg = "Từ chối thuộc tính ngoài danh mục: product=" + productId + ", attr=" + rawAttr;
                log.warn(msg);
                errors.add(msg);
                continue;
            }
            AttributeDefinition def = defOpt.get();
            if (lockedAttrs.contains(attrCode)) {
                skippedManual++;
                continue;
            }
            AttributeSuggestion sug = entry.getValue();
            if (sug == null || sug.valueCodes() == null || sug.valueCodes().isEmpty()) {
                continue;
            }

            List<String> validCodes = new ArrayList<>();
            for (String rawVal : sug.valueCodes()) {
                String valCode = rawVal == null ? "" : rawVal.trim();
                if (lookup.value(attrCode, valCode).isEmpty()) {
                    rejected++;
                    String msg = "Từ chối giá trị ngoài danh mục: product=" + productId + ", attr=" + attrCode + ", value=" + rawVal;
                    log.warn(msg);
                    errors.add(msg);
                    continue;
                }
                if (!validCodes.contains(valCode)) {
                    validCodes.add(valCode);
                }
            }
            if (validCodes.isEmpty()) {
                continue;
            }
            if (!Boolean.TRUE.equals(def.getMultiValue()) && validCodes.size() > 1) {
                validCodes = List.of(validCodes.getFirst());
            }

            BigDecimal conf = normalizeConfidence(sug.confidence());
            attributeRepository.deleteByProductIdAndAttributeCodeAndSource(productId, attrCode, AttributeSource.AI);
            attributeRepository.flush();
            for (String valCode : validCodes) {
                attributeRepository.save(ProductAttribute.builder()
                        .product(product)
                        .attributeCode(attrCode)
                        .valueCode(valCode)
                        .source(AttributeSource.AI)
                        .confidence(conf)
                        .updatedAt(now)
                        .build());
                applied++;
            }
        }
        return new AiApplySummary(applied > 0, applied, skippedManual, rejected, errors);
    }

    @Transactional
    public JsonlImportRes importJsonl(InputStream inputStream) {
        if (inputStream == null) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Thiếu nội dung JSONL.");
        }
        int processedLines = 0;
        int appliedAttributes = 0;
        int skippedManual = 0;
        int rejectedRows = 0;
        Set<Long> updatedProducts = new HashSet<>();
        List<String> errors = new ArrayList<>();

        try (BufferedReader reader = new BufferedReader(new InputStreamReader(inputStream, StandardCharsets.UTF_8))) {
            String line;
            int lineNo = 0;
            while ((line = reader.readLine()) != null) {
                lineNo++;
                String trimmed = line.trim();
                if (trimmed.isEmpty()) {
                    continue;
                }
                processedLines++;
                try {
                    JsonNode root = JSON.readTree(trimmed);
                    if (!root.isObject() || !root.hasNonNull("product_id") || !root.get("product_id").canConvertToLong()) {
                        rejectedRows++;
                        String err = "Dòng " + lineNo + ": thiếu hoặc sai product_id";
                        log.warn("JSONL enrichment import rejected: {}", err);
                        appendError(errors, err);
                        continue;
                    }
                    long productId = root.get("product_id").asLong();
                    Map<String, AttributeSuggestion> suggestions = extractJsonlSuggestions(root);
                    if (suggestions.isEmpty()) {
                        rejectedRows++;
                        String err = "Dòng " + lineNo + ": không có thuộc tính hợp lệ";
                        log.warn("JSONL enrichment import rejected: {}", err);
                        appendError(errors, err);
                        continue;
                    }
                    AiApplySummary summary = applyAiSuggestions(productId, suggestions);
                    if (summary.appliedCount() > 0) {
                        updatedProducts.add(productId);
                    }
                    appliedAttributes += summary.appliedCount();
                    skippedManual += summary.skippedManualCount();
                    rejectedRows += summary.rejectedCount();
                    for (String err : summary.errors()) {
                        appendError(errors, "Dòng " + lineNo + ": " + err);
                    }
                } catch (Exception e) {
                    rejectedRows++;
                    String err = "Dòng " + lineNo + ": JSON không hợp lệ (" + e.getMessage() + ")";
                    log.warn("JSONL enrichment import parse error: {}", err);
                    appendError(errors, err);
                }
            }
        } catch (IOException e) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Không đọc được luồng JSONL: " + e.getMessage());
        }

        return JsonlImportRes.builder()
                .processedLines(processedLines)
                .updatedProducts(updatedProducts.size())
                .appliedAttributes(appliedAttributes)
                .skippedManual(skippedManual)
                .rejectedRows(rejectedRows)
                .errors(errors)
                .build();
    }

    private static Map<String, AttributeSuggestion> extractJsonlSuggestions(JsonNode root) {
        Map<String, AttributeSuggestion> out = new LinkedHashMap<>();
        BigDecimal topConf = root.has("confidence") && root.get("confidence").isNumber()
                ? BigDecimal.valueOf(root.get("confidence").asDouble())
                : null;

        if (root.has("attributes") && root.get("attributes").isObject()) {
            var fields = root.get("attributes").fields();
            while (fields.hasNext()) {
                var entry = fields.next();
                AttributeSuggestion sug = parseSuggestionNode(entry.getValue(), topConf);
                if (sug != null) {
                    out.put(entry.getKey(), sug);
                }
            }
        } else if (root.hasNonNull("attribute") && root.has("value")) {
            String attr = root.get("attribute").asText();
            AttributeSuggestion sug = parseSuggestionNode(root.get("value"), topConf);
            if (sug != null) {
                out.put(attr, sug);
            }
        }
        return out;
    }

    private static AttributeSuggestion parseSuggestionNode(JsonNode node, BigDecimal fallbackConf) {
        if (node == null || node.isNull()) {
            return null;
        }
        List<String> values = new ArrayList<>();
        BigDecimal conf = fallbackConf;
        if (node.isObject()) {
            JsonNode valNode = node.has("values") ? node.get("values") : node.get("value");
            collectValues(valNode, values);
            if (node.has("confidence") && node.get("confidence").isNumber()) {
                conf = BigDecimal.valueOf(node.get("confidence").asDouble());
            }
        } else {
            collectValues(node, values);
        }
        return values.isEmpty() ? null : new AttributeSuggestion(values, conf);
    }

    private static void collectValues(JsonNode node, List<String> out) {
        if (node == null || node.isNull()) {
            return;
        }
        if (node.isArray()) {
            for (JsonNode item : node) {
                if (item.isTextual() && !item.asText().isBlank()) {
                    out.add(item.asText().trim());
                }
            }
        } else if (node.isTextual() && !node.asText().isBlank()) {
            out.add(node.asText().trim());
        }
    }

    @Transactional(readOnly = true)
    public List<PublicProductAttributeRes> getPublicAttributes(Long productId, String lang) {
        return getPublicAttributesMap(List.of(productId), lang).getOrDefault(productId, List.of());
    }

    @Transactional(readOnly = true)
    public Map<Long, List<PublicProductAttributeRes>> getPublicAttributesMap(Collection<Long> productIds, String lang) {
        if (productIds == null || productIds.isEmpty()) {
            return Collections.emptyMap();
        }
        String effectiveLang = CatalogTaxonomyService.normalizeLang(lang);
        CatalogTaxonomyService.TaxonomyLookup lookup = taxonomyService.loadLookup();
        List<ProductAttribute> rows = attributeRepository.findByProduct_IdInOrderByIdAsc(productIds);
        Map<Long, List<PublicProductAttributeRes>> map = new HashMap<>();
        for (ProductAttribute pa : rows) {
            if (lookup.value(pa.getAttributeCode(), pa.getValueCode()).isEmpty()) {
                continue;
            }
            map.computeIfAbsent(pa.getProduct().getId(), k -> new ArrayList<>())
                    .add(PublicProductAttributeRes.builder()
                            .attributeCode(pa.getAttributeCode())
                            .attributeLabel(lookup.attributeLabel(pa.getAttributeCode(), effectiveLang))
                            .valueCode(pa.getValueCode())
                            .valueLabel(lookup.valueLabel(pa.getAttributeCode(), pa.getValueCode(), effectiveLang))
                            .build());
        }
        return map;
    }

    /**
     * Returns only attribute values present on >= 1 published, active, non-deleted, in-stock product.
     */
    @Transactional(readOnly = true)
    public List<AttributeFacetRes> getInStockFacets(Long categoryId, String brandSlug, String keyword, String lang) {
        String effectiveLang = CatalogTaxonomyService.normalizeLang(lang);
        CatalogTaxonomyService.TaxonomyLookup lookup = taxonomyService.loadLookup();

        CriteriaBuilder cb = entityManager.getCriteriaBuilder();
        CriteriaQuery<Tuple> cq = cb.createTupleQuery();
        Root<ProductAttribute> pa = cq.from(ProductAttribute.class);
        Join<ProductAttribute, Product> p = pa.join("product", JoinType.INNER);
        Join<Product, Brand> b = p.join("brand", JoinType.LEFT);

        List<Predicate> predicates = new ArrayList<>();
        predicates.add(cb.isFalse(p.get("isDeleted")));
        predicates.add(cb.equal(p.get("publicationStatus"), PublicationStatus.PUBLISHED));
        predicates.add(cb.equal(p.get("status"), ProductStatus.ACTIVE));

        if (categoryId != null) {
            predicates.add(cb.equal(p.get("category").get("id"), categoryId));
        }
        if (brandSlug != null && !brandSlug.isBlank()) {
            predicates.add(cb.equal(cb.lower(b.get("slug")), brandSlug.trim().toLowerCase(Locale.ROOT)));
        }
        String keywordPattern = SearchTextNormalizer.containsPattern(keyword);
        if (keywordPattern != null) {
            predicates.add(cb.like(p.get("searchText"), keywordPattern, SearchTextNormalizer.LIKE_ESCAPE));
        }

        Subquery<Long> inStock = cq.subquery(Long.class);
        Root<Inventory> inv = inStock.from(Inventory.class);
        Join<Inventory, ProductVariant> variant = inv.join("variant", JoinType.INNER);
        inStock.select(inv.get("id")).where(
                cb.equal(variant.get("product"), p),
                cb.isFalse(variant.get("isDeleted")),
                cb.isFalse(inv.get("isDeleted")),
                cb.greaterThan(inv.get("availableStock"), 0));
        predicates.add(cb.exists(inStock));

        cq.multiselect(
                        pa.get("attributeCode").alias("attrCode"),
                        pa.get("valueCode").alias("valCode"),
                        cb.countDistinct(p.get("id")).alias("cnt"))
                .where(predicates.toArray(new Predicate[0]))
                .groupBy(pa.get("attributeCode"), pa.get("valueCode"));

        List<Tuple> tuples = entityManager.createQuery(cq).getResultList();
        Map<String, Map<String, Long>> countsByAttr = new HashMap<>();
        for (Tuple tuple : tuples) {
            String attr = tuple.get("attrCode", String.class);
            String val = tuple.get("valCode", String.class);
            Long cnt = tuple.get("cnt", Long.class);
            if (cnt != null && cnt > 0) {
                countsByAttr.computeIfAbsent(attr, k -> new HashMap<>()).put(val, cnt);
            }
        }

        List<AttributeFacetRes> facets = new ArrayList<>();
        for (AttributeDefinition def : lookup.definitions()) {
            Map<String, Long> counts = countsByAttr.get(def.getCode());
            if (counts == null || counts.isEmpty()) {
                continue;
            }
            Map<String, com.springboot.fasearch.modules.catalog.entity.AttributeValue> valMap =
                    lookup.valuesByAttr().getOrDefault(def.getCode(), Map.of());
            List<AttributeFacetRes.FacetValue> values = new ArrayList<>();
            for (var av : valMap.values()) {
                Long cnt = counts.get(av.getValueCode());
                if (cnt != null && cnt > 0) {
                    values.add(AttributeFacetRes.FacetValue.builder()
                            .valueCode(av.getValueCode())
                            .valueLabel(av.labelFor(effectiveLang))
                            .count(cnt)
                            .build());
                }
            }
            if (!values.isEmpty()) {
                facets.add(AttributeFacetRes.builder()
                        .attributeCode(def.getCode())
                        .attributeLabel(def.labelFor(effectiveLang))
                        .multiValue(Boolean.TRUE.equals(def.getMultiValue()))
                        .values(values)
                        .build());
            }
        }
        return facets;
    }

    private Product requireProduct(Long productId) {
        Product product = productRepository.findById(productId)
                .orElseThrow(() -> new AppException(ErrorCode.PRODUCT_NOT_FOUND));
        if (Boolean.TRUE.equals(product.getIsDeleted())) {
            throw new AppException(ErrorCode.PRODUCT_NOT_FOUND);
        }
        return product;
    }

    private static BigDecimal normalizeConfidence(BigDecimal conf) {
        if (conf == null) {
            return null;
        }
        if (conf.compareTo(BigDecimal.ZERO) < 0) {
            return BigDecimal.ZERO;
        }
        if (conf.compareTo(BigDecimal.ONE) > 0) {
            return BigDecimal.ONE;
        }
        return conf.setScale(3, RoundingMode.HALF_UP);
    }

    private static void appendError(List<String> errors, String msg) {
        if (errors.size() < MAX_ERROR_SAMPLES) {
            errors.add(msg);
        }
    }

    public record AiApplySummary(
            boolean updated,
            int appliedCount,
            int skippedManualCount,
            int rejectedCount,
            List<String> errors) {
    }
}
