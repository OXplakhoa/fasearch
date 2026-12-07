package com.springboot.fasearch.security;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

import java.util.Collection;
import java.util.EnumSet;
import java.util.Set;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import com.springboot.fasearch.config.SecurityConfig;
import com.springboot.fasearch.exception.GlobalExceptionHandler;
import com.springboot.fasearch.modules.analytics.controller.AdminAnalyticsController;
import com.springboot.fasearch.modules.analytics.service.interfaces.AnalyticsService;
import com.springboot.fasearch.modules.audit.AuditController;
import com.springboot.fasearch.modules.audit.AuditService;
import com.springboot.fasearch.modules.auth.controller.AccountController;
import com.springboot.fasearch.modules.auth.controller.RolePermissionController;
import com.springboot.fasearch.modules.auth.repository.AccountRepository;
import com.springboot.fasearch.modules.auth.service.interfaces.AuthService;
import com.springboot.fasearch.modules.auth.service.interfaces.StaffRoleService;
import com.springboot.fasearch.modules.csv.controller.CsvExportController;
import com.springboot.fasearch.modules.csv.service.interfaces.CsvExportService;
import com.springboot.fasearch.modules.inventory.controller.InventoryController;
import com.springboot.fasearch.modules.inventory.service.interfaces.InventoryService;
import com.springboot.fasearch.modules.order.controller.OrderController;
import com.springboot.fasearch.modules.order.service.interfaces.CartService;
import com.springboot.fasearch.modules.order.service.interfaces.OrderService;
import com.springboot.fasearch.modules.payment.controller.PaymentController;
import com.springboot.fasearch.modules.payment.service.interfaces.PaymentService;
import com.springboot.fasearch.modules.product.controller.ProductController;
import com.springboot.fasearch.modules.product.service.interfaces.ProductService;
import com.springboot.fasearch.modules.returns.ReturnController;
import com.springboot.fasearch.modules.returns.ReturnService;
import com.springboot.fasearch.modules.system.controller.AdminSystemController;
import com.springboot.fasearch.modules.system.service.SystemBackupService;
import com.springboot.fasearch.modules.system.service.SystemHealthService;
import com.springboot.fasearch.modules.trash.controller.TrashController;
import com.springboot.fasearch.modules.trash.service.interfaces.TrashService;

/**
 * Web-layer verification of ADR 0003 two-tier access:
 * OWNER vs SYSTEM_ADMIN separation, Accounting ("Kế toán") role isolation,
 * union of two roles ("Kế toán" + "Nội dung"), and SYSTEM_ADMIN self-grant prevention.
 */
@WebMvcTest(controllers = {
        OrderController.class, PaymentController.class, ProductController.class,
        AdminAnalyticsController.class, CsvExportController.class, ReturnController.class,
        InventoryController.class, AdminSystemController.class, AccountController.class,
        RolePermissionController.class, TrashController.class, AuditController.class })
@Import({ SecurityConfig.class, JwtAuthenticationFilter.class, DemoReadOnlyFilter.class,
        JwtAuthenticationEntryPoint.class, CustomAccessDeniedHandler.class, GlobalExceptionHandler.class })
class TwoTierAccessWebTest {

    @Autowired private MockMvc mockMvc;

    @MockitoBean private JwtProvider jwtProvider;
    @MockitoBean private AccountRepository accountRepository;
    @MockitoBean private RolePermissionResolver rolePermissionResolver;
    @MockitoBean private OrderService orderService;
    @MockitoBean private CartService cartService;
    @MockitoBean private PaymentService paymentService;
    @MockitoBean private ProductService productService;
    @MockitoBean private com.springboot.fasearch.modules.product.service.interfaces.ProductVariantService productVariantService;
    @MockitoBean private AnalyticsService analyticsService;
    @MockitoBean private CsvExportService csvExportService;
    @MockitoBean private ReturnService returnService;
    @MockitoBean private InventoryService inventoryService;
    @MockitoBean private SystemHealthService systemHealthService;
    @MockitoBean private SystemBackupService systemBackupService;
    @MockitoBean private AuthService authService;
    @MockitoBean private StaffRoleService staffRoleService;
    @MockitoBean private TrashService trashService;
    @MockitoBean private AuditService auditService;

    private int perform(HttpMethod method, String url, Collection<? extends GrantedAuthority> authorities, String body) throws Exception {
        var req = request(method, url).with(user("actor").authorities(authorities));
        if (body != null) {
            req.contentType(MediaType.APPLICATION_JSON).content(body);
        }
        return mockMvc.perform(req).andReturn().getResponse().getStatus();
    }

