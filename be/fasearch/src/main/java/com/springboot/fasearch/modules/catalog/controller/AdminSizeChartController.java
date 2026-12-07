package com.springboot.fasearch.modules.catalog.controller;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.springboot.fasearch.modules.catalog.dto.request.SizeChartUpsertReq;
import com.springboot.fasearch.modules.catalog.dto.response.SizeChartRes;
import com.springboot.fasearch.modules.catalog.service.SizeChartService;
import com.springboot.fasearch.shared.ApiResponse;

import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/v1/admin/size-charts")
@SecurityRequirement(name = "BearerAuth")
@RequiredArgsConstructor
public class AdminSizeChartController {

    private final SizeChartService sizeChartService;

    @GetMapping
    @PreAuthorize("hasAuthority('PERM_PRODUCT_VIEW')")
    public ApiResponse<List<SizeChartRes>> list() {
        return ApiResponse.success(200, "Lấy danh sách bảng size thành công", sizeChartService.listAll());
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAuthority('PERM_PRODUCT_VIEW')")
    public ApiResponse<SizeChartRes> get(@PathVariable Long id) {
        return ApiResponse.success(200, "Lấy chi tiết bảng size thành công", sizeChartService.getById(id));
    }

    @PostMapping
    @PreAuthorize("hasAuthority('PERM_PRODUCT_EDIT')")
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<SizeChartRes> create(@Valid @RequestBody SizeChartUpsertReq req) {
        return ApiResponse.success(201, "Tạo bảng size thành công", sizeChartService.create(req));
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('PERM_PRODUCT_EDIT')")
    public ApiResponse<SizeChartRes> update(@PathVariable Long id, @Valid @RequestBody SizeChartUpsertReq req) {
        return ApiResponse.success(200, "Cập nhật bảng size thành công", sizeChartService.update(id, req));
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasAuthority('PERM_PRODUCT_EDIT')")
    public ApiResponse<Void> delete(@PathVariable Long id) {
        sizeChartService.delete(id);
        return ApiResponse.success(200, "Xóa bảng size thành công", null);
    }
}
