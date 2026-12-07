package com.springboot.fasearch.modules.auth.dto.response;

import java.time.Instant;
import java.util.List;

public record StaffRoleRes(
        Long id,
        String name,
        String description,
        boolean isTemplate,
        List<String> permissions,
        long assignedAccountCount,
        Instant createdAt,
        Instant updatedAt) {
}
