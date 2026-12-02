package com.springboot.fasearch.modules.khuyenmai.dto.request;

import java.math.BigDecimal;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Positive;

public record VoucherRules(
        @DecimalMin("0.01") @Digits(integer = 13, fraction = 2) BigDecimal minimumSubtotal,
        @DecimalMin("0.01") @Digits(integer = 13, fraction = 2) BigDecimal maximumDiscount,
        @Positive Integer customerUseLimit,
        boolean excludeSaleItems) {}
