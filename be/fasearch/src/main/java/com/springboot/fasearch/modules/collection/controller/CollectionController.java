package com.springboot.fasearch.modules.collection.controller;

import java.util.List;

import org.springframework.data.domain.Pageable;
import org.springframework.data.web.PageableDefault;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.springboot.fasearch.modules.collection.dto.CollectionRes;
import com.springboot.fasearch.modules.collection.service.CollectionService;
import com.springboot.fasearch.modules.product.dto.response.ProductRes;
import com.springboot.fasearch.shared.ApiResponse;
import com.springboot.fasearch.shared.PageResponse;

import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/v1/collections")
@RequiredArgsConstructor
public class CollectionController {
    private final CollectionService service;

    @GetMapping
    public ApiResponse<List<CollectionRes>> list() {
        return ApiResponse.success(200, "Lấy danh sách bộ sưu tập thành công", service.listPublic());
    }

    @GetMapping("/{slug}")
    public ApiResponse<CollectionRes> detail(@PathVariable String slug) {
        return ApiResponse.success(200, "Lấy bộ sưu tập thành công", service.getPublic(slug));
    }

    @GetMapping("/{slug}/products")
    public ApiResponse<PageResponse<ProductRes>> products(@PathVariable String slug,
            @PageableDefault(page = 0, size = 24) Pageable pageable) {
        return ApiResponse.success(200, "Lấy sản phẩm bộ sưu tập thành công", service.publicProducts(slug, pageable));
    }
}
