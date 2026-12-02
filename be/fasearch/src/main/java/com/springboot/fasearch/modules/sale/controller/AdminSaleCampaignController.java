package com.springboot.fasearch.modules.sale.controller;

import java.util.List;

import org.springframework.data.domain.PageRequest;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.DeleteMapping;
import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.shared.PageResponse;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.springboot.fasearch.modules.sale.dto.SaleCampaignReq;
import com.springboot.fasearch.modules.sale.dto.SaleCampaignRes;
import com.springboot.fasearch.modules.sale.dto.SaleItemRes;
import com.springboot.fasearch.modules.sale.dto.SaleItemsReq;
import com.springboot.fasearch.modules.sale.service.SaleCampaignService;
import com.springboot.fasearch.shared.ApiResponse;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/v1/admin/sale-campaigns")
@RequiredArgsConstructor
public class AdminSaleCampaignController {
    private final SaleCampaignService service;

    @GetMapping(params = {"!page", "!size", "!q", "!state"})
    @PreAuthorize("hasAnyAuthority('PERM_PRODUCT_VIEW', 'PERM_PRODUCT_EDIT')")
    public ApiResponse<List<SaleCampaignRes>> list() {
        return ApiResponse.success(200, "Lấy danh sách chiến dịch khuyến mãi thành công", service.listAdmin());
    }

    @GetMapping
    @PreAuthorize("hasAnyAuthority('PERM_PRODUCT_VIEW', 'PERM_PRODUCT_EDIT')")
    public ApiResponse<PageResponse<SaleCampaignRes>> listPage(@RequestParam(required = false) String q,
            @RequestParam(required = false) SaleCampaignService.AdminState state,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "10") int size) {
        if (page < 0 || size < 1 || size > 100 || (q != null && q.length() > 100)) {
            throw new AppException(ErrorCode.INVALID_REQUEST);
        }
        return ApiResponse.success(200, "Lấy danh sách chiến dịch khuyến mãi thành công",
                service.listAdmin(q, state, PageRequest.of(page, size)));
    }

    @GetMapping("/{id}/items")
    @PreAuthorize("hasAnyAuthority('PERM_PRODUCT_VIEW', 'PERM_PRODUCT_EDIT')")
    public ApiResponse<List<SaleItemRes>> items(@PathVariable Long id) {
        return ApiResponse.success(200, "Lấy sản phẩm khuyến mãi thành công", service.adminItems(id));
    }

    @PostMapping
    @PreAuthorize("hasAuthority('PERM_PRODUCT_EDIT')")
    public ApiResponse<SaleCampaignRes> create(@Valid @RequestBody SaleCampaignReq req) {
        return ApiResponse.success(200, "Tạo chiến dịch khuyến mãi thành công", service.create(req));
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('PERM_PRODUCT_EDIT')")
    public ApiResponse<SaleCampaignRes> update(@PathVariable Long id, @Valid @RequestBody SaleCampaignReq req) {
        return ApiResponse.success(200, "Cập nhật chiến dịch khuyến mãi thành công", service.update(id, req));
    }

    @PutMapping("/{id}/items")
    @PreAuthorize("hasAuthority('PERM_PRODUCT_EDIT')")
    public ApiResponse<SaleCampaignRes> replaceItems(@PathVariable Long id, @Valid @RequestBody SaleItemsReq req) {
        return ApiResponse.success(200, "Cập nhật sản phẩm khuyến mãi thành công", service.replaceItems(id, req));
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasAuthority('PERM_PRODUCT_EDIT')")
    public ApiResponse<Boolean> delete(@PathVariable Long id) {
        service.delete(id);
        return ApiResponse.success(200, "Xóa chiến dịch khuyến mãi thành công", true);
    }
}
