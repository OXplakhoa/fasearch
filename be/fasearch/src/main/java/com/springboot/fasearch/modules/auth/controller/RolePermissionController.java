package com.springboot.fasearch.modules.auth.controller;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.springboot.fasearch.modules.auth.dto.request.AssignUserRolesReq;
import com.springboot.fasearch.modules.auth.dto.request.StaffRoleCreateReq;
import com.springboot.fasearch.modules.auth.dto.request.StaffRoleUpdateReq;
import com.springboot.fasearch.modules.auth.dto.response.PermissionCatalogGroupRes;
import com.springboot.fasearch.modules.auth.dto.response.StaffAccountRolesRes;
import com.springboot.fasearch.modules.auth.dto.response.StaffRoleRes;
import com.springboot.fasearch.modules.auth.service.interfaces.StaffRoleService;
import com.springboot.fasearch.shared.ApiResponse;

import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

/** Quản lý Vai trò nhân viên và gán Vai trò cho tài khoản STAFF: quyền {@code PERM_ROLE_MANAGE} (mặc định chỉ OWNER). */
@SecurityRequirement(name = "BearerAuth")
@RestController
@RequestMapping("/api/v1/auth/roles")
@RequiredArgsConstructor
@PreAuthorize("hasAuthority('PERM_ROLE_MANAGE')")
public class RolePermissionController {

    private final StaffRoleService staffRoleService;

    @GetMapping("/permissions-catalog")
    @ResponseStatus(HttpStatus.OK)
    public ApiResponse<List<PermissionCatalogGroupRes>> catalog() {
        return ApiResponse.success(200, "Lấy danh mục quyền thành công", staffRoleService.catalog());
    }

    @GetMapping
    @ResponseStatus(HttpStatus.OK)
    public ApiResponse<List<StaffRoleRes>> listRoles() {
        return ApiResponse.success(200, "Lấy danh sách vai trò thành công", staffRoleService.listRoles());
    }

    @GetMapping("/{id}")
    @ResponseStatus(HttpStatus.OK)
    public ApiResponse<StaffRoleRes> getRole(@PathVariable Long id) {
        return ApiResponse.success(200, "Lấy thông tin vai trò thành công", staffRoleService.getRole(id));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<StaffRoleRes> createRole(@Valid @RequestBody StaffRoleCreateReq req) {
        return ApiResponse.success(201, "Tạo vai trò thành công", staffRoleService.createRole(req));
    }

    @PutMapping("/{id}")
    @ResponseStatus(HttpStatus.OK)
    public ApiResponse<StaffRoleRes> updateRole(@PathVariable Long id, @Valid @RequestBody StaffRoleUpdateReq req) {
        return ApiResponse.success(200, "Đã lưu vai trò", staffRoleService.updateRole(id, req));
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.OK)
    public ApiResponse<Boolean> deleteRole(@PathVariable Long id) {
        staffRoleService.deleteRole(id);
        return ApiResponse.success(200, "Đã xóa vai trò", true);
    }

    @GetMapping("/staff-accounts")
    @ResponseStatus(HttpStatus.OK)
    public ApiResponse<List<StaffAccountRolesRes>> listStaffAccounts(
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false, defaultValue = "false") boolean unlinked) {
        return ApiResponse.success(200, "Lấy danh sách tài khoản nhân viên thành công",
                staffRoleService.listStaffAccounts(keyword, unlinked));
    }

    @GetMapping("/accounts/{accountId}")
    @ResponseStatus(HttpStatus.OK)
    public ApiResponse<StaffAccountRolesRes> getAccountRoles(@PathVariable Long accountId) {
        return ApiResponse.success(200, "Lấy vai trò của nhân viên thành công",
                staffRoleService.getAccountRoles(accountId));
    }

    @PutMapping("/accounts/{accountId}")
    @ResponseStatus(HttpStatus.OK)
    public ApiResponse<StaffAccountRolesRes> assignAccountRoles(
            @PathVariable Long accountId,
            @Valid @RequestBody AssignUserRolesReq req,
            Authentication authentication) {
        String actor = authentication == null ? null : authentication.getName();
        return ApiResponse.success(200, "Đã cập nhật vai trò cho nhân viên",
                staffRoleService.assignAccountRoles(accountId, req.getRoleIds(), actor));
    }
}
