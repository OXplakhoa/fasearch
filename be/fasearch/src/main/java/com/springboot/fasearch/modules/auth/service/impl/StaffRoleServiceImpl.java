package com.springboot.fasearch.modules.auth.service.impl;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import com.springboot.fasearch.common.enums.RoleType;
import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.auth.dto.request.StaffRoleCreateReq;
import com.springboot.fasearch.modules.auth.dto.request.StaffRoleUpdateReq;
import com.springboot.fasearch.modules.auth.dto.response.PermissionCatalogGroupRes;
import com.springboot.fasearch.modules.auth.dto.response.RoleSummaryRes;
import com.springboot.fasearch.modules.auth.dto.response.StaffAccountRolesRes;
import com.springboot.fasearch.modules.auth.dto.response.StaffRoleRes;
import com.springboot.fasearch.modules.auth.entity.Account;
import com.springboot.fasearch.modules.auth.repository.AccountRepository;
import com.springboot.fasearch.modules.auth.repository.StaffRoleRepository;
import com.springboot.fasearch.modules.auth.repository.StaffRoleRepository.RoleRow;
import com.springboot.fasearch.modules.auth.repository.StaffRoleRepository.StaffAccountRow;
import com.springboot.fasearch.modules.auth.service.interfaces.StaffRoleService;
import com.springboot.fasearch.modules.user.entity.Employee;
import com.springboot.fasearch.modules.user.repository.EmployeeRepository;
import com.springboot.fasearch.security.DemoPiiMasker;
import com.springboot.fasearch.security.Permission;
import com.springboot.fasearch.security.RolePermissionResolver;
import com.springboot.fasearch.security.SecurityUtils;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

@Slf4j
@Service
@RequiredArgsConstructor
public class StaffRoleServiceImpl implements StaffRoleService {

    private final StaffRoleRepository staffRoleRepository;
    private final AccountRepository accountRepository;
    private final EmployeeRepository employeeRepository;
    private final RolePermissionResolver rolePermissionResolver;

    @Override
    public List<PermissionCatalogGroupRes> catalog() {
        Map<Permission.Group, List<PermissionCatalogGroupRes.PermissionItem>> grouped = new LinkedHashMap<>();
        for (Permission.Group g : Permission.Group.values()) {
            grouped.put(g, new ArrayList<>());
        }
        for (Permission p : Permission.values()) {
            if (Permission.OWNER_ONLY.contains(p)) {
                continue;
            }
            grouped.get(p.group()).add(new PermissionCatalogGroupRes.PermissionItem(p.name(), p.label()));
        }
        return Arrays.stream(Permission.Group.values())
                .filter(g -> !grouped.get(g).isEmpty())
                .map(g -> new PermissionCatalogGroupRes(g.name(), g.label(), grouped.get(g)))
                .toList();
    }

    @Override
    @Transactional(readOnly = true)
    public List<StaffRoleRes> listRoles() {
        List<RoleRow> roles = staffRoleRepository.findAllRoles();
        List<Long> ids = roles.stream().map(RoleRow::id).toList();
        Map<Long, List<String>> permMap = staffRoleRepository.findPermissionCodesByRoleIds(ids);
        return roles.stream()
                .map(r -> toRoleRes(r, permMap.getOrDefault(r.id(), List.of())))
                .toList();
    }

    @Override
    @Transactional(readOnly = true)
    public StaffRoleRes getRole(Long roleId) {
        RoleRow row = staffRoleRepository.findRoleById(roleId)
                .orElseThrow(() -> new AppException(ErrorCode.ROLE_NOT_FOUND));
        List<String> perms = staffRoleRepository.findPermissionCodesByRoleId(roleId);
        return toRoleRes(row, perms);
    }

    @Override
    @Transactional
    public StaffRoleRes createRole(StaffRoleCreateReq req) {
        String name = normalizeName(req.getName());
        if (staffRoleRepository.existsByNameIgnoreCase(name, null)) {
            throw new AppException(ErrorCode.DATA_CONFLICT, "Tên vai trò đã tồn tại.");
        }
        String description = normalizeDescription(req.getDescription());

        Set<Permission> permissions;
        if (req.getFromTemplateId() != null) {
            staffRoleRepository.findRoleById(req.getFromTemplateId())
                    .orElseThrow(() -> new AppException(ErrorCode.ROLE_NOT_FOUND, "Không tìm thấy vai trò mẫu."));
            if (req.getPermissions() == null) {
                permissions = known(staffRoleRepository.findPermissionCodesByRoleId(req.getFromTemplateId()));
            } else {
                permissions = parseAndValidate(req.getPermissions());
            }
        } else {
            permissions = req.getPermissions() == null
                    ? EnumSet.noneOf(Permission.class)
                    : parseAndValidate(req.getPermissions());
        }

        Long id = staffRoleRepository.insertRole(name, description, false);
        staffRoleRepository.replaceRolePermissions(id, RolePermissionResolver.codes(permissions));
        log.info("Created custom staff role [{}] id={}", name, id);
        return getRole(id);
    }

