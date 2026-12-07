package com.springboot.fasearch.security;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Set;
import java.util.stream.Stream;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;
import org.springframework.context.annotation.ClassPathScanningCandidateComponentProvider;
import org.springframework.core.annotation.AnnotatedElementUtils;
import org.springframework.core.type.filter.AnnotationTypeFilter;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.RestController;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * Kiểm thử bộ lọc {@link DemoReadOnlyFilter} trên toàn bộ endpoint của mọi @RestController:
 * - Chặn mọi thao tác ghi ngoài allowlist và các GET export/audit nhạy cảm cho tài khoản demo.
 * - Cho phép các request đọc, tính toán (AI search, cart quote, shipping fee, payment calculate, POS quote),
 *   và đăng nhập.
 * - Không ảnh hưởng tới ADMIN, STAFF thường và CUSTOMER thường.
 */
class DemoReadOnlyFilterTest {

    private static final Set<String> ALLOWLIST_WRITES = Set.of(
            "POST /api/v1/auth/login",
            "POST /api/v1/search/text",
            "POST /api/v1/search/image",
            "POST /api/v1/search/multimodal",
            "POST /api/v1/cart/quote",
            "POST /api/v1/orders/calculate-shipping-fee",
            "POST /api/v1/payments/calculate",
            "POST /api/v1/orders/pos/{orderId}/quote",
            "POST /api/v1/products/{id}/size-advice"
    );

    private static final Set<String> BLOCKED_GETS = Set.of(
            "/api/v1/admin/csv/products",
            "/api/v1/admin/csv/stock",
            "/api/v1/admin/csv/orders",
            "/api/v1/admin/csv/customers",
            "/api/v1/admin/csv/products/template",
            "/api/v1/admin/audit",
            "/api/v1/admin/audit/{id}",
            "/api/v1/admin/audit/export",
            "/api/v1/admin/returns/{id}/photos/{position}",
            "/api/v1/returns/{id}/photos/{position}",
            "/api/v1/admin/system/backups/{id}",
            "/api/v1/admin/system/backups/restore-status",
            "/api/v1/admin/system/backups/restore-progress",
            "/api/v1/admin/system/backups/{id}/download"
    );

    private final DemoReadOnlyFilter filter = new DemoReadOnlyFilter();
    private final ObjectMapper mapper = new ObjectMapper();

    @AfterEach
    void clearSecurity() {
        SecurityContextHolder.clearContext();
    }

    private static Collection<GrantedAuthority> withDemo(Collection<? extends GrantedAuthority> base) {
        List<GrantedAuthority> list = new ArrayList<>(base);
        list.add(new SimpleGrantedAuthority(SecurityUtils.DEMO_AUTHORITY));
        return list;
    }

