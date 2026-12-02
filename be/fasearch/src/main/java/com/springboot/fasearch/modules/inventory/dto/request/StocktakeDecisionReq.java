package com.springboot.fasearch.modules.inventory.dto.request;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record StocktakeDecisionReq(
        @NotNull Decision decision,
        @NotNull @Min(0) Long version,
        @Size(max = 1000) String reason) {

    public enum Decision {
        APPROVE,
        REJECT
    }
}
