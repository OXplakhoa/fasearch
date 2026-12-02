package com.springboot.fasearch.modules.order.dto.response;

import java.math.BigDecimal;
import java.time.OffsetDateTime;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class CartItemRes {

    public enum UnavailableReason { HIDDEN }

    private Long skuId;
    private String productName;
    private String color;
    private String size;
    private String barcode;
    private String imageUrl;
    private BigDecimal unitPrice;
    /** Regular unit price when a sale price is applied, otherwise null. */
    private BigDecimal originalUnitPrice;
    private OffsetDateTime saleEndsAt;
    private Integer quantity;
    private BigDecimal totalPrice;
    private Integer availableStock;
    private boolean available;
    private UnavailableReason unavailableReason;
}