    private static void setAuth(String username, Collection<? extends GrantedAuthority> authorities) {
        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated(username, null, authorities));
    }

    private static String concretizePath(String pathTemplate) {
        return pathTemplate.replaceAll("\\{[^}]+}", "1");
    }

    private MockHttpServletResponse run(String method, String path) throws Exception {
        MockHttpServletRequest req = new MockHttpServletRequest(method, concretizePath(path));
        MockHttpServletResponse res = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();
        filter.doFilter(req, res, chain);
        return res;
    }

    private void assertBlockedDemo(MockHttpServletResponse res, String label) throws Exception {
        assertEquals(403, res.getStatus(), label + " must return 403");
        JsonNode json = mapper.readTree(res.getContentAsString());
        assertFalse(json.path("success").asBoolean(), label + " success must be false");
        assertEquals(4601, json.path("code").asInt(), label + " code must be 4601");
        assertEquals("DEMO_READ_ONLY", json.path("errorCode").asText(), label + " errorCode");
        assertEquals("Tài khoản demo chỉ xem.", json.path("message").asText(), label + " message");
    }

    record EndpointVerb(String verb, String path) {
    }

    static List<EndpointVerb> scanAllEndpointVerbs() throws Exception {
        ClassPathScanningCandidateComponentProvider scanner = new ClassPathScanningCandidateComponentProvider(false);
        scanner.addIncludeFilter(new AnnotationTypeFilter(RestController.class));
        List<EndpointVerb> list = new ArrayList<>();
        for (var bd : scanner.findCandidateComponents("com.springboot.fasearch")) {
            Class<?> type = Class.forName(bd.getBeanClassName());
            RequestMapping base = AnnotatedElementUtils.findMergedAnnotation(type, RequestMapping.class);
            String prefix = base == null || base.path().length == 0 ? "" : base.path()[0];
            for (Method m : type.getDeclaredMethods()) {
                RequestMapping rm = AnnotatedElementUtils.findMergedAnnotation(m, RequestMapping.class);
                if (rm == null) {
                    continue;
                }
                String sub = rm.path().length == 0 ? "" : rm.path()[0];
                for (RequestMethod rmVerb : rm.method()) {
                    list.add(new EndpointVerb(rmVerb.name(), prefix + sub));
                }
            }
        }
        return list;
    }

    @TestFactory
    Stream<DynamicTest> allControllerEndpointsRespectDemoGuard() throws Exception {
        return scanAllEndpointVerbs().stream().map(ep -> DynamicTest.dynamicTest(ep.verb() + " " + ep.path(), () -> {
            String key = ep.verb() + " " + ep.path();
            boolean isRead = "GET".equals(ep.verb()) || "HEAD".equals(ep.verb()) || "OPTIONS".equals(ep.verb());
            boolean blockedGet = "GET".equals(ep.verb()) && BLOCKED_GETS.contains(ep.path());
            boolean allowedWrite = ALLOWLIST_WRITES.contains(key);

            // 1. demo_manager (STAFF + DEMO_READONLY)
            setAuth("demo_manager", withDemo(TestAuthorities.staffDefaults()));
            MockHttpServletResponse staffRes = run(ep.verb(), ep.path());
            if ((isRead && !blockedGet) || allowedWrite) {
                assertEquals(200, staffRes.getStatus(), "demo_manager allowed on " + key);
            } else {
                assertBlockedDemo(staffRes, "demo_manager on " + key);
            }

            // 2. demo_customer (CUSTOMER + DEMO_READONLY)
            setAuth("demo_customer", withDemo(TestAuthorities.customer()));
            MockHttpServletResponse custRes = run(ep.verb(), ep.path());
            if ((isRead && !blockedGet) || allowedWrite) {
                assertEquals(200, custRes.getStatus(), "demo_customer allowed on " + key);
            } else {
                assertBlockedDemo(custRes, "demo_customer on " + key);
            }

            // 3. Normal STAFF (no DEMO_READONLY) is never blocked by DemoReadOnlyFilter
            setAuth("real_staff", TestAuthorities.staffDefaults());
            assertEquals(200, run(ep.verb(), ep.path()).getStatus(), "normal STAFF unaffected on " + key);

            // 4. Normal CUSTOMER (no DEMO_READONLY) is never blocked by DemoReadOnlyFilter
            setAuth("real_customer", TestAuthorities.customer());
            assertEquals(200, run(ep.verb(), ep.path()).getStatus(), "normal CUSTOMER unaffected on " + key);
        }));
    }

    @Test
    void blocksAllSensitiveExportAndAuditGetsForDemoEvenWithTrailingSlash() throws Exception {
        setAuth("demo_manager", withDemo(TestAuthorities.staffDefaults()));
        for (String path : List.of(
                "/api/v1/admin/csv/products",
                "/api/v1/admin/csv/stock",
                "/api/v1/admin/csv/orders",
                "/api/v1/admin/csv/customers",
                "/api/v1/admin/csv/customers/",
                "/api/v1/admin/audit",
                "/api/v1/admin/audit/1",
                "/api/v1/admin/audit/export")) {
            assertBlockedDemo(run("GET", path), "GET " + path);
        }
        // No such BE endpoints: never pre-allow a future logout/refresh that could revoke the shared demo session.
        assertFalse(DemoReadOnlyFilter.isAllowed("POST", "/api/v1/auth/logout"));
        assertFalse(DemoReadOnlyFilter.isAllowed("POST", "/api/v1/auth/refresh"));
        assertFalse(DemoReadOnlyFilter.isAllowed("POST", "/api/v1/orders/checkout"));
        assertFalse(DemoReadOnlyFilter.isAllowed("PATCH", "/api/v1/users/customers/1"));
        assertFalse(DemoReadOnlyFilter.isAllowed("POST", "/api/v1/auth/change-password"));
        assertFalse(DemoReadOnlyFilter.isAllowed("POST", "/api/v1/auth/password/otp/verify"));
        assertFalse(DemoReadOnlyFilter.isAllowed("POST", "/api/v1/returns"));
        assertFalse(DemoReadOnlyFilter.isAllowed("POST", "/api/v1/reviews/products/1"));
        assertFalse(DemoReadOnlyFilter.isAllowed("PUT", "/api/v1/admin/reviews/1/reply"));
        assertFalse(DemoReadOnlyFilter.isAllowed("DELETE", "/api/v1/admin/reviews/1/reply"));
        assertFalse(DemoReadOnlyFilter.isAllowed("POST", "/api/v1/payments/process"));
    }

    @Test
    void encodedCaseAndSlashVariantsOfBlockedGetsStayBlocked() throws Exception {
        setAuth("demo_manager", withDemo(TestAuthorities.staffDefaults()));
        for (String path : List.of(
                "/api/v1/admin/%63sv/customers",
                "/api/v1/admin/%2563sv/customers",
                "/api/v1/ADMIN/CSV/customers",
                "/api/v1/admin//csv/customers",
                "/api/v1/admin/csv%2Fcustomers",
                "/api/v1/admin/audi%74",
                "/api/v1/admin/returns/1/photos/0",
                "/api/v1/admin/returns/%31/photos/0",
                "/api/v1/returns/1/photos/0",
                "/api/v1/admin/system/backups/1/download",
                "/api/v1/ADMIN/SYSTEM/BACKUPS/1/DOWNLOAD",
                "/api/v1/admin/system/backups/%31/download")) {
            assertFalse(DemoReadOnlyFilter.isAllowed("GET", path), "GET " + path);
            assertFalse(DemoReadOnlyFilter.isAllowed("HEAD", path), "HEAD " + path);
            assertFalse(DemoReadOnlyFilter.isAllowed("OPTIONS", path), "OPTIONS " + path);
        }
        assertFalse(DemoReadOnlyFilter.isAllowed("GET", "/api/v1/returns/1/photos/0"));
        assertTrue(DemoReadOnlyFilter.isAllowed("GET", "/api/v1/returns/1"));
        assertTrue(DemoReadOnlyFilter.isAllowed("GET", "/api/v1/admin/returns/1"));
        assertTrue(DemoReadOnlyFilter.isAllowed("GET", "/api/v1/users/customers"));
    }

    @Test
    void writeAllowlistIsExactAndRejectsEncodedOrOddMethods() {
        for (String path : List.of(
                "/api/v1/search/%74ext",
                "/api/v1/cart/%71uote",
                "/api/v1/search//text",
                "/api/v1/search/./text",
                "/api/v1/search\\text",
                "/api/v1/Search/text")) {
            assertFalse(DemoReadOnlyFilter.isAllowed("POST", path), "POST " + path);
        }
        assertFalse(DemoReadOnlyFilter.isAllowed("PUT", "/api/v1/cart/items/%31"));
        assertFalse(DemoReadOnlyFilter.isAllowed("DELETE", "/api/v1/cart/items/1/x"));
        assertFalse(DemoReadOnlyFilter.isAllowed("PATCH", "/api/v1/cart/items/1"));
        assertFalse(DemoReadOnlyFilter.isAllowed("TRACE", "/api/v1/search/text"));
        assertFalse(DemoReadOnlyFilter.isAllowed("PROPFIND", "/api/v1/search/text"));
        assertFalse(DemoReadOnlyFilter.isAllowed("post ", "/api/v1/search/text"));
        assertTrue(DemoReadOnlyFilter.isAllowed("post", "/api/v1/search/text"));
    }
}
