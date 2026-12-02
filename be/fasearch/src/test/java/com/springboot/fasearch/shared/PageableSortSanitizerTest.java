package com.springboot.fasearch.shared;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

import java.util.List;
import java.util.Set;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

import com.springboot.fasearch.security.SecurityUtils;

class PageableSortSanitizerTest {

    private static final Set<String> ALLOWED = Set.of("id", "firstName", "lastName", "accumulatePoint");
    private static final Set<String> DEMO_ALLOWED = Set.of("id");
    private static final Sort DEFAULT_SORT = Sort.by(Sort.Direction.DESC, "id");

    @AfterEach
    void clear() {
        SecurityContextHolder.clearContext();
    }

    private static void loginDemo() {
        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated(
                        "demo_manager",
                        null,
                        List.of(new SimpleGrantedAuthority("ROLE_STAFF"),
                                new SimpleGrantedAuthority(SecurityUtils.DEMO_AUTHORITY))));
    }

    @Test
    void nonDemoCallerKeepsAllowedPropertiesDropsDisallowedNestedAndDeduplicates() {
        Pageable input = PageRequest.of(
                2,
                25,
                Sort.by(
                        Sort.Order.asc("heldPoints"),
                        Sort.Order.asc("firstName").ignoreCase(),
                        Sort.Order.desc("firstName"),
                        Sort.Order.asc("phoneNumber"),
                        Sort.Order.asc("dob"),
                        Sort.Order.desc("customer.accumulatePoint"),
                        Sort.Order.desc("account.password"),
                        Sort.Order.desc("accumulatePoint")));

        Pageable sanitized = PageableSortSanitizer.sanitize(input, ALLOWED, DEMO_ALLOWED, DEFAULT_SORT);

        assertEquals(2, sanitized.getPageNumber());
        assertEquals(25, sanitized.getPageSize());
        List<Sort.Order> orders = sanitized.getSort().toList();
        assertEquals(2, orders.size());
        assertEquals(Sort.Order.asc("firstName"), orders.get(0));
        assertFalse(orders.get(0).isIgnoreCase());
        assertEquals(Sort.Order.desc("accumulatePoint"), orders.get(1));
    }

    @Test
    void fallsBackToDefaultSortWithoutChangingPageSizeOrOffset() {
        Pageable disallowedOnly = PageRequest.of(1, 150, Sort.by(Sort.Order.desc("heldPoints")));
        Pageable sanitized = PageableSortSanitizer.sanitize(disallowedOnly, ALLOWED, DEMO_ALLOWED, DEFAULT_SORT);
        assertEquals(1, sanitized.getPageNumber());
        assertEquals(150, sanitized.getPageSize());
        assertEquals(150, sanitized.getOffset());
        assertEquals(DEFAULT_SORT, sanitized.getSort());
    }

    @Test
    void usesDefaultPageForNullOrUnpagedInput() {
        Pageable nullResult = PageableSortSanitizer.sanitize(null, ALLOWED, DEMO_ALLOWED, DEFAULT_SORT);
        assertEquals(0, nullResult.getPageNumber());
        assertEquals(PageableSortSanitizer.DEFAULT_PAGE_SIZE, nullResult.getPageSize());
        assertEquals(DEFAULT_SORT, nullResult.getSort());

        Pageable unpagedResult = PageableSortSanitizer.sanitize(Pageable.unpaged(), ALLOWED, DEMO_ALLOWED, DEFAULT_SORT);
        assertEquals(0, unpagedResult.getPageNumber());
        assertEquals(PageableSortSanitizer.DEFAULT_PAGE_SIZE, unpagedResult.getPageSize());
        assertEquals(DEFAULT_SORT, unpagedResult.getSort());
    }

    @Test
    void demoCallerRestrictedToDemoAllowedPropertiesOnly() {
        loginDemo();

        Pageable sensitiveSort = PageRequest.of(
                0,
                20,
                Sort.by(
                        Sort.Order.desc("accumulatePoint"),
                        Sort.Order.desc("heldPoints"),
                        Sort.Order.asc("phoneNumber"),
                        Sort.Order.asc("dob"),
                        Sort.Order.asc("firstName")));

        Pageable sanitized = PageableSortSanitizer.sanitize(sensitiveSort, ALLOWED, DEMO_ALLOWED, DEFAULT_SORT);
        assertEquals(DEFAULT_SORT, sanitized.getSort());

        Pageable idAsc = PageRequest.of(0, 20, Sort.by(Sort.Order.asc("id")));
        Pageable sanitizedId = PageableSortSanitizer.sanitize(idAsc, ALLOWED, DEMO_ALLOWED, DEFAULT_SORT);
        assertEquals(Sort.by(Sort.Direction.ASC, "id"), sanitizedId.getSort());
    }
}
