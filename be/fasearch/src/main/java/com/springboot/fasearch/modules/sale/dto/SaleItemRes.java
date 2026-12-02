package com.springboot.fasearch.modules.sale.dto;

import java.math.BigDecimal;

import com.fasterxml.jackson.annotation.JsonInclude;

import lombok.Builder;
import lombok.Getter;

@Getter
@Builder
@JsonInclude(JsonInclude.Include.NON_NULL)
public class SaleItemRes {
    private Long itemId;
    private Long productId;
    private String productName;
    private BigDecimal price;
    private BigDecimal salePrice;
    private Integer percentOff;
    private Integer quota;
    private Integer sold;
    private String status;
}