    @Override
    @Transactional
    public StaffRoleRes updateRole(Long roleId, StaffRoleUpdateReq req) {
        staffRoleRepository.findRoleById(roleId)
                .orElseThrow(() -> new AppException(ErrorCode.ROLE_NOT_FOUND));

        String name = normalizeName(req.getName());
        if (staffRoleRepository.existsByNameIgnoreCase(name, roleId)) {
            throw new AppException(ErrorCode.DATA_CONFLICT, "Tên vai trò đã tồn tại.");
        }
        String description = normalizeDescription(req.getDescription());
        Set<Permission> permissions = parseAndValidate(req.getPermissions());

        staffRoleRepository.updateRole(roleId, name, description);
        staffRoleRepository.replaceRolePermissions(roleId, RolePermissionResolver.codes(permissions));
        log.info("Updated staff role [{}] id={} ({} permissions)", name, roleId, permissions.size());
        return getRole(roleId);
    }

    @Override
    @Transactional
    public void deleteRole(Long roleId) {
        staffRoleRepository.findRoleById(roleId)
                .orElseThrow(() -> new AppException(ErrorCode.ROLE_NOT_FOUND));
        staffRoleRepository.deleteRole(roleId);
        log.info("Deleted staff role id={}", roleId);
    }

    @Override
    @Transactional(readOnly = true)
    public List<StaffAccountRolesRes> listStaffAccounts(String keyword, boolean unlinked) {
        boolean demo = SecurityUtils.isDemoAccount();
        String effectiveKeyword = demo ? null : keyword;
        List<StaffAccountRow> rows = staffRoleRepository.findStaffAccounts(effectiveKeyword, unlinked);
        List<Long> accountIds = rows.stream().map(StaffAccountRow::accountId).toList();
        Map<Long, List<RoleSummaryRes>> roleMap = staffRoleRepository.findRolesByAccountIds(accountIds);
        Set<Long> allRoleIds = new LinkedHashSet<>();
        roleMap.values().forEach(list -> list.forEach(r -> allRoleIds.add(r.id())));
        Map<Long, List<String>> rolePermMap = demo ? Map.of() : staffRoleRepository.findPermissionCodesByRoleIds(allRoleIds);

        List<StaffAccountRolesRes> out = new ArrayList<>(rows.size());
        for (StaffAccountRow row : rows) {
            List<RoleSummaryRes> roles = roleMap.getOrDefault(row.accountId(), List.of());
            List<String> effective;
            if (demo) {
                effective = List.of();
            } else {
                Set<Permission> union = EnumSet.noneOf(Permission.class);
                for (RoleSummaryRes role : roles) {
                    union.addAll(known(rolePermMap.get(role.id())));
                }
                effective = RolePermissionResolver.codes(union);
            }
            String username = DemoPiiMasker.shouldMask(row.username())
                    ? DemoPiiMasker.maskName(row.username())
                    : row.username();
            String employeeName = row.employeeName() != null && DemoPiiMasker.shouldMask(row.username())
                    ? DemoPiiMasker.maskName(row.employeeName())
                    : row.employeeName();
            out.add(new StaffAccountRolesRes(
                    row.accountId(),
                    username,
                    row.status(),
                    row.employeeId(),
                    employeeName,
                    roles,
                    effective));
        }
        return out;
    }

