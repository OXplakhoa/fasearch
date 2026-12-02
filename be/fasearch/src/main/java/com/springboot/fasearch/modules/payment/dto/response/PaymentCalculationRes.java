package com.springboot.fasearch.modules.payment.dto.response;

import java.math.BigDecimal;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class PaymentCalculationRes {

    private String tierName;
    private BigDecimal tierDiscountPercent;
    private BigDecimal tierDiscount;
    private BigDecimal tierShippingDiscount;
    private BigDecimal subTotal;
    private Integer redeemedPoints;
    private BigDecimal voucherDiscount;
    private BigDecimal pointDiscount;
    private BigDecimal shippingFee;
    private BigDecimal taxVat;
    private BigDecimal finalAmount;
}
