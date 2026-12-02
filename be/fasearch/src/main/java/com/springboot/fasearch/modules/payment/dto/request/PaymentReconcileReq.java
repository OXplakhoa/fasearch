package com.springboot.fasearch.modules.payment.dto.request;

import java.math.BigDecimal;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

public record PaymentReconcileReq(
        @NotNull @Positive Long orderId,
        @NotNull @DecimalMin("0") @Digits(integer = 13, fraction = 2) BigDecimal amountPaid,
        @NotBlank @Size(max = 500) String evidence) {
}
