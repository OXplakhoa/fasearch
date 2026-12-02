package com.springboot.fasearch.modules.khuyenmai.dto.request;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;

public record CodeStatusReq(
        @NotNull Status status,
        @NotNull Reason reason,
        @NotNull @PositiveOrZero Long revision) {
    public enum Status { ACTIVE, DISABLED }
    public enum Reason { ISSUED_IN_ERROR, MISUSE, POLICY_CHANGE, RESOLVED }
}
