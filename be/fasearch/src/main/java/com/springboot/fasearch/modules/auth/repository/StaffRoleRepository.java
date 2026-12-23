package com.springboot.fasearch.modules.auth.repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.util.StringUtils;

import com.springboot.fasearch.modules.auth.dto.response.RoleSummaryRes;

import lombok.RequiredArgsConstructor;

@Repository
@RequiredArgsConstructor
public class StaffRoleRepository {

    private final JdbcTemplate jdbcTemplate;

    public record RoleRow(
            Long id,
            String name,
            String description,
            boolean isTemplate,
            long assignedAccountCount,
            Instant createdAt,
            Instant updatedAt) {
    }

    public record StaffAccountRow(
            Long accountId,
            String username,
            String status,
            Long employeeId,
            String employeeName) {
    }

    /**
     * Trả hợp (union) mã quyền của mọi Vai trò được gán cho tài khoản STAFF.
     * Gọi trên mỗi request tại JwtAuthenticationFilter -> đóng khi lỗi nằm ở RolePermissionResolver.
     */
    public List<String> findPermissionCodesByAccountId(Long accountId) {
        return jdbcTemplate.queryForList("""
                SELECT DISTINCT rp.permission_code
                FROM user_roles ur
                JOIN role_permissions rp ON rp.role_id = ur.role_id
                WHERE ur.account_id = ?
                """, String.class, accountId);
    }

    public List<RoleRow> findAllRoles() {
        return jdbcTemplate.query("""
                SELECT r.id, r.name, r.description, r.is_template,
                       COUNT(DISTINCT CASE WHEN t.da_xoa = FALSE THEN ur.account_id END) AS assigned_count,
                       r.created_at, r.updated_at
                FROM roles r
                LEFT JOIN user_roles ur ON ur.role_id = r.id
                LEFT JOIN tai_khoan t ON t.ma_tk = ur.account_id
                GROUP BY r.id, r.name, r.description, r.is_template, r.created_at, r.updated_at
                ORDER BY r.is_template DESC, LOWER(r.name) ASC, r.id ASC
                """, (rs, i) -> new RoleRow(
                rs.getLong("id"),
                rs.getString("name"),
                rs.getString("description"),
                rs.getBoolean("is_template"),
                rs.getLong("assigned_count"),
                toInstant(rs.getTimestamp("created_at")),
                toInstant(rs.getTimestamp("updated_at"))));
    }

    public Optional<RoleRow> findRoleById(Long roleId) {
        List<RoleRow> rows = jdbcTemplate.query("""
                SELECT r.id, r.name, r.description, r.is_template,
                       COUNT(DISTINCT CASE WHEN t.da_xoa = FALSE THEN ur.account_id END) AS assigned_count,
                       r.created_at, r.updated_at
                FROM roles r
                LEFT JOIN user_roles ur ON ur.role_id = r.id
                LEFT JOIN tai_khoan t ON t.ma_tk = ur.account_id
                WHERE r.id = ?
                GROUP BY r.id, r.name, r.description, r.is_template, r.created_at, r.updated_at
                """, (rs, i) -> new RoleRow(
                rs.getLong("id"),
                rs.getString("name"),
                rs.getString("description"),
                rs.getBoolean("is_template"),
                rs.getLong("assigned_count"),
                toInstant(rs.getTimestamp("created_at")),
                toInstant(rs.getTimestamp("updated_at"))), roleId);
        return rows.isEmpty() ? Optional.empty() : Optional.of(rows.getFirst());
    }

