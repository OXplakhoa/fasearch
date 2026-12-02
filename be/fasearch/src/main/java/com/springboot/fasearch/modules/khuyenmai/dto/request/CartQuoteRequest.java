package com.springboot.fasearch.modules.khuyenmai.dto.request;

import java.math.BigDecimal;
import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class CartQuoteRequest {
    @Size(max = 50) private String voucherCode;
    @DecimalMin("0")
    private BigDecimal redeemedPoints;
    @Size(max = 200)
    private List<Long> selectedSkuIds;

    @Size(min = 1, max = 200)
    private List<@NotNull @Valid DemoItem> demoItems;

    public record DemoItem(@NotNull @Positive Long skuId, @NotNull @Positive @Max(999) Integer quantity) {}
}