    @Test
    void systemAdminIsBlockedOnAllBusinessAndRoleEndpointsButPassesSystemEndpoints() throws Exception {
        var sys = TestAuthorities.systemAdmin();
        assertEquals(403, perform(HttpMethod.GET, "/api/v1/orders", sys, null));
        assertEquals(403, perform(HttpMethod.POST, "/api/v1/products", sys, "{}"));
        assertEquals(403, perform(HttpMethod.GET, "/api/v1/analytics/revenue?startDate=2026-01-01&endDate=2026-01-02", sys, null));
        assertEquals(403, perform(HttpMethod.POST, "/api/v1/payments/process", sys, "{}"));
        assertEquals(403, perform(HttpMethod.GET, "/api/v1/inventory/stock", sys, null));
        assertEquals(403, perform(HttpMethod.GET, "/api/v1/admin/returns", sys, null));
        assertEquals(403, perform(HttpMethod.GET, "/api/v1/admin/trash/orders", sys, null));
        assertEquals(403, perform(HttpMethod.GET, "/api/v1/admin/trash/products", sys, null));
        assertEquals(403, perform(HttpMethod.GET, "/api/v1/auth/roles", sys, null));
        // SYSTEM_ADMIN cannot assign roles to itself
        assertEquals(403, perform(HttpMethod.PUT, "/api/v1/auth/roles/accounts/1", sys, "{\"roleIds\":[1]}"));

        // System-only endpoints pass
        assertNotEquals(403, perform(HttpMethod.GET, "/api/v1/admin/system/health", sys, null));
        assertNotEquals(403, perform(HttpMethod.GET, "/api/v1/admin/system/backups", sys, null));
        assertNotEquals(403, perform(HttpMethod.GET, "/api/v1/auth/accounts", sys, null));
        assertNotEquals(403, perform(HttpMethod.GET, "/api/v1/admin/trash/accounts", sys, null));
        assertNotEquals(403, perform(HttpMethod.GET, "/api/v1/admin/audit", sys, null));
    }

    @Test
    void ownerPassesBusinessAndRoleEndpointsButBlockedOnSystemEndpoints() throws Exception {
        var owner = TestAuthorities.owner();
        assertNotEquals(403, perform(HttpMethod.GET, "/api/v1/orders", owner, null));
        assertNotEquals(403, perform(HttpMethod.POST, "/api/v1/products", owner, "{}"));
        assertNotEquals(403, perform(HttpMethod.GET, "/api/v1/analytics/revenue?startDate=2026-01-01&endDate=2026-01-02", owner, null));
        assertNotEquals(403, perform(HttpMethod.GET, "/api/v1/auth/roles", owner, null));
        assertNotEquals(403, perform(HttpMethod.POST, "/api/v1/auth/roles", owner, "{\"name\":\"R1\",\"permissions\":[]}"));
        assertNotEquals(403, perform(HttpMethod.GET, "/api/v1/admin/trash/products", owner, null));

        assertEquals(403, perform(HttpMethod.GET, "/api/v1/admin/system/health", owner, null));
        assertEquals(403, perform(HttpMethod.GET, "/api/v1/admin/system/backups", owner, null));
        assertEquals(403, perform(HttpMethod.GET, "/api/v1/auth/accounts", owner, null));
        assertEquals(403, perform(HttpMethod.GET, "/api/v1/admin/trash/accounts", owner, null));
    }

    @Test
    void staffWithAccountingRoleCanViewReportsAndExportButCannotEditProducts() throws Exception {
        Set<Permission> accounting = EnumSet.of(
                Permission.REPORT_VIEW, Permission.DATA_EXPORT,
                Permission.ORDER_VIEW, Permission.RETURN_VIEW, Permission.RETURN_REFUND);
        var auth = TestAuthorities.staff(accounting);

        assertNotEquals(403, perform(HttpMethod.GET, "/api/v1/analytics/revenue?startDate=2026-01-01&endDate=2026-01-02", auth, null));
        assertNotEquals(403, perform(HttpMethod.GET, "/api/v1/admin/csv/orders", auth, null));
        assertNotEquals(403, perform(HttpMethod.GET, "/api/v1/orders", auth, null));
        assertNotEquals(403, perform(HttpMethod.POST, "/api/v1/admin/returns/1/refund", auth, "{}"));

        assertEquals(403, perform(HttpMethod.POST, "/api/v1/products", auth, "{}"));
        assertEquals(403, perform(HttpMethod.PATCH, "/api/v1/orders/1/status", auth, "{}"));
        assertEquals(403, perform(HttpMethod.GET, "/api/v1/inventory/stock", auth, null));
        assertEquals(403, perform(HttpMethod.GET, "/api/v1/auth/roles", auth, null));
    }

    @Test
    void staffWithUnionOfAccountingAndContentRolesGetsBothWithoutExtraPermissions() throws Exception {
        Set<Permission> union = EnumSet.of(
                // Kế toán
                Permission.REPORT_VIEW, Permission.DATA_EXPORT, Permission.ORDER_VIEW, Permission.RETURN_VIEW, Permission.RETURN_REFUND,
                // Nội dung
                Permission.PRODUCT_VIEW, Permission.PRODUCT_EDIT, Permission.CATEGORY_MANAGE, Permission.REVIEW_MODERATE,
                Permission.TRANSLATION_EDIT, Permission.CATALOG_ENRICH_REVIEW);
        var auth = TestAuthorities.staff(union);

        assertNotEquals(403, perform(HttpMethod.GET, "/api/v1/analytics/revenue?startDate=2026-01-01&endDate=2026-01-02", auth, null));
        assertNotEquals(403, perform(HttpMethod.POST, "/api/v1/products", auth, "{}"));
        assertNotEquals(403, perform(HttpMethod.GET, "/api/v1/admin/csv/products", auth, null));

        // Still denied permissions outside the union
        assertEquals(403, perform(HttpMethod.DELETE, "/api/v1/products/1", auth, null));
        assertEquals(403, perform(HttpMethod.GET, "/api/v1/inventory/stock", auth, null));
        assertEquals(403, perform(HttpMethod.GET, "/api/v1/auth/roles", auth, null));
        assertEquals(403, perform(HttpMethod.GET, "/api/v1/auth/accounts", auth, null));
    }
}
