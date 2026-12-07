package com.springboot.fasearch.security;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

import java.util.Set;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import com.springboot.fasearch.config.SecurityConfig;
import com.springboot.fasearch.exception.GlobalExceptionHandler;
import com.springboot.fasearch.modules.analytics.controller.AdminAnalyticsController;
import com.springboot.fasearch.modules.analytics.service.interfaces.AnalyticsService;
import com.springboot.fasearch.modules.auth.controller.AccountController;
import com.springboot.fasearch.modules.auth.controller.RolePermissionController;
import com.springboot.fasearch.modules.auth.repository.AccountRepository;
import com.springboot.fasearch.modules.auth.service.interfaces.AuthService;
import com.springboot.fasearch.modules.auth.service.interfaces.StaffRoleService;
import com.springboot.fasearch.modules.inventory.controller.InventoryController;
import com.springboot.fasearch.modules.inventory.service.interfaces.InventoryService;
import com.springboot.fasearch.modules.khuyenmai.controller.AdminCampaignController;
import com.springboot.fasearch.modules.khuyenmai.service.interfaces.KhuyenMaiService;
import com.springboot.fasearch.modules.loyalty.controller.AdminLoyaltyController;
import com.springboot.fasearch.modules.loyalty.controller.LoyaltyController;
import com.springboot.fasearch.modules.loyalty.service.interfaces.LoyaltyService;
import com.springboot.fasearch.modules.product.controller.CategoryController;
import com.springboot.fasearch.modules.product.controller.ProductController;
import com.springboot.fasearch.modules.product.controller.ProductImageController;
import com.springboot.fasearch.modules.product.controller.ProductVariantController;
import com.springboot.fasearch.modules.product.service.interfaces.CategoryService;
import com.springboot.fasearch.modules.product.service.interfaces.ProductImageService;
import com.springboot.fasearch.modules.product.service.interfaces.ProductService;
import com.springboot.fasearch.modules.product.service.interfaces.ProductVariantService;
import com.springboot.fasearch.modules.publish.controller.AdminProductPublishController;
import com.springboot.fasearch.modules.publish.service.interfaces.PublishService;
import com.springboot.fasearch.modules.user.controller.EmployeeController;
import com.springboot.fasearch.modules.user.controller.UserController;
import com.springboot.fasearch.modules.user.service.interfaces.EmployeeService;
import com.springboot.fasearch.modules.user.service.interfaces.UserService;

/**
 * Role matrix (URL gates + method security wiring) for the two-tier model:
 * OWNER (all business + role management), SYSTEM_ADMIN (accounts/system only, 403 on business),
 * STAFF (union of Role permissions), CUSTOMER (storefront only).
 */
@WebMvcTest(controllers = {
        AccountController.class, CategoryController.class, ProductController.class, ProductVariantController.class,
        ProductImageController.class, InventoryController.class, AdminCampaignController.class,
        LoyaltyController.class, AdminLoyaltyController.class, AdminAnalyticsController.class,
        AdminProductPublishController.class, EmployeeController.class, UserController.class,
        RolePermissionController.class })
@Import({ SecurityConfig.class, JwtAuthenticationFilter.class, DemoReadOnlyFilter.class,
        JwtAuthenticationEntryPoint.class, CustomAccessDeniedHandler.class, GlobalExceptionHandler.class })
class RoleAuthorizationWebTest {

    @Autowired private MockMvc mockMvc;

    @MockitoBean private JwtProvider jwtProvider;
    @MockitoBean private AccountRepository accountRepository;
    @MockitoBean private RolePermissionResolver rolePermissionResolver;
    @MockitoBean private AuthService authService;
    @MockitoBean private CategoryService categoryService;
    @MockitoBean private ProductService productService;
    @MockitoBean private ProductVariantService productVariantService;
    @MockitoBean private ProductImageService productImageService;
    @MockitoBean private InventoryService inventoryService;
    @MockitoBean private KhuyenMaiService khuyenMaiService;
    @MockitoBean private LoyaltyService loyaltyService;
    @MockitoBean private AnalyticsService analyticsService;
    @MockitoBean private PublishService publishService;
    @MockitoBean private EmployeeService employeeService;
    @MockitoBean private UserService userService;
    @MockitoBean private StaffRoleService staffRoleService;

