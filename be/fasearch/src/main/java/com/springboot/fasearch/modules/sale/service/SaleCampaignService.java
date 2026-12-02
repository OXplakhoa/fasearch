package com.springboot.fasearch.modules.sale.service;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.product.dto.response.ProductRes;
import com.springboot.fasearch.modules.product.entity.Product;
import com.springboot.fasearch.modules.product.mapper.ProductMapper;
import com.springboot.fasearch.modules.product.repository.ProductRepository;
import com.springboot.fasearch.modules.sale.dto.SaleCampaignReq;
import com.springboot.fasearch.modules.sale.dto.SaleCampaignRes;
import com.springboot.fasearch.modules.sale.dto.SaleItemRes;
import com.springboot.fasearch.modules.sale.dto.SaleItemsReq;
import com.springboot.fasearch.modules.sale.entity.SaleCampaign;
import com.springboot.fasearch.modules.sale.entity.SaleCampaignItem;
import com.springboot.fasearch.modules.sale.repository.SaleCampaignItemRepository;
import com.springboot.fasearch.modules.sale.repository.SaleCampaignRepository;
import com.springboot.fasearch.shared.PageResponse;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class SaleCampaignService {
    private final SaleCampaignRepository campaigns;
    private final SaleCampaignItemRepository items;
    private final ProductRepository products;
    private final ProductMapper productMapper;
    private final SalePricingService pricing;

    // ---- public ----

    @Transactional(readOnly = true)
    public List<SaleCampaignRes> listCurrent() {
        Instant now = Instant.now();
        return campaigns.findCurrentOrUpcoming(now).stream().map(c -> response(c, false, now)).toList();
    }

    @Transactional(readOnly = true)
    public SaleCampaignRes getPublic(String slug) {
        return response(findPublic(slug), true);
    }

    @Transactional(readOnly = true)
    public PageResponse<ProductRes> publicProducts(String slug, Long categoryId, Pageable pageable) {
        SaleCampaign c = findPublic(slug);
        Pageable paged = PageRequest.of(pageable.getPageNumber(), Math.min(Math.max(pageable.getPageSize(), 1), 60));
        Page<Product> page = items.findPublishedProducts(c.getId(), categoryId, paged);
        Page<ProductRes> result = page.map(productMapper::toProductResponse);
        pricing.overlay(result.getContent(), c.getId(), true);
        return PageResponse.from(result);
    }

    private SaleCampaign findPublic(String slug) {
        return campaigns.findBySlugAndActiveTrueAndArchivedFalse(slug)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy chiến dịch khuyến mãi."));
    }

    // ---- admin ----

    @Transactional(readOnly = true)
    public List<SaleCampaignRes> listAdmin() {
        return campaigns.findAllByOrderByStartsAtDescIdDesc().stream().map(c -> response(c, false)).toList();
    }

    public enum AdminState { UPCOMING, LIVE, ENDED, OFF, ARCHIVED }

    @Transactional(readOnly = true)
    public PageResponse<SaleCampaignRes> listAdmin(String query, AdminState state, PageRequest page) {
        Instant now = Instant.now();
        String pattern = query == null || query.isBlank() ? null : "%" + query.strip().toLowerCase(java.util.Locale.ROOT)
                .replace("!", "!!").replace("%", "!%").replace("_", "!_") + "%";
        return PageResponse.from(campaigns.findAll((root, ignored, cb) -> {
            var archived = cb.isTrue(root.get("archived"));
            var current = cb.greaterThan(root.<Instant>get("endsAt"), now);
            var enabled = cb.isTrue(root.get("active"));
            var started = cb.lessThanOrEqualTo(root.<Instant>get("startsAt"), now);
            var status = state == null ? cb.conjunction() : switch (state) {
                case ARCHIVED -> archived;
                case ENDED -> cb.and(cb.not(archived), cb.not(current));
                case OFF -> cb.and(cb.not(archived), current, cb.not(enabled));
                case UPCOMING -> cb.and(cb.not(archived), current, enabled, cb.not(started));
                case LIVE -> cb.and(cb.not(archived), current, enabled, started);
            };
            if (pattern == null) return status;
            return cb.and(status, cb.or(cb.like(cb.lower(root.get("nameVi")), pattern, '!'),
                    cb.like(cb.lower(root.get("nameEn")), pattern, '!'),
                    cb.like(cb.lower(root.get("slug")), pattern, '!')));
        }, page.withSort(org.springframework.data.domain.Sort.by(
                org.springframework.data.domain.Sort.Direction.DESC, "startsAt", "id")))
                .map(c -> response(c, false)));
    }

    @Transactional(readOnly = true)
    public List<SaleItemRes> adminItems(Long id) {
        find(id);
        List<SaleCampaignItem> rows = items.findByCampaign_IdOrderBySortOrderAscIdAsc(id);
        Map<Long, Product> byId = products.findAllById(rows.stream().map(SaleCampaignItem::getProductId).toList()).stream()
                .collect(Collectors.toMap(Product::getId, p -> p));
        List<SaleItemRes> out = new ArrayList<>();
        for (SaleCampaignItem row : rows) {
            Product p = byId.get(row.getProductId());
            out.add(SaleItemRes.builder().itemId(row.getId()).productId(row.getProductId())
                    .productName(p == null ? null : p.getProductName()).price(p == null ? null : p.getPrice())
                    .salePrice(row.getPercentOff() == null ? row.getSalePrice() : (p == null ? null : row.priceFor(p.getPrice())))
                    .percentOff(row.getPercentOff()).quota(row.getQuota()).sold(row.getSold()).status(row.getStatus()).build());
        }
        return out;
    }

    @Transactional
    public SaleCampaignRes create(SaleCampaignReq req) {
        if (campaigns.existsBySlug(req.getSlug())) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Slug chiến dịch đã tồn tại.");
        }
        SaleCampaign c = new SaleCampaign();
        apply(c, req);
        return response(campaigns.save(c), false);
    }

    @Transactional
    public SaleCampaignRes update(Long id, SaleCampaignReq req) {
        SaleCampaign c = findForChange(id);
        if (campaigns.existsBySlugAndIdNot(req.getSlug(), id)) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Slug chiến dịch đã tồn tại.");
        }
        apply(c, req);
        return response(campaigns.save(c), false);
    }

    @Transactional
    public void delete(Long id) {
        SaleCampaign c = findForChange(id);
        List<SaleCampaignItem> rows = items.lockByCampaignId(id);
        if (rows.stream().anyMatch(row -> row.getSold() > 0) || items.hasOrderReferences(id)) {
            rows.forEach(row -> row.setStatus("RETIRED"));
            c.setActive(false);
            c.setArchived(true);
            c.setUpdatedAt(LocalDateTime.now());
            campaigns.save(c);
        } else {
            items.deleteAll(rows);
            items.flush();
            campaigns.delete(c);
        }
    }

    /**
     * Updates the item list under the campaign write lock, then under its item locks in ID order.
     * Validate proposed quotas against the locked counters before changing any items.
     */
    @Transactional
    public SaleCampaignRes replaceItems(Long id, SaleItemsReq req) {
        SaleCampaign c = findForChange(id);
        Set<Long> wanted = new java.util.LinkedHashSet<>();
        for (SaleItemsReq.Item item : req.getItems()) {
            if (!wanted.add(item.getProductId())) throw new AppException(ErrorCode.INVALID_REQUEST, "Sản phẩm bị trùng trong danh sách.");
            if ((item.getSalePrice() == null) == (item.getPercentOff() == null)) {
                throw new AppException(ErrorCode.INVALID_REQUEST, "Mỗi sản phẩm cần đúng một trong giá khuyến mãi hoặc phần trăm giảm.");
            }
        }
        if (!wanted.isEmpty() && items.countExistingProducts(wanted) != wanted.size()) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Có sản phẩm không tồn tại.");
        }
        Map<Long, SaleCampaignItem> existing = new HashMap<>();
        for (SaleCampaignItem row : items.lockByCampaignId(id)) existing.put(row.getProductId(), row);
        for (SaleItemsReq.Item item : req.getItems()) {
            SaleCampaignItem row = existing.get(item.getProductId());
            if (row != null && item.getQuota() != null && row.getSold() > item.getQuota()) throw quotaBelowSold();
        }
        Set<Long> fixedIds = req.getItems().stream().filter(item -> item.getSalePrice() != null)
                .filter(item -> {
                    SaleCampaignItem old = existing.get(item.getProductId());
                    return old == null || old.getSalePrice() == null || old.getSalePrice().compareTo(item.getSalePrice()) != 0;
                }).map(SaleItemsReq.Item::getProductId).collect(Collectors.toSet());
        if (!fixedIds.isEmpty()) {
            Map<Long, BigDecimal> regularPrices = products.findAllById(fixedIds).stream()
                    .collect(Collectors.toMap(Product::getId, Product::getPrice));
            for (SaleItemsReq.Item item : req.getItems()) {
                if (!fixedIds.contains(item.getProductId())) continue;
                BigDecimal regular = regularPrices.get(item.getProductId());
                if (regular == null || item.getSalePrice().compareTo(regular) >= 0) {
                    throw new AppException(ErrorCode.INVALID_REQUEST, "Giá khuyến mãi phải thấp hơn giá bán.");
                }
            }
        }
        try {
            for (Map.Entry<Long, SaleCampaignItem> e : existing.entrySet()) {
                if (!wanted.contains(e.getKey())) e.getValue().setStatus("RETIRED");
            }
            items.flush();
            int order = 1;
            for (SaleItemsReq.Item item : req.getItems()) {
                SaleCampaignItem row = existing.get(item.getProductId());
                if (row == null) {
                    row = new SaleCampaignItem();
                    row.setCampaign(c);
                    row.setProductId(item.getProductId());
                }
                row.setStatus("ACTIVE");
                row.setSalePrice(item.getSalePrice() == null ? null : item.getSalePrice().setScale(2, java.math.RoundingMode.HALF_UP));
                row.setPercentOff(item.getPercentOff());
                row.setQuota(item.getQuota());
                row.setSortOrder(order++);
                items.save(row);
            }
            items.flush();
        } catch (DataIntegrityViolationException e) {
            // Safety net: the DB CHECK (sold <= quota) is the last line of defence; report it as a business error.
            if (violatesSoldCheck(e)) throw quotaBelowSold();
            throw e;
        }
        c.setUpdatedAt(LocalDateTime.now());
        return response(campaigns.save(c), false);
    }

    private static AppException quotaBelowSold() {
        return new AppException(ErrorCode.INVALID_REQUEST, "Số suất không được nhỏ hơn số suất đã dùng.");
    }

    private static boolean violatesSoldCheck(Throwable error) {
        for (Throwable t = error; t != null; t = t.getCause() == t ? null : t.getCause()) {
            String message = t.getMessage();
            if (message != null && message.contains("ck_sale_item_sold")) return true;
        }
        return false;
    }

    private SaleCampaign find(Long id) {
        return campaigns.findById(id)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy chiến dịch khuyến mãi."));
    }

    private SaleCampaign findForChange(Long id) {
        SaleCampaign c = campaigns.lockById(id)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy chiến dịch khuyến mãi."));
        if (Boolean.TRUE.equals(c.getArchived())) throw new AppException(ErrorCode.INVALID_REQUEST, "Chiến dịch đã lưu trữ.");
        return c;
    }

    private void apply(SaleCampaign c, SaleCampaignReq req) {
        if (!req.getEndsAt().isAfter(req.getStartsAt())) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Thời gian kết thúc phải sau thời gian bắt đầu.");
        }
        c.setSlug(req.getSlug());
        c.setNameVi(req.getName().trim());
        c.setNameEn(req.getNameEn().trim());
        c.setDescriptionVi(blankToNull(req.getDescription()));
        c.setDescriptionEn(blankToNull(req.getDescriptionEn()));
        c.setStartsAt(req.getStartsAt().toInstant());
        c.setEndsAt(req.getEndsAt().toInstant());
        c.setActive(req.getActive() == null || req.getActive());
        c.setUpdatedAt(LocalDateTime.now());
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    /** UPCOMING, LIVE or ENDED for the half-open window [startsAt, endsAt). */
    public static String statusOf(SaleCampaign c, Instant now) {
        return now.isBefore(c.getStartsAt()) ? "UPCOMING" : now.isBefore(c.getEndsAt()) ? "LIVE" : "ENDED";
    }

    private SaleCampaignRes response(SaleCampaign c, boolean withCategories) {
        return response(c, withCategories, Instant.now());
    }

    private SaleCampaignRes response(SaleCampaign c, boolean withCategories, Instant now) {
        String status = statusOf(c, now);
        List<SaleCampaignItem> rows = items.findByCampaign_IdOrderBySortOrderAscIdAsc(c.getId());
        Map<Long, Product> byId = products.findAllById(rows.stream().map(SaleCampaignItem::getProductId).toList()).stream()
                .collect(Collectors.toMap(Product::getId, p -> p));
        int maxPercent = 0;
        long count = 0;
        for (SaleCampaignItem row : rows) {
            Product p = byId.get(row.getProductId());
            if (!"ACTIVE".equals(row.getStatus()) || p == null || p.getPublicationStatus() != com.springboot.fasearch.modules.publish.entity.PublicationStatus.PUBLISHED) continue;
            count++;
            BigDecimal price = row.priceFor(p.getPrice());
            if (price != null) {
                maxPercent = Math.max(maxPercent, p.getPrice().subtract(price).multiply(BigDecimal.valueOf(100))
                        .divide(p.getPrice(), 0, java.math.RoundingMode.HALF_UP).intValue());
            }
        }
        List<SaleCampaignRes.CategoryCount> categories = null;
        if (withCategories) {
            Map<Long, Long> counts = new HashMap<>();
            for (Object[] row : items.countByCategory(c.getId())) counts.put((Long) row[0], (Long) row[1]);
            categories = new ArrayList<>();
            Map<Long, com.springboot.fasearch.modules.product.entity.Category> cats = new HashMap<>();
            for (Product p : byId.values()) {
                if (p.getCategory() != null) cats.put(p.getCategory().getId(), p.getCategory());
            }
            for (Map.Entry<Long, Long> e : counts.entrySet()) {
                var cat = cats.get(e.getKey());
                if (cat == null) continue;
                categories.add(SaleCampaignRes.CategoryCount.builder().id(cat.getId()).name(cat.getCategoryName())
                        .nameEn(cat.getCategoryNameEn()).count(e.getValue()).build());
            }
            categories.sort(java.util.Comparator.comparing(SaleCampaignRes.CategoryCount::getCount).reversed()
                    .thenComparing(SaleCampaignRes.CategoryCount::getId));
        }
        return SaleCampaignRes.builder().id(c.getId()).slug(c.getSlug()).name(c.getNameVi()).nameEn(c.getNameEn())
                .description(c.getDescriptionVi()).descriptionEn(c.getDescriptionEn())
                .startsAt(c.getStartsAt().atZone(SalePricingService.STORE_ZONE).toOffsetDateTime())
                .endsAt(c.getEndsAt().atZone(SalePricingService.STORE_ZONE).toOffsetDateTime())
                .active(c.getActive()).archived(c.getArchived()).status(status).serverTime(now.atZone(SalePricingService.STORE_ZONE).toOffsetDateTime())
                .productCount(count).maxPercent(maxPercent).categories(categories).build();
    }
}
