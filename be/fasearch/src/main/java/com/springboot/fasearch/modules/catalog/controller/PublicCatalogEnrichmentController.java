package com.springboot.fasearch.modules.catalog.controller;

import java.util.List;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.catalog.dto.request.SizeAdviceReq;
import com.springboot.fasearch.modules.catalog.dto.response.AttributeFacetRes;
import com.springboot.fasearch.modules.catalog.dto.response.SizeAdviceRes;
import com.springboot.fasearch.modules.catalog.dto.response.SizeChartRes;
import com.springboot.fasearch.modules.catalog.service.ProductAttributeService;
import com.springboot.fasearch.modules.catalog.service.SizeChartService;
import com.springboot.fasearch.shared.ApiResponse;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/v1/products")
@RequiredArgsConstructor
public class PublicCatalogEnrichmentController {

    private final ProductAttributeService attributeService;
    private final SizeChartService sizeChartService;

    @GetMapping("/attribute-facets")
    public ApiResponse<List<AttributeFacetRes>> getAttributeFacets(
            @RequestParam(required = false) Long categoryId,
            @RequestParam(required = false) String brand,
            @RequestParam(required = false) String keyword,
            @RequestParam(defaultValue = "vi") String lang) {
        return ApiResponse.success(200, "Lấy bộ lọc thuộc tính thành công",
                attributeService.getInStockFacets(categoryId, brand, keyword, lang));
    }

    @GetMapping("/{id}/size-chart")
    public ApiResponse<SizeChartRes> getProductSizeChart(@PathVariable Long id) {
        SizeChartRes chart = sizeChartService.getForProduct(id)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Sản phẩm chưa có bảng size."));
        return ApiResponse.success(200, "Lấy bảng size thành công", chart);
    }

    @PostMapping("/{id}/size-advice")
    public ApiResponse<SizeAdviceRes> adviseSize(
            @PathVariable Long id,
            @Valid @RequestBody SizeAdviceReq req) {
        return ApiResponse.success(200, "Gợi ý size thành công", sizeChartService.adviseSize(id, req));
    }
}