    private int status(String method, String url, String role) throws Exception {
        return mockMvc.perform(request(HttpMethod.valueOf(method), url)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"customerId\":1}")
                        .with(user("tester").authorities(TestAuthorities.forRole(role))))
                .andReturn().getResponse().getStatus();
    }

    private void assertAllowed(String method, String url, String role) throws Exception {
        assertNotEquals(403, status(method, url, role), role + " must be allowed on " + method + " " + url);
        assertNotEquals(401, status(method, url, role), role + " must be authenticated on " + method + " " + url);
    }

    private void assertDenied(String method, String url, String role) throws Exception {
        assertEquals(403, status(method, url, role), role + " must be denied on " + method + " " + url);
    }

    /** Business endpoints: OWNER and permitted STAFF allowed; SYSTEM_ADMIN and CUSTOMER denied (403). */
    @ParameterizedTest(name = "{0} {1}")
    @CsvSource(delimiter = '|', value = {
            "POST|/api/v1/categories",
            "PUT|/api/v1/categories/1",
            "DELETE|/api/v1/categories/1",
            "POST|/api/v1/products",
            "PATCH|/api/v1/products/1",
            "DELETE|/api/v1/products/1",
            "POST|/api/v1/products/1/variants",
            "PUT|/api/v1/products/variants/1",
            "POST|/api/v1/products/1/image",
            "POST|/api/v1/admin/products/drafts",
            "GET|/api/v1/admin/products/drafts",
            "POST|/api/v1/inventory/import-receipts",
            "POST|/api/v1/inventory/export-receipts",
            "POST|/api/v1/inventory/stocktakes",
            "GET|/api/v1/inventory/stock-summary",
            "POST|/api/v1/khuyen-mai",
            "PUT|/api/v1/khuyen-mai/1",
            "POST|/api/v1/khuyen-mai/1/codes",
            "GET|/api/v1/khuyen-mai",
            "GET|/api/v1/analytics/revenue?startDate=2026-01-01&endDate=2026-01-02",
            "GET|/api/v1/analytics/top-products?startDate=2026-01-01&endDate=2026-01-02",
            "GET|/api/v1/analytics/inventory-movement?year=2026&month=1",
            "GET|/api/v1/thanh-vien/chinh-sach",
            "GET|/api/v1/thanh-vien/chinh-sach/hang",
            "GET|/api/v1/users/customers",
            "DELETE|/api/v1/users/customers/1",
            "GET|/api/v1/users/employees",
            "GET|/api/v1/users/employees/1"
    })
    void ownerAndStaffAllowedSystemAdminAndCustomerDenied(String method, String url) throws Exception {
        assertAllowed(method, url, "OWNER");
        assertAllowed(method, url, "STAFF");
        assertDenied(method, url, "SYSTEM_ADMIN");
        if (!url.startsWith("/api/v1/users/")) {
            assertDenied(method, url, "CUSTOMER");
        }
    }

    /** Account listing and deletion stay SYSTEM_ADMIN-only: OWNER, STAFF and CUSTOMER get 403. */
    @ParameterizedTest(name = "{0} {1}")
    @CsvSource(delimiter = '|', value = {
            "GET|/api/v1/auth/accounts",
            "DELETE|/api/v1/auth/accounts/1"
    })
    void accountAdministrationStaysSystemAdminOnly(String method, String url) throws Exception {
        assertDenied(method, url, "OWNER");
        assertDenied(method, url, "STAFF");
        assertDenied(method, url, "CUSTOMER");
        assertNotEquals(403, status(method, url, "SYSTEM_ADMIN"));
    }

    /** Creating and editing internal accounts is open to OWNER too (the service limits what it may touch). */
    @ParameterizedTest(name = "{0} {1}")
    @CsvSource(delimiter = '|', value = {
            "POST|/api/v1/auth/accounts",
            "PATCH|/api/v1/auth/accounts/1",
            "PUT|/api/v1/auth/accounts/1"
    })
    void accountCreateAndEditAreSystemAdminOrOwner(String method, String url) throws Exception {
        assertAllowed(method, url, "OWNER");
        assertAllowed(method, url, "SYSTEM_ADMIN");
        assertDenied(method, url, "STAFF");
        assertDenied(method, url, "CUSTOMER");
    }

    /** Custom staff Role management stays PERM_ROLE_MANAGE (OWNER by default; SYSTEM_ADMIN, STAFF, CUSTOMER get 403). */
    @ParameterizedTest(name = "{0} {1}")
    @CsvSource(delimiter = '|', value = {
            "GET|/api/v1/auth/roles/permissions-catalog",
            "GET|/api/v1/auth/roles",
            "GET|/api/v1/auth/roles/1",
            "POST|/api/v1/auth/roles",
            "PUT|/api/v1/auth/roles/1",
            "DELETE|/api/v1/auth/roles/1",
            "GET|/api/v1/auth/roles/staff-accounts",
            "GET|/api/v1/auth/roles/accounts/1",
            "PUT|/api/v1/auth/roles/accounts/1"
    })
    void roleManagementIsOwnerByDefaultAndDeniedToSystemAdmin(String method, String url) throws Exception {
        assertAllowed(method, url, "OWNER");
        assertDenied(method, url, "SYSTEM_ADMIN");
        assertDenied(method, url, "STAFF");
        assertDenied(method, url, "CUSTOMER");
    }

    /** AI sync health/retry is accessible to both SYSTEM_ADMIN and permitted business users. */
    @Test
    void aiSyncAllowsSystemAdminAndPermittedBusinessUsers() throws Exception {
        assertAllowed("GET", "/api/v1/admin/products/1/ai-sync", "SYSTEM_ADMIN");
        assertAllowed("POST", "/api/v1/admin/products/1/ai-sync/retry", "SYSTEM_ADMIN");
        assertAllowed("GET", "/api/v1/admin/products/1/ai-sync", "OWNER");
        assertAllowed("POST", "/api/v1/admin/products/1/ai-sync/retry", "OWNER");
        assertAllowed("POST", "/api/v1/admin/products/ai-sync/reindex", "SYSTEM_ADMIN");
        assertAllowed("POST", "/api/v1/admin/products/ai-sync/reindex", "OWNER");
        assertDenied("POST", "/api/v1/admin/products/ai-sync/reindex", "CUSTOMER");
        assertDenied("POST", "/api/v1/admin/products/ai-sync/reindex", "STAFF");
        assertDenied("GET", "/api/v1/admin/products/1/ai-sync", "CUSTOMER");
    }

    /** Employee/manager profile records are open to STAFF; the account-link/lock guard is in the service. */
    @Test
    void staffCanReachEmployeeProfileEndpoints() throws Exception {
        assertAllowed("POST", "/api/v1/users/employees", "STAFF");
        assertAllowed("PATCH", "/api/v1/users/employees/1", "STAFF");
        assertAllowed("DELETE", "/api/v1/users/employees/1", "STAFF");
        assertDenied("GET", "/api/v1/users/employees", "CUSTOMER");
        assertDenied("DELETE", "/api/v1/users/employees/1", "CUSTOMER");
        assertDenied("GET", "/api/v1/users/employees", "SYSTEM_ADMIN");
    }

    /** URL gates: customers and system admin never reach staff/business prefixes. */
    @ParameterizedTest(name = "{0} {1}")
    @CsvSource(delimiter = '|', value = {
            "POST|/api/v1/users/employees",
            "PATCH|/api/v1/users/employees/1",
            "GET|/api/v1/analytics/revenue?startDate=2026-01-01&endDate=2026-01-02",
            "GET|/api/v1/quan-tri/thanh-vien/anything",
            "GET|/api/v1/auth/roles"
    })
    void customerAndSystemAdminStoppedAtUrlLevel(String method, String url) throws Exception {
        assertDenied(method, url, "CUSTOMER");
        assertDenied(method, url, "SYSTEM_ADMIN");
    }

    /** A STAFF token with the permission switched off is refused (403), with it switched on allowed. */
    @Test
    void staffPermissionToggleIsEnforcedOverHttp() throws Exception {
        int off = mockMvc.perform(request(HttpMethod.GET, "/api/v1/inventory/stock-summary")
                        .with(user("tester").authorities(TestAuthorities.staffAllExcept(Permission.INVENTORY_VIEW))))
                .andReturn().getResponse().getStatus();
        int on = mockMvc.perform(request(HttpMethod.GET, "/api/v1/inventory/stock-summary")
                        .with(user("tester").authorities(TestAuthorities.staff(Set.of(Permission.INVENTORY_VIEW)))))
                .andReturn().getResponse().getStatus();
        assertEquals(403, off);
        assertEquals(200, on);
    }

    /** DemoReadOnlyFilter is wired into the real chain after authentication: demo STAFF writes stop at 403 DEMO_READ_ONLY. */
    @Test
    void demoStaffWritesStopInTheRealFilterChain() throws Exception {
        java.util.List<org.springframework.security.core.GrantedAuthority> demo = new java.util.ArrayList<>(TestAuthorities.staffDefaults());
        demo.add(new org.springframework.security.core.authority.SimpleGrantedAuthority(SecurityUtils.DEMO_AUTHORITY));
        for (String[] call : new String[][] {
                { "POST", "/api/v1/categories" }, { "PATCH", "/api/v1/users/customers/1" },
                { "DELETE", "/api/v1/users/employees/1" }, { "POST", "/api/v1/inventory/export-receipts" },
                { "PUT", "/api/v1/thanh-vien/chinh-sach/1" }, { "POST", "/api/v1/khuyen-mai" } }) {
            var res = mockMvc.perform(request(HttpMethod.valueOf(call[0]), call[1])
                            .contentType(MediaType.APPLICATION_JSON).content("{}")
                            .with(user("demo_manager").authorities(demo)))
                    .andReturn().getResponse();
            assertEquals(403, res.getStatus(), call[0] + " " + call[1]);
            org.junit.jupiter.api.Assertions.assertTrue(res.getContentAsString().contains("DEMO_READ_ONLY"), call[0] + " " + call[1]);
        }
        int read = mockMvc.perform(request(HttpMethod.GET, "/api/v1/users/customers")
                        .with(user("demo_manager").authorities(demo)))
                .andReturn().getResponse().getStatus();
        assertEquals(200, read);
        assertNotEquals(403, status("POST", "/api/v1/categories", "STAFF"));
    }
}