    public boolean existsByNameIgnoreCase(String name, Long excludeRoleId) {
        Integer count;
        if (excludeRoleId == null) {
            count = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM roles WHERE LOWER(BTRIM(name)) = LOWER(BTRIM(?))",
                    Integer.class, name);
        } else {
            count = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM roles WHERE LOWER(BTRIM(name)) = LOWER(BTRIM(?)) AND id <> ?",
                    Integer.class, name, excludeRoleId);
        }
        return count != null && count > 0;
    }

    public Long insertRole(String name, String description, boolean isTemplate) {
        return jdbcTemplate.queryForObject("""
                INSERT INTO roles (name, description, is_template, created_at, updated_at)
                VALUES (?, ?, ?, NOW(), NOW())
                RETURNING id
                """, Long.class, name, description, isTemplate);
    }

    public int updateRole(Long roleId, String name, String description) {
        return jdbcTemplate.update("""
                UPDATE roles
                SET name = ?, description = ?, updated_at = NOW()
                WHERE id = ?
                """, name, description, roleId);
    }

    public int deleteRole(Long roleId) {
        return jdbcTemplate.update("DELETE FROM roles WHERE id = ?", roleId);
    }

    public List<String> findPermissionCodesByRoleId(Long roleId) {
        return jdbcTemplate.queryForList(
                "SELECT permission_code FROM role_permissions WHERE role_id = ? ORDER BY permission_code ASC",
                String.class, roleId);
    }

    public Map<Long, List<String>> findPermissionCodesByRoleIds(Collection<Long> roleIds) {
        if (roleIds == null || roleIds.isEmpty()) {
            return Collections.emptyMap();
        }
        String placeholders = roleIds.stream().map(id -> "?").collect(Collectors.joining(","));
        Map<Long, List<String>> out = new LinkedHashMap<>();
        for (Long id : roleIds) {
            out.put(id, new ArrayList<>());
        }
        jdbcTemplate.query(
                "SELECT role_id, permission_code FROM role_permissions WHERE role_id IN (" + placeholders
                        + ") ORDER BY permission_code ASC",
                rs -> {
                    long roleId = rs.getLong("role_id");
                    String code = rs.getString("permission_code");
                    out.computeIfAbsent(roleId, k -> new ArrayList<>()).add(code);
                },
                roleIds.toArray());
        return out;
    }

    /** Thay thế theo diff để trigger activity_log chỉ ghi phần thực sự thay đổi. */
    public void replaceRolePermissions(Long roleId, Collection<String> nextCodes) {
        Set<String> current = new LinkedHashSet<>(findPermissionCodesByRoleId(roleId));
        Set<String> target = nextCodes == null ? Set.of() : new LinkedHashSet<>(nextCodes);

        for (String existing : current) {
            if (!target.contains(existing)) {
                jdbcTemplate.update(
                        "DELETE FROM role_permissions WHERE role_id = ? AND permission_code = ?",
                        roleId, existing);
            }
        }
        for (String code : target) {
            if (!current.contains(code)) {
                jdbcTemplate.update(
                        "INSERT INTO role_permissions (role_id, permission_code) VALUES (?, ?) ON CONFLICT DO NOTHING",
                        roleId, code);
            }
        }
    }

    public List<Long> findExistingRoleIds(Collection<Long> roleIds) {
        if (roleIds == null || roleIds.isEmpty()) {
            return List.of();
        }
        String placeholders = roleIds.stream().map(id -> "?").collect(Collectors.joining(","));
        return jdbcTemplate.queryForList(
                "SELECT id FROM roles WHERE id IN (" + placeholders + ")",
                Long.class,
                roleIds.toArray());
    }

    public List<RoleSummaryRes> findRolesByAccountId(Long accountId) {
        return jdbcTemplate.query("""
                SELECT r.id, r.name
                FROM user_roles ur
                JOIN roles r ON r.id = ur.role_id
                WHERE ur.account_id = ?
                ORDER BY LOWER(r.name) ASC, r.id ASC
                """, (rs, i) -> new RoleSummaryRes(rs.getLong("id"), rs.getString("name")), accountId);
    }

    public Map<Long, List<RoleSummaryRes>> findRolesByAccountIds(Collection<Long> accountIds) {
        if (accountIds == null || accountIds.isEmpty()) {
            return Collections.emptyMap();
        }
        String placeholders = accountIds.stream().map(id -> "?").collect(Collectors.joining(","));
        Map<Long, List<RoleSummaryRes>> out = new LinkedHashMap<>();
        for (Long id : accountIds) {
            out.put(id, new ArrayList<>());
        }
        jdbcTemplate.query("""
                SELECT ur.account_id, r.id, r.name
                FROM user_roles ur
                JOIN roles r ON r.id = ur.role_id
                WHERE ur.account_id IN (""" + placeholders + """
                )
                ORDER BY LOWER(r.name) ASC, r.id ASC
                """,
                rs -> {
                    long accountId = rs.getLong("account_id");
                    out.computeIfAbsent(accountId, k -> new ArrayList<>())
                            .add(new RoleSummaryRes(rs.getLong("id"), rs.getString("name")));
                },
                accountIds.toArray());
        return out;
    }

    /** Thay thế vai trò được gán theo diff để trigger activity_log chỉ ghi phần thay đổi. */
    public void replaceUserRoles(Long accountId, Collection<Long> roleIds, Long assignedBy) {
        List<Long> currentIds = jdbcTemplate.queryForList(
                "SELECT role_id FROM user_roles WHERE account_id = ?", Long.class, accountId);
        Set<Long> current = new LinkedHashSet<>(currentIds);
        Set<Long> target = roleIds == null ? Set.of() : new LinkedHashSet<>(roleIds);

        for (Long existing : current) {
            if (!target.contains(existing)) {
                jdbcTemplate.update(
                        "DELETE FROM user_roles WHERE account_id = ? AND role_id = ?",
                        accountId, existing);
            }
        }
        for (Long roleId : target) {
            if (!current.contains(roleId)) {
                jdbcTemplate.update(
                        "INSERT INTO user_roles (account_id, role_id, assigned_by) VALUES (?, ?, ?) ON CONFLICT DO NOTHING",
                        accountId, roleId, assignedBy);
            }
        }
    }

    public void deleteAllUserRolesForAccount(Long accountId) {
        jdbcTemplate.update("DELETE FROM user_roles WHERE account_id = ?", accountId);
    }

    public List<StaffAccountRow> findStaffAccounts(String keyword, boolean unlinked) {
        StringBuilder sql = new StringBuilder("""
                SELECT t.ma_tk, t.ten_dang_nhap, t.trang_thai, nv.ma_nv,
                       NULLIF(BTRIM(CONCAT(COALESCE(nv.ho_nv, ''), ' ', COALESCE(nv.ten_nv, ''))), '') AS employee_name
                FROM tai_khoan t
                JOIN vai_tro v ON v.ma_vai_tro = t.ma_vai_tro
                LEFT JOIN nhan_vien nv ON nv.ma_tk = t.ma_tk AND nv.da_xoa = FALSE
                WHERE t.da_xoa = FALSE
                  AND v.ten_vai_tro = 'STAFF'
                """);
        List<Object> args = new ArrayList<>();
        if (unlinked) {
            sql.append(" AND nv.ma_nv IS NULL");
        }
        if (StringUtils.hasText(keyword)) {
            String pattern = "%" + keyword.trim().toLowerCase() + "%";
            sql.append(" AND (LOWER(t.ten_dang_nhap) LIKE ? OR LOWER(CONCAT(COALESCE(nv.ho_nv, ''), ' ', COALESCE(nv.ten_nv, ''))) LIKE ?)");
            args.add(pattern);
            args.add(pattern);
        }
        sql.append(" ORDER BY t.ma_tk DESC");
        return jdbcTemplate.query(sql.toString(), (rs, i) -> {
            long empRaw = rs.getLong("ma_nv");
            Long empId = rs.wasNull() ? null : empRaw;
            return new StaffAccountRow(
                    rs.getLong("ma_tk"),
                    rs.getString("ten_dang_nhap"),
                    rs.getString("trang_thai"),
                    empId,
                    rs.getString("employee_name"));
        }, args.toArray());
    }

    private static Instant toInstant(Timestamp ts) {
        return ts == null ? null : ts.toInstant();
    }
}
