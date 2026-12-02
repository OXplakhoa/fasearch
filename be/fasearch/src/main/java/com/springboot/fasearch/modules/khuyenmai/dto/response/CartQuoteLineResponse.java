package com.springboot.fasearch.modules.khuyenmai.dto.response;

import java.math.BigDecimal;

import lombok.Builder;
import lombok.Getter;

@Getter
@Builder
public class CartQuoteLineResponse {
    private Long skuId;
    private String productName;
    private Integer quantity;
    private BigDecimal unitPrice;
    private BigDecimal totalPrice;
    /** Regular unit price when a sale price is applied, otherwise null. */
    @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
    private BigDecimal originalUnitPrice;
    /** Units left on a limited sale, otherwise null. */
    @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
    private Integer saleRemaining;
    private BigDecimal tierDiscountAmount;
    private BigDecimal discountAmount;
    private BigDecimal pointsDiscountAmount;
}
