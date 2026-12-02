package com.springboot.fasearch.shared;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;

import com.springboot.fasearch.security.SecurityUtils;

/**
 * Sanitizes Spring Data {@link Pageable} sort orders against an explicit property allowlist.
 *
 * <p>Prevents sorting on hidden/PII fields or nested JPA paths, and restricts public demo accounts
 * to non-sensitive sort keys so ordering cannot act as a side-channel oracle.
 */
public final class PageableSortSanitizer {

    public static final int DEFAULT_PAGE_SIZE = 10;

    private PageableSortSanitizer() {
    }

    public static Pageable sanitize(Pageable pageable, Set<String> allowedProperties, Sort defaultSort) {
        return sanitize(pageable, allowedProperties, allowedProperties, defaultSort);
    }

    public static Pageable sanitize(
            Pageable pageable,
            Set<String> allowedProperties,
            Set<String> demoAllowedProperties,
            Sort defaultSort) {
        Set<String> effectiveAllowed = SecurityUtils.isDemoAccount() ? demoAllowedProperties : allowedProperties;
        return sanitizeWithAllowed(pageable, effectiveAllowed, defaultSort);
    }

    public static Pageable sanitizeWithAllowed(
            Pageable pageable,
            Set<String> allowedProperties,
            Sort defaultSort) {
        Sort fallback = (defaultSort == null || defaultSort.isUnsorted())
                ? Sort.by(Sort.Direction.DESC, "id")
                : defaultSort;
        if (pageable == null || pageable.isUnpaged()) {
            return PageRequest.of(0, DEFAULT_PAGE_SIZE, fallback);
        }

        List<Sort.Order> kept = new ArrayList<>();
        if (allowedProperties != null && !allowedProperties.isEmpty()) {
            Set<String> seen = new LinkedHashSet<>();
            for (Sort.Order order : pageable.getSort()) {
                String property = order.getProperty();
                if (property != null && allowedProperties.contains(property) && seen.add(property)) {
                    kept.add(new Sort.Order(order.getDirection(), property));
                }
            }
        }

        Sort sanitizedSort = kept.isEmpty() ? fallback : Sort.by(kept);
        return PageRequest.of(pageable.getPageNumber(), pageable.getPageSize(), sanitizedSort);
    }
}
