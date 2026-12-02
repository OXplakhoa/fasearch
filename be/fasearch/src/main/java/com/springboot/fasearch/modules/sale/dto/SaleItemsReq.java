package com.springboot.fasearch.modules.sale.dto;

import java.math.BigDecimal;
import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class SaleItemsReq {
    @NotNull(message = "Danh sách sản phẩm không được để trống")
    @Size(max = 200, message = "Một chiến dịch tối đa 200 sản phẩm")
    @Valid
    private List<Item> items;

    @Getter
    @Setter
    public static class Item {
        @NotNull(message = "Thiếu mã sản phẩm")
        private Long productId;

        /** Exactly one of salePrice or percentOff. */
        @DecimalMin(value = "1", message = "Giá khuyến mãi phải lớn hơn 0")
        @jakarta.validation.constraints.Digits(integer = 13, fraction = 2)
        private BigDecimal salePrice;

        @Min(value = 1, message = "Phần trăm giảm từ 1 đến 90")
        @Max(value = 90, message = "Phần trăm giảm từ 1 đến 90")
        private Integer percentOff;

        /** Limited units; null means unlimited. */
        @Min(value = 1, message = "Số suất phải lớn hơn 0")
        private Integer quota;
    }
}
