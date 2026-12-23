package com.springboot.fasearch.modules.sourcing;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

import java.util.Set;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import com.springboot.fasearch.config.SecurityConfig;
import com.springboot.fasearch.exception.GlobalExceptionHandler;
import com.springboot.fasearch.modules.auth.repository.AccountRepository;
import com.springboot.fasearch.modules.sourcing.controller.AdminSourcingController;
import com.springboot.fasearch.modules.sourcing.controller.SourcingController;
import com.springboot.fasearch.modules.sourcing.service.SourcingImageService;
import com.springboot.fasearch.modules.sourcing.service.SourcingService;
import com.springboot.fasearch.security.CustomAccessDeniedHandler;
import com.springboot.fasearch.security.DemoReadOnlyFilter;
import com.springboot.fasearch.security.JwtAuthenticationEntryPoint;
import com.springboot.fasearch.security.JwtAuthenticationFilter;
import com.springboot.fasearch.security.JwtProvider;
import com.springboot.fasearch.security.Permission;
import com.springboot.fasearch.security.RolePermissionResolver;
import com.springboot.fasearch.security.TestAuthorities;

@WebMvcTest(controllers = { SourcingController.class, AdminSourcingController.class })
@Import({ SecurityConfig.class, JwtAuthenticationFilter.class, DemoReadOnlyFilter.class,
        JwtAuthenticationEntryPoint.class, CustomAccessDeniedHandler.class, GlobalExceptionHandler.class })
class SourcingAuthorizationWebTest {

    @Autowired private MockMvc mockMvc;

    @MockitoBean private JwtProvider jwtProvider;
    @MockitoBean private AccountRepository accountRepository;
    @MockitoBean private RolePermissionResolver rolePermissionResolver;
    @MockitoBean private SourcingService sourcingService;
    @MockitoBean private SourcingImageService sourcingImageService;
    @MockitoBean private com.springboot.fasearch.modules.sourcing.service.SourcingDepositRefundService sourcingDepositRefundService;
    @MockitoBean private com.springboot.fasearch.modules.auth.service.impl.InMemoryRateLimiter inMemoryRateLimiter;

    private int perform(String method, String url, String body, org.springframework.security.core.GrantedAuthority... auths) throws Exception {
        var req = request(HttpMethod.valueOf(method), url)
                .contentType(MediaType.APPLICATION_JSON)
                .content(body);
        if (auths.length > 0) {
            req.with(user("tester").authorities(auths));
        }
        return mockMvc.perform(req).andReturn().getResponse().getStatus();
    }

    @Test
    void guestCannotCreateOrListSourcingRequests() throws Exception {
        assertEquals(401, perform("POST", "/api/v1/sourcing/requests", "{\"description\":\"Áo khoác\"}"));
        assertEquals(401, perform("GET", "/api/v1/sourcing/requests", ""));
    }

    @Test
    void customerAllowedOnCustomerEndpointsAndDeniedOnStaffEndpoints() throws Exception {
        var cust = TestAuthorities.customer().toArray(new org.springframework.security.core.GrantedAuthority[0]);
        assertNotEquals(401, perform("GET", "/api/v1/sourcing/requests", "", cust));
        assertNotEquals(403, perform("GET", "/api/v1/sourcing/requests", "", cust));
        assertEquals(403, perform("GET", "/api/v1/admin/sourcing/requests", "", cust));
        assertEquals(403, perform("POST", "/api/v1/admin/sourcing/requests/1/quotes", "{}", cust));
        assertEquals(403, perform("POST", "/api/v1/admin/sourcing/quotes/1/approve", "{\"draftRevision\":1}", cust));
        assertEquals(403, perform("PUT", "/api/v1/admin/sourcing/settings", "{\"depositPercent\":40}", cust));
    }

