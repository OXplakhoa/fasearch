package com.springboot.fasearch.modules.sale.controller;

import java.util.List;

import org.springframework.data.domain.Pageable;
import org.springframework.data.web.PageableDefault;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.springboot.fasearch.modules.product.dto.response.ProductRes;
import com.springboot.fasearch.modules.sale.dto.SaleCampaignRes;
import com.springboot.fasearch.modules.sale.service.SaleCampaignService;
import com.springboot.fasearch.shared.ApiResponse;
import com.springboot.fasearch.shared.PageResponse;

import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/v1/sale-campaigns")
@RequiredArgsConstructor
public class SaleCampaignController {
    private final SaleCampaignService service;

    @GetMapping
    public ApiResponse<List<SaleCampaignRes>> current() {
        return ApiResponse.success(200, "Lấy danh sách chiến dịch khuyến mãi thành công", service.listCurrent());
    }

    @GetMapping("/{slug}")
    public ApiResponse<SaleCampaignRes> detail(@PathVariable String slug) {
        return ApiResponse.success(200, "Lấy chiến dịch khuyến mãi thành công", service.getPublic(slug));
    }

    @GetMapping("/{slug}/products")
    public ApiResponse<PageResponse<ProductRes>> products(@PathVariable String slug,
            @RequestParam(required = false) Long categoryId, @PageableDefault(page = 0, size = 24) Pageable pageable) {
        return ApiResponse.success(200, "Lấy sản phẩm khuyến mãi thành công", service.publicProducts(slug, categoryId, pageable));
    }
}
