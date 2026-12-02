package com.springboot.fasearch.modules.collection.controller;

import java.util.List;

import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.springboot.fasearch.modules.collection.dto.CollectionProductsReq;
import com.springboot.fasearch.modules.collection.dto.CollectionReq;
import com.springboot.fasearch.modules.collection.dto.CollectionRes;
import com.springboot.fasearch.modules.collection.service.CollectionService;
import com.springboot.fasearch.shared.ApiResponse;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

/** ADMIN and STAFF (/api/v1/admin/** rule) holding PRODUCT_EDIT. */
@org.springframework.security.access.prepost.PreAuthorize("hasAuthority('PERM_PRODUCT_EDIT')")
@RestController
@RequestMapping("/api/v1/admin/collections")
@RequiredArgsConstructor
public class AdminCollectionController {
    private final CollectionService service;

    @GetMapping
    public ApiResponse<List<CollectionRes>> list() {
        return ApiResponse.success(200, "Lấy danh sách bộ sưu tập thành công", service.listAdmin());
    }

    @GetMapping("/{id}/products")
    public ApiResponse<List<Long>> productIds(@PathVariable Long id) {
        return ApiResponse.success(200, "Lấy sản phẩm bộ sưu tập thành công", service.adminProductIds(id));
    }

    @PostMapping
    public ApiResponse<CollectionRes> create(@Valid @RequestBody CollectionReq req) {
        return ApiResponse.success(200, "Tạo bộ sưu tập thành công", service.create(req));
    }

    @PutMapping("/{id}")
    public ApiResponse<CollectionRes> update(@PathVariable Long id, @Valid @RequestBody CollectionReq req) {
        return ApiResponse.success(200, "Cập nhật bộ sưu tập thành công", service.update(id, req));
    }

    @PutMapping("/{id}/products")
    public ApiResponse<CollectionRes> replaceProducts(@PathVariable Long id,
            @Valid @RequestBody CollectionProductsReq req) {
        return ApiResponse.success(200, "Cập nhật sản phẩm bộ sưu tập thành công", service.replaceProducts(id, req));
    }

    @DeleteMapping("/{id}")
    public ApiResponse<Boolean> delete(@PathVariable Long id) {
        service.delete(id);
        return ApiResponse.success(200, "Xóa bộ sưu tập thành công", true);
    }
}
