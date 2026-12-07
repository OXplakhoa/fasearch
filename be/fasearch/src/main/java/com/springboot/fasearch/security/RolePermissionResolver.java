package com.springboot.fasearch.security;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;

import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.stereotype.Component;

import com.springboot.fasearch.common.enums.RoleType;
import com.springboot.fasearch.modules.auth.entity.Account;
import com.springboot.fasearch.modules.auth.repository.StaffRoleRepository;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/**
 * Tính quyền hiệu lực của một tài khoản từ tầng cố định và các Vai trò được gán trong DB:
 * <ul>
 *   <li>{@code OWNER}: mọi quyền nghiệp vụ (kể cả {@code ROLE_MANAGE}).</li>
 *   <li>{@code SYSTEM_ADMIN}: KHÔNG BAO GIỜ có quyền nghiệp vụ nào (kể cả nếu có dòng lạ trong DB).</li>
 *   <li>{@code STAFF}: hợp (union) các quyền từ {@code user_roles}/{@code role_permissions} (mã lạ bỏ qua; lỗi DB -> rỗng).</li>
 *   <li>{@code CUSTOMER}: không có quyền nghiệp vụ nào.</li>
 * </ul>
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class RolePermissionResolver {

    private final StaffRoleRepository staffRoleRepository;

    public Set<Permission> permissionsOf(Account account) {
        if (account == null || account.getRole() == null || account.getRole().getName() == null) {
            return EnumSet.noneOf(Permission.class);
        }
        RoleType kind = account.getRole().getName();
        if (kind == RoleType.OWNER) {
            return EnumSet.allOf(Permission.class);
        }
        if (kind == RoleType.SYSTEM_ADMIN || kind != RoleType.STAFF || account.getId() == null) {
            return EnumSet.noneOf(Permission.class);
        }
        return enabledForAccount(account.getId());
    }

    /** Hợp các quyền của những Vai trò được gán cho tài khoản STAFF (chỉ mã thuộc danh mục). */
    public Set<Permission> enabledForAccount(Long accountId) {
        Set<Permission> out = EnumSet.noneOf(Permission.class);
        try {
            for (String code : staffRoleRepository.findPermissionCodesByAccountId(accountId)) {
                Permission.fromCode(code).filter(p -> !Permission.OWNER_ONLY.contains(p)).ifPresent(out::add);
            }
        } catch (RuntimeException e) {
            log.error("Không đọc được user_roles/role_permissions cho tài khoản {}: Nhân viên tạm thời không có quyền nghiệp vụ", accountId, e);
            return EnumSet.noneOf(Permission.class);
        }
        return out;
    }

    /** ROLE_<tầng> + PERM_<mã> cho mỗi quyền hiệu lực. */
    public List<GrantedAuthority> authoritiesOf(Account account) {
        List<GrantedAuthority> authorities = new ArrayList<>();
        if (account == null || account.getRole() == null || account.getRole().getName() == null) {
            return authorities;
        }
        String role = account.getRole().getName().name();
        authorities.add(new SimpleGrantedAuthority(role.startsWith("ROLE_") ? role : "ROLE_" + role));
        for (Permission p : permissionsOf(account)) {
            authorities.add(new SimpleGrantedAuthority(p.authority()));
        }
        if (Boolean.TRUE.equals(account.getIsDemo())) {
            authorities.add(new SimpleGrantedAuthority(SecurityUtils.DEMO_AUTHORITY));
        }
        return authorities;
    }

    /** Mã quyền theo thứ tự danh mục (ổn định cho API và nhật ký). */
    public static List<String> codes(Set<Permission> permissions) {
        return Arrays.stream(Permission.values()).filter(permissions::contains).map(Enum::name).toList();
    }
}
