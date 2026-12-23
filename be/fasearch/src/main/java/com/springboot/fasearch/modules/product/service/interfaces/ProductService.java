package com.springboot.fasearch.modules.product.service.interfaces;

import java.math.BigDecimal;

import org.springframework.data.domain.Pageable;

import com.springboot.fasearch.common.enums.ProductStatus;
import com.springboot.fasearch.modules.product.dto.request.ProductCreateReq;
import com.springboot.fasearch.modules.product.dto.request.ProductUpdateReq;
import com.springboot.fasearch.modules.product.dto.response.ProductDetailRes;
import com.springboot.fasearch.modules.product.dto.response.ProductRes;
import com.springboot.fasearch.shared.PageResponse;

public interface ProductService {

    default PageResponse<ProductRes> getProducts(
            Pageable pageable,
            String keyword,
            Long categoryId,
            BigDecimal minPrice,
            BigDecimal maxPrice,
            ProductStatus status) {
        return getProducts(pageable, keyword, categoryId, minPrice, maxPrice, status, null, null);
    }

    default PageResponse<ProductRes> getProducts(
            Pageable pageable,
            String keyword,
            Long categoryId,
            BigDecimal minPrice,
            BigDecimal maxPrice,
            ProductStatus status,
            String brand,
            Long brandId) {
        return getProducts(pageable, keyword, categoryId, minPrice, maxPrice, status, brand, brandId, null);
    }

    /** {@code extra} is an additional filter (e.g. catalog attributes); null means none. */
    PageResponse<ProductRes> getProducts(
            Pageable pageable,
            String keyword,
            Long categoryId,
            BigDecimal minPrice,
            BigDecimal maxPrice,
            ProductStatus status,
            String brand,
            Long brandId,
            org.springframework.data.jpa.domain.Specification<com.springboot.fasearch.modules.product.entity.Product> extra);

    ProductDetailRes getProductById(Long id);

    java.util.List<ProductRes> getRelatedProducts(Long id, int limit);

    ProductDetailRes createProduct(ProductCreateReq req);

    ProductDetailRes updateProduct(Long id, ProductUpdateReq req);

    void deleteProduct(Long id, String reason);
}
