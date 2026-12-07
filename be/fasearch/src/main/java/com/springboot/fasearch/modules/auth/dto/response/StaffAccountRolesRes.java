package com.springboot.fasearch.modules.auth.dto.response;

import java.util.List;

public record StaffAccountRolesRes(
        Long accountId,
        String username,
        String status,
        Long employeeId,
        String employeeName,
        List<RoleSummaryRes> roles,
        List<String> effectivePermissions) {
}
