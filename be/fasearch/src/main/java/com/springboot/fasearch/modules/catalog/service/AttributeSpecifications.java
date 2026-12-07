package com.springboot.fasearch.modules.catalog.service;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.data.jpa.domain.Specification;

import com.springboot.fasearch.modules.catalog.entity.ProductAttribute;
import com.springboot.fasearch.modules.product.entity.Product;

import jakarta.persistence.criteria.Predicate;
import jakarta.persistence.criteria.Root;
import jakarta.persistence.criteria.Subquery;

/** Storefront attribute filter: values of one attribute are OR-ed, different attributes are AND-ed. */
public final class AttributeSpecifications {

    private AttributeSpecifications() {
    }

    /** Parses {@code attr=color:black} style tokens; malformed tokens are ignored. */
    public static Map<String, Set<String>> parse(List<String> tokens) {
        Map<String, Set<String>> out = new LinkedHashMap<>();
        if (tokens == null) {
            return out;
        }
        for (String token : tokens) {
            if (token == null) {
                continue;
            }
            int idx = token.indexOf(':');
            if (idx <= 0 || idx == token.length() - 1) {
                continue;
            }
            String code = token.substring(0, idx).trim();
            String value = token.substring(idx + 1).trim();
            if (code.isEmpty() || value.isEmpty()) {
                continue;
            }
            out.computeIfAbsent(code, k -> new LinkedHashSet<>()).add(value);
        }
        return out;
    }

    /** Returns null when there is nothing to filter. */
    public static Specification<Product> matching(List<String> tokens) {
        Map<String, Set<String>> filters = parse(tokens);
        if (filters.isEmpty()) {
            return null;
        }
        return (root, query, cb) -> {
            List<Predicate> all = new ArrayList<>();
            for (Map.Entry<String, Set<String>> entry : filters.entrySet()) {
                Subquery<Long> sub = query.subquery(Long.class);
                Root<ProductAttribute> pa = sub.from(ProductAttribute.class);
                sub.select(pa.get("id")).where(
                        cb.equal(pa.get("product"), root),
                        cb.equal(pa.get("attributeCode"), entry.getKey()),
                        pa.get("valueCode").in(entry.getValue()));
                all.add(cb.exists(sub));
            }
            return cb.and(all.toArray(new Predicate[0]));
        };
    }
}
