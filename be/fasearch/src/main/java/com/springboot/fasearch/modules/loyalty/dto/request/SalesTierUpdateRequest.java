package com.springboot.fasearch.modules.loyalty.dto.request;

import java.math.BigDecimal;

import com.fasterxml.jackson.annotation.JsonSetter;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class SalesTierUpdateRequest {
    @NotNull @PositiveOrZero
    private Long version;
    @NotNull @DecimalMin("0.00") @Digits(integer = 17, fraction = 2)
    private BigDecimal minimumCumulativePaidSales;
    @DecimalMin("0.00") @DecimalMax("100.00") @Digits(integer = 3, fraction = 2)
    private BigDecimal discountPercent;
    @DecimalMin("0.00") @Digits(integer = 17, fraction = 2)
    private BigDecimal freeShippingThreshold;
    @Getter(lombok.AccessLevel.NONE)
    @Setter(lombok.AccessLevel.NONE)
    private boolean freeShippingThresholdPresent;

    public boolean hasFreeShippingThreshold() {
        return freeShippingThresholdPresent;
    }

    @JsonSetter("freeShippingThreshold")
    public void setFreeShippingThreshold(BigDecimal threshold) {
        freeShippingThreshold = threshold;
        freeShippingThresholdPresent = true;
    }
}
