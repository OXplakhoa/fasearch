package com.springboot.fasearch.modules.auth.repository;

import java.util.ArrayList;
import java.util.List;

import org.springframework.data.jpa.domain.Specification;
import org.springframework.util.StringUtils;

import com.springboot.fasearch.common.enums.AccountStatus;
import com.springboot.fasearch.common.enums.RoleType;
import com.springboot.fasearch.modules.auth.entity.Account;
import com.springboot.fasearch.modules.user.entity.Employee;

import jakarta.persistence.criteria.Predicate;

/** Filters of the internal account list. */
public final class AccountSpecifications {

    private AccountSpecifications() {
    }

    /**
     * @param internal only internal accounts (SYSTEM_ADMIN, OWNER, STAFF), in one server-paged query
     * @param unlinked only accounts that no employee profile uses yet
     */
    public static Specification<Account> list(String keyword, RoleType role, AccountStatus status,
            boolean internal, boolean unlinked) {
        return (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();

            if (StringUtils.hasText(keyword)) {
                String search = "%" + keyword.trim().toLowerCase() + "%";
                predicates.add(cb.or(
                        cb.like(cb.lower(root.get("username")), search),
                        cb.like(cb.lower(root.get("email")), search)));
            }
            if (role != null) {
                predicates.add(cb.equal(root.get("role").get("name"), role));
            } else if (internal) {
                predicates.add(root.get("role").get("name").in(RoleType.SYSTEM_ADMIN, RoleType.OWNER, RoleType.STAFF));
            }
            if (status != null) {
                predicates.add(cb.equal(root.get("status"), status));
            }
            if (unlinked) {
                var used = query.subquery(Long.class);
                var employee = used.from(Employee.class);
                used.select(employee.get("account").get("id"))
                        .where(cb.isNotNull(employee.get("account")));
                predicates.add(cb.not(root.get("id").in(used)));
            }
            return cb.and(predicates.toArray(new Predicate[0]));
        };
    }
}
