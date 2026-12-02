package com.springboot.fasearch.modules.collection.service;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.collection.dto.CollectionProductsReq;
import com.springboot.fasearch.modules.collection.dto.CollectionReq;
import com.springboot.fasearch.modules.collection.dto.CollectionRes;
import com.springboot.fasearch.modules.collection.entity.Collection;
import com.springboot.fasearch.modules.collection.entity.CollectionProduct;
import com.springboot.fasearch.modules.collection.repository.CollectionProductRepository;
import com.springboot.fasearch.modules.collection.repository.CollectionRepository;
import com.springboot.fasearch.modules.product.dto.response.ProductRes;
import com.springboot.fasearch.modules.product.entity.Product;
import com.springboot.fasearch.modules.product.mapper.ProductMapper;
import com.springboot.fasearch.shared.PageResponse;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class CollectionService {
    private static final int PREVIEW_IMAGES = 4;

    private final CollectionRepository collections;
    private final CollectionProductRepository links;
    private final ProductMapper productMapper;
    private final com.springboot.fasearch.modules.sale.service.SalePricingService salePricing;

    @Transactional(readOnly = true)
    public List<CollectionRes> listPublic() {
        return collections.findAllByActiveTrueOrderBySortOrderAscIdAsc().stream()
                .map(c -> response(c, true))
                .filter(r -> r.getProductCount() > 0)
                .toList();
    }

    @Transactional(readOnly = true)
    public CollectionRes getPublic(String slug) {
        Collection c = collections.findBySlugAndActiveTrue(slug)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy bộ sưu tập."));
        return response(c, true);
    }

    @Transactional(readOnly = true)
    public PageResponse<ProductRes> publicProducts(String slug, Pageable pageable) {
        Collection c = collections.findBySlugAndActiveTrue(slug)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy bộ sưu tập."));
        Pageable paged = PageRequest.of(pageable.getPageNumber(), Math.min(Math.max(pageable.getPageSize(), 1), 60));
        Page<ProductRes> result = links.findPublishedProducts(c.getId(), paged).map(productMapper::toProductResponse);
        salePricing.overlay(result.getContent(), false);
        return PageResponse.from(result);
    }

    @Transactional(readOnly = true)
    public List<CollectionRes> listAdmin() {
        return collections.findAllByOrderBySortOrderAscIdAsc().stream().map(c -> response(c, false)).toList();
    }

    @Transactional(readOnly = true)
    public List<Long> adminProductIds(Long id) {
        find(id);
        return links.findProductIds(id);
    }

    @Transactional
    public CollectionRes create(CollectionReq req) {
        if (collections.existsBySlug(req.getSlug())) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Slug bộ sưu tập đã tồn tại.");
        }
        Collection c = new Collection();
        apply(c, req);
        return response(collections.save(c), false);
    }

    @Transactional
    public CollectionRes update(Long id, CollectionReq req) {
        Collection c = find(id);
        if (collections.existsBySlugAndIdNot(req.getSlug(), id)) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Slug bộ sưu tập đã tồn tại.");
        }
        apply(c, req);
        return response(collections.save(c), false);
    }

    @Transactional
    public void delete(Long id) {
        collections.delete(find(id));
    }

    @Transactional
    public CollectionRes replaceProducts(Long id, CollectionProductsReq req) {
        Collection c = find(id);
        Set<Long> ids = new LinkedHashSet<>(req.getProductIds());
        if (ids.contains(null)) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Mã sản phẩm không hợp lệ.");
        }
        if (!ids.isEmpty() && links.countExisting(ids) != ids.size()) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Có sản phẩm không tồn tại.");
        }
        links.deleteByCollectionId(id);
        links.flush();
        int order = 1;
        for (Long productId : ids) {
            links.save(new CollectionProduct(id, productId, order++));
        }
        c.setUpdatedAt(java.time.LocalDateTime.now());
        return response(collections.save(c), false);
    }

    private Collection find(Long id) {
        return collections.findById(id)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy bộ sưu tập."));
    }

    private void apply(Collection c, CollectionReq req) {
        c.setSlug(req.getSlug());
        c.setNameVi(req.getName().trim());
        c.setNameEn(req.getNameEn().trim());
        c.setSeason(req.getSeason());
        c.setDescriptionVi(blankToNull(req.getDescription()));
        c.setDescriptionEn(blankToNull(req.getDescriptionEn()));
        c.setHeroImage(blankToNull(req.getHeroImageUrl()));
        c.setSortOrder(req.getSortOrder() == null ? 0 : req.getSortOrder());
        c.setActive(req.getActive() == null || req.getActive());
        c.setUpdatedAt(java.time.LocalDateTime.now());
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private CollectionRes response(Collection c, boolean withPreview) {
        Page<Product> first = links.findPublishedProducts(c.getId(), PageRequest.of(0, PREVIEW_IMAGES));
        List<String> previews = first.getContent().stream().map(Product::getImageUrl)
                .filter(u -> u != null && !u.isBlank()).toList();
        return CollectionRes.builder().id(c.getId()).slug(c.getSlug()).name(c.getNameVi()).nameEn(c.getNameEn())
                .season(c.getSeason()).description(c.getDescriptionVi()).descriptionEn(c.getDescriptionEn())
                .heroImageUrl(c.getHeroImage()).sortOrder(c.getSortOrder()).active(c.getActive())
                .productCount(first.getTotalElements()).previewImages(withPreview ? previews : null).build();
    }
}