    @Override
    @Transactional(readOnly = true)
    public StaffAccountRolesRes getAccountRoles(Long accountId) {
        Account account = accountRepository.findById(accountId)
                .orElseThrow(() -> new AppException(ErrorCode.ACCOUNT_NOT_FOUND));
        if (account.getRole() == null || account.getRole().getName() != RoleType.STAFF) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Chỉ tài khoản nhân viên mới có Vai trò.");
        }
        return buildAccountRolesRes(account);
    }

    @Override
    @Transactional
    public StaffAccountRolesRes assignAccountRoles(Long accountId, List<Long> roleIds, String actorUsername) {
        Account account = accountRepository.findById(accountId)
                .orElseThrow(() -> new AppException(ErrorCode.ACCOUNT_NOT_FOUND));
        RoleType kind = account.getRole() != null ? account.getRole().getName() : null;
        if (kind == RoleType.SYSTEM_ADMIN) {
            throw new AppException(ErrorCode.ACCESS_DENIED,
                    "Không thể gán vai trò hoặc quyền nghiệp vụ cho tài khoản Quản trị hệ thống.");
        }
        if (kind != RoleType.STAFF) {
            throw new AppException(ErrorCode.INVALID_REQUEST,
                    "Chỉ gán được vai trò cho tài khoản nhân viên.");
        }
        if (roleIds == null) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Thiếu danh sách vai trò.");
        }
        Set<Long> uniqueIds = new LinkedHashSet<>();
        for (Long id : roleIds) {
            if (id == null || id <= 0) {
                throw new AppException(ErrorCode.INVALID_REQUEST, "Mã vai trò không hợp lệ.");
            }
            uniqueIds.add(id);
        }
        if (!uniqueIds.isEmpty()) {
            List<Long> existing = staffRoleRepository.findExistingRoleIds(uniqueIds);
            if (existing.size() != uniqueIds.size()) {
                throw new AppException(ErrorCode.ROLE_NOT_FOUND, "Một hoặc nhiều vai trò không tồn tại.");
            }
        }
        if (!SecurityUtils.hasRole(RoleType.OWNER.name()) && actorUsername != null
                && actorUsername.equals(account.getUsername())) {
            throw new AppException(ErrorCode.ACCESS_DENIED, "Không thể tự đổi vai trò của chính mình.");
        }
        Long actorId = StringUtils.hasText(actorUsername)
                ? accountRepository.findByUsername(actorUsername).map(Account::getId).orElse(null)
                : null;
        staffRoleRepository.replaceUserRoles(accountId, uniqueIds, actorId);
        log.info("Assigned roles {} to staff account id={} by actor={}", uniqueIds, accountId, actorId);
        return buildAccountRolesRes(account);
    }

    private StaffAccountRolesRes buildAccountRolesRes(Account account) {
        List<RoleSummaryRes> roles = staffRoleRepository.findRolesByAccountId(account.getId());
        List<String> effective = RolePermissionResolver.codes(rolePermissionResolver.permissionsOf(account));
        Employee emp = employeeRepository.findByAccountId(account.getId()).orElse(null);
        String employeeName = emp == null ? null
                : ((emp.getFirstName() == null ? "" : emp.getFirstName().trim()) + " "
                        + (emp.getLastName() == null ? "" : emp.getLastName().trim())).trim();
        if (employeeName != null && employeeName.isEmpty()) {
            employeeName = null;
        }
        String username = DemoPiiMasker.shouldMask(account.getUsername())
                ? DemoPiiMasker.maskName(account.getUsername())
                : account.getUsername();
        if (employeeName != null && DemoPiiMasker.shouldMask(account.getUsername())) {
            employeeName = DemoPiiMasker.maskName(employeeName);
        }
        return new StaffAccountRolesRes(
                account.getId(),
                username,
                account.getStatus() != null ? account.getStatus().name() : null,
                emp != null ? emp.getId() : null,
                employeeName,
                roles,
                effective);
    }

    private static StaffRoleRes toRoleRes(RoleRow row, List<String> rawCodes) {
        Set<Permission> known = known(rawCodes);
        return new StaffRoleRes(
                row.id(),
                row.name(),
                row.description(),
                row.isTemplate(),
                RolePermissionResolver.codes(known),
                row.assignedAccountCount(),
                row.createdAt(),
                row.updatedAt());
    }

    private static String normalizeName(String raw) {
        if (!StringUtils.hasText(raw)) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Tên vai trò không được để trống.");
        }
        String trimmed = raw.trim();
        if (trimmed.length() < 2 || trimmed.length() > 100) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Tên vai trò phải từ 2 đến 100 ký tự.");
        }
        return trimmed;
    }

    private static String normalizeDescription(String raw) {
        if (raw == null) {
            return null;
        }
        String trimmed = raw.trim();
        if (trimmed.isEmpty()) {
            return null;
        }
        if (trimmed.length() > 500) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Mô tả tối đa 500 ký tự.");
        }
        return trimmed;
    }

    private static Set<Permission> parseAndValidate(List<String> codes) {
        Set<Permission> out = EnumSet.noneOf(Permission.class);
        List<String> unknown = new ArrayList<>();
        for (String code : codes) {
            Permission.fromCode(code).ifPresentOrElse(out::add, () -> unknown.add(String.valueOf(code)));
        }
        if (out.stream().anyMatch(Permission.OWNER_ONLY::contains)) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Quyền này chỉ dành cho Chủ cửa hàng, không đưa vào vai trò.");
        }
        if (!unknown.isEmpty()) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Mã quyền không hợp lệ: " + String.join(", ", unknown));
        }
        return out;
    }

    private static Set<Permission> known(List<String> codes) {
        Set<Permission> out = EnumSet.noneOf(Permission.class);
        if (codes != null) {
            for (String code : codes) {
                Permission.fromCode(code).filter(p -> !Permission.OWNER_ONLY.contains(p)).ifPresent(out::add);
            }
        }
        return out;
    }
}