    @Test
    void systemAdminIsDeniedOnAllSourcingEndpoints() throws Exception {
        var sys = TestAuthorities.systemAdmin().toArray(new org.springframework.security.core.GrantedAuthority[0]);
        assertEquals(403, perform("GET", "/api/v1/sourcing/requests", "", sys));
        assertEquals(403, perform("GET", "/api/v1/admin/sourcing/requests", "", sys));
        assertEquals(403, perform("POST", "/api/v1/admin/sourcing/requests/1/quotes", "{}", sys));
        assertEquals(403, perform("POST", "/api/v1/admin/sourcing/quotes/1/approve", "{\"draftRevision\":1}", sys));
        assertEquals(403, perform("PUT", "/api/v1/admin/sourcing/settings", "{\"depositPercent\":40}", sys));
    }

    @Test
    void draftVsApproveAndOwnerSettingsAreEnforcedSeparately() throws Exception {
        var handleOnly = TestAuthorities.staff(Set.of(Permission.SOURCING_HANDLE))
                .toArray(new org.springframework.security.core.GrantedAuthority[0]);
        var approveOnly = TestAuthorities.staff(Set.of(Permission.QUOTE_APPROVE))
                .toArray(new org.springframework.security.core.GrantedAuthority[0]);
        var owner = TestAuthorities.owner()
                .toArray(new org.springframework.security.core.GrantedAuthority[0]);

        String validQuote = "{\"supplierPhotos\":[\"/api/v1/sourcing/images/a.jpg\"],\"priceVnd\":500000,\"leadTimeDays\":5}";

        // SOURCING_HANDLE can draft, message, close, mark-ordered; cannot approve or change deposit setting
        assertNotEquals(403, perform("POST", "/api/v1/admin/sourcing/requests/1/quotes", validQuote, handleOnly));
        assertNotEquals(403, perform("POST", "/api/v1/admin/sourcing/requests/1/messages", "{\"body\":\"Hi\"}", handleOnly));
        assertEquals(403, perform("POST", "/api/v1/admin/sourcing/quotes/1/approve", "{\"draftRevision\":1}", handleOnly));
        assertEquals(403, perform("PUT", "/api/v1/admin/sourcing/settings", "{\"depositPercent\":40}", handleOnly));

        assertEquals(403, perform("POST", "/api/v1/admin/sourcing/deposit-attempts/1/refund", "{}", handleOnly));
        assertEquals(403, perform("GET", "/api/v1/admin/sourcing/requests/1/deposit-attempts", "", handleOnly));

        // QUOTE_APPROVE can view inbox and approve; cannot draft, message, or change deposit setting
        assertNotEquals(403, perform("GET", "/api/v1/admin/sourcing/requests", "", approveOnly));
        assertNotEquals(403, perform("POST", "/api/v1/admin/sourcing/quotes/1/approve", "{\"draftRevision\":1}", approveOnly));
        assertNotEquals(403, perform("POST", "/api/v1/admin/sourcing/deposit-attempts/1/refund", "{}", approveOnly));
        assertEquals(403, perform("POST", "/api/v1/admin/sourcing/requests/1/quotes", validQuote, approveOnly));
        assertEquals(403, perform("POST", "/api/v1/admin/sourcing/requests/1/messages", "{\"body\":\"Hi\"}", approveOnly));
        assertEquals(403, perform("PUT", "/api/v1/admin/sourcing/settings", "{\"depositPercent\":40}", approveOnly));

        // OWNER can do everything including changing deposit setting
        assertNotEquals(403, perform("POST", "/api/v1/admin/sourcing/requests/1/quotes", validQuote, owner));
        assertNotEquals(403, perform("POST", "/api/v1/admin/sourcing/quotes/1/approve", "{\"draftRevision\":1}", owner));
        assertNotEquals(403, perform("PUT", "/api/v1/admin/sourcing/settings", "{\"depositPercent\":40}", owner));
        assertNotEquals(403, perform("POST", "/api/v1/admin/sourcing/deposit-attempts/1/refund", "{}", owner));
    }
}
