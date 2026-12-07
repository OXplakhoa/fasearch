package com.springboot.fasearch.security;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import java.util.stream.Collectors;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * End-to-end trên PostgreSQL thật (Flyway V1..V60):
 * - Di chuyển dữ liệu V60: admin -> SYSTEM_ADMIN, nhanvien1 -> STAFF giữ vai trò "Quản lý cửa hàng",
 *   4 mẫu Role sẵn sàng chỉnh sửa, chưa có OWNER sau di chuyển (ngoài tài khoản demo owner của V60_1).
 * - SYSTEM_ADMIN tạo tài khoản OWNER, bị chặn 403 ở mọi endpoint nghiệp vụ & phân quyền (kể cả nếu có dòng user_roles),
 *   chỉ xem được nhật ký hệ thống (403 trên chi tiết nhật ký nghiệp vụ).
 * - OWNER tạo/sửa/xóa Role, gán 2 Role cho nhân viên -> hợp quyền có hiệu lực ngay request kế tiếp và được ghi activity_log.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class RolePermissionPostgresIntegrationTest {

    @DynamicPropertySource
    static void datasource(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> "jdbc:postgresql://" + env("DEMO_TEST_DB_HOST", "127.0.0.1") + ":"
                + env("DEMO_TEST_DB_PORT", "55440") + "/" + env("DEMO_TEST_DB_NAME", "fasearch_demo_integrated_20261030"));
        registry.add("spring.datasource.username", () -> env("DEMO_TEST_DB_USER", "fasearch"));
        registry.add("spring.datasource.password", () -> env("DEMO_TEST_DB_PASSWORD", ""));
        registry.add("spring.datasource.hikari.maximum-pool-size", () -> "3");
    }

    private static String env(String key, String fallback) {
        String value = System.getenv(key);
        return value == null || value.isBlank() ? fallback : value;
    }

    @LocalServerPort private int port;
    @Autowired private JwtProvider jwtProvider;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private PasswordEncoder passwordEncoder;

    private final HttpClient http = HttpClient.newHttpClient();
    private final ObjectMapper json = new ObjectMapper();
    private Long defaultStaffRoleId;
    private Long staffAccountId;
    private String sysAdmin;
    private String owner;
    private String staff;
    private String customer;
    private Long customerId;

    private record Resp(int status, String body) {
    }

    @BeforeEach
    void setUp() {
        defaultStaffRoleId = jdbc.queryForObject(
                "select id from roles where lower(btrim(name)) = lower('Quản lý cửa hàng')", Long.class);
        staffAccountId = jdbc.queryForObject(
                "select ma_tk from tai_khoan where ten_dang_nhap = 'nhanvien1'", Long.class);

        ensureOwnerFixture();
        sysAdmin = token("admin", "SYSTEM_ADMIN");
        owner = token("it_owner", "OWNER");
        staff = token("nhanvien1", "STAFF");
        customer = token("khachhang1", "CUSTOMER");
        customerId = jdbc.queryForObject(
                "select k.ma_kh from khach_hang k join tai_khoan t on t.ma_tk = k.ma_tk where t.ten_dang_nhap = 'khachhang1'",
                Long.class);
    }

    private void ensureOwnerFixture() {
        Long count = jdbc.queryForObject(
                "select count(*) from tai_khoan where ten_dang_nhap = 'it_owner'", Long.class);
        if (count == null || count == 0) {
            Long ownerRoleId = jdbc.queryForObject(
                    "select ma_vai_tro from vai_tro where ten_vai_tro = 'OWNER' and coalesce(da_xoa, false) = false",
                    Long.class);
            jdbc.update("""
                    insert into tai_khoan (ten_dang_nhap, mat_khau, email, trang_thai, ma_vai_tro, da_xoa, ngay_xac_thuc_email)
                    values ('it_owner', ?, 'it_owner@fasearch.invalid', 'ACTIVE', ?, false, now())
                    """, passwordEncoder.encode("OwnerPass@123"), ownerRoleId);
        }
    }

    @AfterEach
    void restoreDefaults() {
        jdbc.update("delete from user_roles where account_id = ?", staffAccountId);
        jdbc.update("insert into user_roles (account_id, role_id) values (?, ?) on conflict do nothing",
                staffAccountId, defaultStaffRoleId);
        setRolePermissions(defaultStaffRoleId, Permission.staffDefaults());
    }

    private String token(String username, String role) {
        Map<String, Object> row = jdbc.queryForMap(
                "select ma_tk, coalesce(token_version, 0) v from tai_khoan where ten_dang_nhap = ?", username);
        jdbc.update("update tai_khoan set trang_thai = 'ACTIVE', da_xoa = false where ten_dang_nhap = ?", username);
        return jwtProvider.generateToken(username, role, ((Number) row.get("ma_tk")).longValue(),
                ((Number) row.get("v")).longValue());
    }

    private void setStaffPermissionsViaDefaultRole(Set<Permission> permissions) {
        jdbc.update("delete from user_roles where account_id = ?", staffAccountId);
        jdbc.update("insert into user_roles (account_id, role_id) values (?, ?) on conflict do nothing",
                staffAccountId, defaultStaffRoleId);
        setRolePermissions(defaultStaffRoleId, permissions);
    }

    private void setRolePermissions(Long roleId, Set<Permission> permissions) {
        jdbc.update("delete from role_permissions where role_id = ?", roleId);
        for (Permission p : permissions) {
            jdbc.update("insert into role_permissions (role_id, permission_code) values (?, ?)", roleId, p.name());
        }
    }

    private static Set<Permission> allExcept(Permission... removed) {
        Set<Permission> set = EnumSet.allOf(Permission.class);
        for (Permission p : removed) {
            set.remove(p);
        }
        return set;
    }

    private Resp call(String token, String method, String path, String body) {
        try {
            HttpRequest.Builder b = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                    .header("Content-Type", "application/json").header("Authorization", "Bearer " + token);
            b.method(method, body == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(body));
            HttpResponse<String> r = http.send(b.build(), HttpResponse.BodyHandlers.ofString());
            return new Resp(r.statusCode(), r.body());
        } catch (Exception e) {
            throw new IllegalStateException(method + " " + path, e);
        }
    }

    private Set<String> myPermissions(String token) throws Exception {
        Resp r = call(token, "GET", "/api/v1/auth/my-info", null);
        assertThat(r.status()).as(r.body()).isEqualTo(200);
        Set<String> out = new TreeSet<>();
        json.readTree(r.body()).path("result").path("permissions").forEach(n -> out.add(n.asText()));
        return out;
    }

    @Test
    void v60MigrationMapsAccountsSeedsTemplatesAndKeepsStaffWorking() {
        assertThat(jdbc.queryForObject(
                "select v.ten_vai_tro from tai_khoan t join vai_tro v on v.ma_vai_tro = t.ma_vai_tro where t.ten_dang_nhap = 'admin'",
                String.class)).isEqualTo("SYSTEM_ADMIN");
        assertThat(jdbc.queryForObject(
                "select v.ten_vai_tro from tai_khoan t join vai_tro v on v.ma_vai_tro = t.ma_vai_tro where t.ten_dang_nhap = 'nhanvien1'",
                String.class)).isEqualTo("STAFF");
        assertThat(jdbc.queryForObject(
                "select count(*) from tai_khoan t join vai_tro v on v.ma_vai_tro = t.ma_vai_tro where v.ten_vai_tro = 'OWNER' and t.ten_dang_nhap not in ('it_owner', 'owner')",
                Long.class)).isZero();

        List<String> templates = jdbc.queryForList(
                "select name from roles where is_template = true order by name", String.class);
        assertThat(templates).containsExactlyInAnyOrder("Kinh doanh", "Vận hành / Kho", "Kế toán", "Nội dung");

        List<String> seeded = jdbc.queryForList(
                "select permission_code from role_permissions where role_id = ?", String.class, defaultStaffRoleId);
        assertThat(new TreeSet<>(seeded)).isEqualTo(Permission.staffDefaults().stream().map(Enum::name)
                .collect(Collectors.toCollection(TreeSet::new)));

        Long staffAssignedCount = jdbc.queryForObject(
                "select count(*) from user_roles where account_id = ? and role_id = ?",
                Long.class, staffAccountId, defaultStaffRoleId);
        assertThat(staffAssignedCount).isOne();
    }

    @Test
    void systemAdminCannotTouchBusinessEvenIfStrayUserRolesRowInserted() throws Exception {
        Long adminId = jdbc.queryForObject("select ma_tk from tai_khoan where ten_dang_nhap = 'admin'", Long.class);
        // Simulate a tampered DB row: RolePermissionResolver must still return 0 business permissions for SYSTEM_ADMIN
        jdbc.update("insert into user_roles (account_id, role_id) values (?, ?) on conflict do nothing",
                adminId, defaultStaffRoleId);
        try {
            assertThat(myPermissions(sysAdmin)).isEmpty();
            assertThat(call(sysAdmin, "GET", "/api/v1/orders?page=0&size=1", null).status()).isEqualTo(403);
            assertThat(call(sysAdmin, "GET", "/api/v1/analytics/revenue?startDate=2026-01-01&endDate=2026-01-31", null).status())
                    .isEqualTo(403);
            assertThat(call(sysAdmin, "POST", "/api/v1/products", "{}").status()).isEqualTo(403);
            assertThat(call(sysAdmin, "GET", "/api/v1/auth/roles", null).status()).isEqualTo(403);
            assertThat(call(sysAdmin, "PUT", "/api/v1/auth/roles/accounts/" + adminId,
                    "{\"roleIds\":[" + defaultStaffRoleId + "]}").status()).isEqualTo(403);
        } finally {
            jdbc.update("delete from user_roles where account_id = ?", adminId);
        }
    }

    @Test
    void systemAdminCanCreateOwnerAccountAndViewHealthTechnicalCounts() throws Exception {
        String uniq = Long.toString(System.nanoTime(), 36);
        String body = json.writeValueAsString(Map.of(
                "username", "owner_" + uniq,
                "password", "SecretPass@123",
                "email", "owner_" + uniq + "@fasearch.invalid",
                "role", "OWNER"));
        // An active OWNER already exists (it_owner): System Admin may no longer create one, only an Owner may.
        assertThat(call(sysAdmin, "POST", "/api/v1/auth/accounts", body).status()).isEqualTo(403);
        Resp created = call(owner, "POST", "/api/v1/auth/accounts", body);
        try {
            assertThat(created.status()).as(created.body()).isEqualTo(201);
            assertThat(json.readTree(created.body()).path("result").path("role").asText()).isEqualTo("OWNER");
        } finally {
            jdbc.update("delete from tai_khoan where ten_dang_nhap = ?", "owner_" + uniq);
        }

        // Owner cannot call system health or account endpoints
        assertThat(call(owner, "GET", "/api/v1/auth/accounts", null).status()).isEqualTo(403);
        assertThat(call(owner, "GET", "/api/v1/admin/system/health", null).status()).isEqualTo(403);

        Resp health = call(sysAdmin, "GET", "/api/v1/admin/system/health", null);
        assertThat(health.status()).isEqualTo(200);
        assertThat(json.readTree(health.body()).path("result").has("technicalCounts")).isTrue();
    }

    /** One readable GET per VIEW-type permission: refused without it, served with only it, OWNER always passes, SYSTEM_ADMIN always 403. */
    @Test
    void everyReadPermissionIsEnforcedOverHttp() {
        Map<Permission, String> reads = new java.util.LinkedHashMap<>();
        reads.put(Permission.ORDER_VIEW, "/api/v1/orders?page=0&size=1");
        reads.put(Permission.CUSTOMER_VIEW, "/api/v1/users/customers?page=0&size=1");
        reads.put(Permission.EMPLOYEE_VIEW, "/api/v1/users/employees?page=0&size=1");
        reads.put(Permission.PRODUCT_VIEW, "/api/v1/admin/products/drafts?page=0&size=1");
        reads.put(Permission.REVIEW_MODERATE, "/api/v1/admin/reviews?page=0&size=1");
        reads.put(Permission.INVENTORY_VIEW, "/api/v1/inventory/stock?page=0&size=1");
        reads.put(Permission.PROMOTION_VIEW, "/api/v1/khuyen-mai?page=0&size=1");
        reads.put(Permission.LOYALTY_POLICY_VIEW, "/api/v1/thanh-vien/chinh-sach/hang");
        reads.put(Permission.REPORT_VIEW, "/api/v1/analytics/revenue?startDate=2026-01-01&endDate=2026-01-31");
        reads.put(Permission.TRASH_VIEW, "/api/v1/admin/trash/products?page=0&size=1");
        reads.put(Permission.POS_USE, "/api/v1/orders/pos/drafts");
        reads.put(Permission.PRODUCT_IMPORT, "/api/v1/admin/csv/products/template");
        List<String> problems = new ArrayList<>();
        for (var e : reads.entrySet()) {
            setStaffPermissionsViaDefaultRole(allExcept(e.getKey()));
            int off = call(staff, "GET", e.getValue(), null).status();
            setStaffPermissionsViaDefaultRole(EnumSet.of(e.getKey()));
            int on = call(staff, "GET", e.getValue(), null).status();
            int asOwner = call(owner, "GET", e.getValue(), null).status();
            int asSysAdmin = call(sysAdmin, "GET", e.getValue(), null).status();
            if (off != 403 || on != 200 || asOwner != 200 || asSysAdmin != 403) {
                problems.add(e.getKey() + " off=" + off + " on=" + on + " owner=" + asOwner + " sys=" + asSysAdmin);
            }
        }
        setStaffPermissionsViaDefaultRole(EnumSet.of(Permission.DATA_EXPORT));
        int exportOnly = call(staff, "GET", "/api/v1/admin/csv/products", null).status();
        setStaffPermissionsViaDefaultRole(EnumSet.of(Permission.PRODUCT_VIEW));
        int viewOnly = call(staff, "GET", "/api/v1/admin/csv/products", null).status();
        setStaffPermissionsViaDefaultRole(EnumSet.of(Permission.DATA_EXPORT, Permission.PRODUCT_VIEW));
        int both = call(staff, "GET", "/api/v1/admin/csv/products", null).status();
        if (exportOnly != 403 || viewOnly != 403 || both != 200) {
            problems.add("DATA_EXPORT export=" + exportOnly + " view=" + viewOnly + " both=" + both);
        }
        assertThat(problems).isEmpty();
    }

    /** Owner creates two custom Roles, assigns both to staff -> union takes effect on next request & is audited. */
    @Test
    void ownerCreatesCustomRolesAssignsUnionToStaffAndAudits() throws Exception {
        String suffix = Long.toString(System.nanoTime(), 36);
        Long acctTemplateId = jdbc.queryForObject("select id from roles where name = 'Kế toán'", Long.class);

        Resp r1 = call(owner, "POST", "/api/v1/auth/roles", json.writeValueAsString(Map.of(
                "name", "Kế toán ca A " + suffix,
                "description", "Báo cáo và export",
                "fromTemplateId", acctTemplateId)));
        assertThat(r1.status()).as(r1.body()).isEqualTo(201);
        long role1Id = json.readTree(r1.body()).path("result").path("id").asLong();

        Resp r2 = call(owner, "POST", "/api/v1/auth/roles", json.writeValueAsString(Map.of(
                "name", "Nội dung ca A " + suffix,
                "permissions", List.of("PRODUCT_VIEW", "CATEGORY_MANAGE"))));
        assertThat(r2.status()).as(r2.body()).isEqualTo(201);
        long role2Id = json.readTree(r2.body()).path("result").path("id").asLong();

        try {
            // Assign Role 1 ("Kế toán" clone): report allowed, category manage denied
            Resp a1 = call(owner, "PUT", "/api/v1/auth/roles/accounts/" + staffAccountId,
                    json.writeValueAsString(Map.of("roleIds", List.of(role1Id))));
            assertThat(a1.status()).as(a1.body()).isEqualTo(200);
            assertThat(call(staff, "GET", "/api/v1/analytics/revenue?startDate=2026-01-01&endDate=2026-01-31", null).status())
                    .isEqualTo(200);
            assertThat(call(staff, "POST", "/api/v1/categories", "{\"categoryName\":\"IT-" + suffix + "\"}").status())
                    .isEqualTo(403);

            // Assign union [Role 1, Role 2]: both report AND category manage pass on next request without re-login!
            Resp a2 = call(owner, "PUT", "/api/v1/auth/roles/accounts/" + staffAccountId,
                    json.writeValueAsString(Map.of("roleIds", List.of(role1Id, role2Id))));
            assertThat(a2.status()).as(a2.body()).isEqualTo(200);
            assertThat(myPermissions(staff)).contains("REPORT_VIEW", "CATEGORY_MANAGE", "PRODUCT_VIEW");
            assertThat(call(staff, "GET", "/api/v1/analytics/revenue?startDate=2026-01-01&endDate=2026-01-31", null).status())
                    .isEqualTo(200);
            assertThat(call(staff, "POST", "/api/v1/categories", "{\"categoryName\":\"IT2-" + suffix + "\"}").status())
                    .isNotIn(401, 403);

            // Audit log captures ROLE, ROLE_PERMISSION, USER_ROLE
            List<String> loggedTypes = jdbc.queryForList(
                    "select distinct object_type from activity_log where object_type in ('ROLE','ROLE_PERMISSION','USER_ROLE')",
                    String.class);
            assertThat(loggedTypes).contains("ROLE", "ROLE_PERMISSION", "USER_ROLE");
        } finally {
            jdbc.update("delete from user_roles where account_id = ?", staffAccountId);
            jdbc.update("insert into user_roles (account_id, role_id) values (?, ?) on conflict do nothing",
                    staffAccountId, defaultStaffRoleId);
            call(owner, "DELETE", "/api/v1/auth/roles/" + role1Id, null);
            call(owner, "DELETE", "/api/v1/auth/roles/" + role2Id, null);
        }
    }

    @Test
    void systemAdminAuditIsScopedToSystemAndAiSyncEntries() throws Exception {
        String uniq = UUID.randomUUID().toString().substring(0, 8);
        Long bizAuditId = jdbc.queryForObject("""
                insert into activity_log (actor_username, actor_role, action, object_type, object_id, object_label, changes)
                values ('it_owner', 'OWNER', 'CREATE', 'ORDER', '999', ?, '{}'::jsonb) returning id
                """, Long.class, "ORD-" + uniq);
        Long sysAuditId = jdbc.queryForObject("""
                insert into activity_log (actor_username, actor_role, action, object_type, object_id, object_label, changes)
                values ('admin', 'SYSTEM_ADMIN', 'UPDATE', 'ACCOUNT', '1', ?, '{}'::jsonb) returning id
                """, Long.class, "ACC-" + uniq);

        // SYSTEM_ADMIN sees ACCOUNT audit, gets 403 on ORDER audit detail
        assertThat(call(sysAdmin, "GET", "/api/v1/admin/audit/" + sysAuditId, null).status()).isEqualTo(200);
        assertThat(call(sysAdmin, "GET", "/api/v1/admin/audit/" + bizAuditId, null).status()).isEqualTo(403);

        // OWNER sees ORDER audit, gets 403 on ACCOUNT audit detail
        assertThat(call(owner, "GET", "/api/v1/admin/audit/" + bizAuditId, null).status()).isEqualTo(200);
        assertThat(call(owner, "GET", "/api/v1/admin/audit/" + sysAuditId, null).status()).isEqualTo(403);
    }

    @Test
    void myInfoPermissionsPerAccountKind() throws Exception {
        setStaffPermissionsViaDefaultRole(EnumSet.of(Permission.ORDER_VIEW, Permission.TRASH_VIEW));
        assertThat(myPermissions(staff)).containsExactlyInAnyOrder("ORDER_VIEW", "TRASH_VIEW");
        assertThat(myPermissions(owner)).hasSize(Permission.values().length);
        assertThat(myPermissions(sysAdmin)).isEmpty();
        assertThat(myPermissions(customer)).isEmpty();
    }

    @Test
    void customerFlowsUnchangedWithAllStaffPermissionsOff() throws Exception {
        setStaffPermissionsViaDefaultRole(EnumSet.noneOf(Permission.class));
        assertThat(call(customer, "GET", "/api/v1/orders?page=0&size=5", null).status()).isEqualTo(200);
        Long ownOrder = jdbc.queryForObject("select min(ma_don_hang) from don_hang where ma_kh = ?", Long.class, customerId);
        if (ownOrder != null) {
            assertThat(call(customer, "GET", "/api/v1/orders/" + ownOrder, null).status()).isEqualTo(200);
            assertThat(call(customer, "POST", "/api/v1/payments/calculate", "{\"orderId\":" + ownOrder + "}").status())
                    .isNotIn(401, 403);
            assertThat(call(customer, "POST", "/api/v1/orders/" + ownOrder + "/cancel", "{\"reason\":\"o1\"}").status())
                    .isNotIn(401, 403);
        }
        assertThat(call(customer, "GET", "/api/v1/users/customers/" + customerId, null).status()).isEqualTo(200);
        Resp patch = call(customer, "PATCH", "/api/v1/users/customers/" + customerId, "{\"address\":\"12 O1 Test\"}");
        assertThat(patch.status()).as(patch.body()).isEqualTo(200);
        assertThat(call(customer, "GET", "/api/v1/users/employees", null).status()).isEqualTo(403);
        assertThat(call(customer, "GET", "/api/v1/analytics/revenue?startDate=2026-01-01&endDate=2026-01-02", null).status())
                .isEqualTo(403);
        assertThat(call(staff, "GET", "/api/v1/orders?page=0&size=1", null).status()).isEqualTo(403);
        assertThat(call(staff, "GET", "/api/v1/users/customers/" + customerId, null).status()).isEqualTo(403);
    }

    @Test
    void systemAdminCannotChangeOwnRoleOrStatusInTheBackend() {
        Long sysAdminId = jdbc.queryForObject("select ma_tk from tai_khoan where ten_dang_nhap = 'admin'", Long.class);
        assertThat(call(sysAdmin, "PATCH", "/api/v1/auth/accounts/" + sysAdminId, "{\"role\":\"STAFF\"}").status())
                .isEqualTo(403);
        assertThat(call(sysAdmin, "PATCH", "/api/v1/auth/accounts/" + sysAdminId, "{\"status\":\"LOCKED\"}").status())
                .isEqualTo(403);
        assertThat(jdbc.queryForObject(
                "select v.ten_vai_tro from tai_khoan t join vai_tro v on v.ma_vai_tro = t.ma_vai_tro where t.ma_tk = ?",
                String.class, sysAdminId)).isEqualTo("SYSTEM_ADMIN");
    }

    @Test
    void staffCannotRestoreAdminLinkedEmployeeProfile() {
        Long sysAdminRole = jdbc.queryForObject(
                "select ma_vai_tro from vai_tro where ten_vai_tro = 'SYSTEM_ADMIN' and coalesce(da_xoa, false) = false",
                Long.class);
        String uniq = Long.toString(System.nanoTime(), 36);
        Long accountId = jdbc.queryForObject(
                "insert into tai_khoan (ten_dang_nhap, mat_khau, email, trang_thai, ma_vai_tro, da_xoa)"
                        + " values (?, 'x', ?, 'LOCKED', ?, false) returning ma_tk",
                Long.class, "o1sys" + uniq, "o1" + uniq + "@t.vn", sysAdminRole);
        String digits = String.valueOf(Math.abs(uniq.hashCode())) + "000000000000";
        Long employeeId = jdbc.queryForObject(
                "insert into nhan_vien (ho_nv, ten_nv, sdt, cccd, ma_tk, da_xoa) values ('O1', 'Sys', ?, ?, ?, true) returning ma_nv",
                Long.class, "09" + digits.substring(0, 8), digits.substring(0, 12), accountId);
        setStaffPermissionsViaDefaultRole(EnumSet.allOf(Permission.class));
        assertThat(call(staff, "POST", "/api/v1/admin/trash/employees/" + employeeId + "/restore", null).status())
                .isEqualTo(403);
        assertThat(call(owner, "POST", "/api/v1/admin/trash/employees/" + employeeId + "/restore", null).status())
                .isEqualTo(403);
        assertThat(jdbc.queryForObject("select da_xoa from nhan_vien where ma_nv = ?", Boolean.class, employeeId))
                .isTrue();
    }
}
