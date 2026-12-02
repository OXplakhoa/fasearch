package com.springboot.fasearch.modules.inventory.dto.request;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

public record StockThresholdReq(@NotNull @Min(0) Integer minThreshold,
        @NotNull @Min(0) Integer expectedThreshold) {
}
