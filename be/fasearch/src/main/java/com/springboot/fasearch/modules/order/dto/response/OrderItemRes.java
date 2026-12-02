package com.springboot.fasearch.modules.order.dto.response;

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
public class OrderItemRes {

    private Long skuId;
    /** Cho phép liên kết dòng hàng tới trang sản phẩm và form đánh giá. */
    private Long productId;
    private String productName;
    private String color;
    private String size;
    private String imageUrl;
    private Integer quantity;
    private BigDecimal unitPrice;
    private BigDecimal totalPrice;
    private BigDecimal tierDiscountAmount;
    private BigDecimal discountAmount;
    private BigDecimal pointsDiscountAmount;
}
