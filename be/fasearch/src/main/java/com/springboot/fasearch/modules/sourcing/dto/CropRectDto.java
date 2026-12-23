package com.springboot.fasearch.modules.sourcing.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;

public record CropRectDto(
        @NotNull @DecimalMin("0.0") @DecimalMax("1.0") Double x,
        @NotNull @DecimalMin("0.0") @DecimalMax("1.0") Double y,
        @NotNull @DecimalMin("0.01") @DecimalMax("1.0") Double width,
        @NotNull @DecimalMin("0.01") @DecimalMax("1.0") Double height) {
}
