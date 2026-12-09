package com.springboot.fasearch.modules.product.controller;

import java.math.BigDecimal;
import java.util.List;

import org.springdoc.core.annotations.ParameterObject;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.web.bind.annotation.CookieValue;
import com.springboot.fasearch.modules.catalog.service.AttributeSpecifications;
import com.springboot.fasearch.modules.catalog.service.CatalogStorefrontEnricher;
import com.springboot.fasearch.security.Permission;
import com.springboot.fasearch.security.SecurityUtils;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.web.PageableDefault;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.springboot.fasearch.common.enums.ProductStatus;
import com.springboot.fasearch.modules.product.dto.request.ProductCreateReq;
import com.springboot.fasearch.modules.product.dto.request.ProductUpdateReq;
import com.springboot.fasearch.modules.product.dto.response.PosProductRes;
import com.springboot.fasearch.modules.product.dto.response.ProductDetailRes;
import com.springboot.fasearch.modules.product.dto.response.ProductRes;
import com.springboot.fasearch.modules.product.service.interfaces.ProductService;
import com.springboot.fasearch.modules.product.service.interfaces.ProductVariantService;
import com.springboot.fasearch.shared.ApiResponse;
import com.springboot.fasearch.shared.DeleteReasonReq;
import com.springboot.fasearch.shared.PageResponse;


import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/v1/products")
@RequiredArgsConstructor
public class ProductController {

    private final ProductService productService;
    private final ProductVariantService productVariantService;
    private final ObjectProvider<CatalogStorefrontEnricher> enricher;

    @GetMapping
    @ResponseStatus(HttpStatus.OK)
    public ApiResponse<PageResponse<ProductRes>> getProducts(
            @ParameterObject @PageableDefault(page = 0, size = 10, sort = "id", direction = Sort.Direction.DESC) Pageable pageable,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) Long categoryId,
            @RequestParam(required = false) BigDecimal minPrice,
            @RequestParam(required = false) BigDecimal maxPrice,
            @RequestParam(required = false) ProductStatus status,
            @RequestParam(required = false) String brand,
            @RequestParam(required = false) Long brandId,
            @RequestParam(name = "attr", required = false) java.util.List<String> attr,
            @RequestParam(required = false) String lang,
            @CookieValue(name = "fa-lang", required = false) String langCookie) {

        var attrSpec = AttributeSpecifications.matching(attr);
        PageResponse<ProductRes> result = attrSpec == null
                ? productService.getProducts(pageable, keyword, categoryId, minPrice, maxPrice, status, brand, brandId)
                : productService.getProducts(pageable, keyword, categoryId, minPrice, maxPrice, status, brand, brandId, attrSpec);
        // Staff screens always read the VI source; only storefront callers get translated names.
        if (result != null && !SecurityUtils.hasPermission(Permission.PRODUCT_VIEW)) {
            enricher.ifAvailable(e -> e.localizeList(result.getContent(), lang != null ? lang : langCookie));
        }
        return ApiResponse.success(200, "Lấy danh sách sản phẩm thành công", result);
    }

    
    @GetMapping("/pos-lookup")
    @SecurityRequirement(name = "BearerAuth")
    @PreAuthorize("hasAuthority('PERM_POS_USE')")
    @ResponseStatus(HttpStatus.OK)
    public ApiResponse<PosProductRes> posLookup(@RequestParam String barcode) {
        PosProductRes result = productVariantService.posLookup(barcode);
        return ApiResponse.success(200, "Tra cứu thành công", result);
    }

    
    @GetMapping("/pos-search")
    @SecurityRequirement(name = "BearerAuth")
    @PreAuthorize("hasAuthority('PERM_POS_USE')")
    @ResponseStatus(HttpStatus.OK)
    public ApiResponse<List<PosProductRes>> posSearch(@RequestParam String keyword) {
        List<PosProductRes> result = productVariantService.posSearch(keyword);
        return ApiResponse.success(200, "Tìm kiếm POS thành công", result);
    }

    @GetMapping("/{id}/related")
    @ResponseStatus(HttpStatus.OK)
    public ApiResponse<java.util.List<ProductRes>> getRelatedProducts(@PathVariable Long id,
            @RequestParam(defaultValue = "8") @jakarta.validation.constraints.Min(1) @jakarta.validation.constraints.Max(12) int limit) {
        return ApiResponse.success(200, "Lấy sản phẩm liên quan thành công", productService.getRelatedProducts(id, limit));
    }

    @GetMapping("/{id}")
    @ResponseStatus(HttpStatus.OK)
    public ApiResponse<ProductDetailRes> getProductById(
            @PathVariable Long id,
            @RequestParam(required = false) String lang,
            @CookieValue(name = "fa-lang", required = false) String langCookie) {
        ProductDetailRes result = productService.getProductById(id);
        if (result != null) {
            boolean staff = SecurityUtils.hasPermission(Permission.PRODUCT_VIEW);
            enricher.ifAvailable(e -> e.enrichDetail(result, lang != null ? lang : langCookie, !staff));
        }
        return ApiResponse.success(200, "Lấy chi tiết sản phẩm thành công", result);
    }

    @PostMapping
    @SecurityRequirement(name = "BearerAuth")
    @PreAuthorize("hasAuthority('PERM_PRODUCT_EDIT')")
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<ProductDetailRes> createProduct(@Valid @RequestBody ProductCreateReq req) {
        ProductDetailRes result = productService.createProduct(req);
        return ApiResponse.success(201, "Thêm mới sản phẩm thành công", result);
    }

    @RequestMapping(value = "/{id}", method = {RequestMethod.PATCH, RequestMethod.PUT})
    @SecurityRequirement(name = "BearerAuth")
    @PreAuthorize("hasAuthority('PERM_PRODUCT_EDIT')")
    @ResponseStatus(HttpStatus.OK)
    public ApiResponse<ProductDetailRes> updateProduct(
            @PathVariable Long id,
            @Valid @RequestBody ProductUpdateReq req) {
        ProductDetailRes result = productService.updateProduct(id, req);
        enricher.ifAvailable(e -> e.afterProductUpdated(id));
        return ApiResponse.success(200, "Cập nhật sản phẩm thành công", result);
    }

    @DeleteMapping("/{id}")
    @SecurityRequirement(name = "BearerAuth")
    @PreAuthorize("hasAuthority('PERM_PRODUCT_DELETE')")
    @ResponseStatus(HttpStatus.OK)
    public ApiResponse<Boolean> deleteProduct(@PathVariable Long id,
            @Valid @RequestBody(required = false) DeleteReasonReq req) {
        productService.deleteProduct(id, req == null ? null : req.getReason());
        return ApiResponse.success(200, "Xóa sản phẩm thành công", true);
    }
}
