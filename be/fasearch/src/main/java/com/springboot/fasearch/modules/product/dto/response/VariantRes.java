package com.springboot.fasearch.modules.product.dto.response;

import java.math.BigDecimal;

import com.fasterxml.jackson.annotation.JsonInclude;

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
@JsonInclude(JsonInclude.Include.NON_NULL)
public class VariantRes {

    private Long skuId;
    private Long productId;
    private String color;
    private String size;
    private String barcode;
    private BigDecimal additionalPrice;

    /** True when color is the provider placeholder "Default Title" (not a real choice). */
    @Builder.Default
    private boolean colorIsSentinel = false;

    /** True when size is the provider placeholder for missing size data (not a real choice). */
    @Builder.Default
    private boolean sizeIsSentinel = false;

    /**
     * Tồn khả dụng theo SKU cho storefront (so_luong_kha_dung = physical - reserved).
     * Null khi chưa có dòng tồn kho; FE coi như chưa rõ và không hiện số.
     */
    private Integer availableStock;

    /**
     * Active back-in-stock alert count for this SKU. Populated only for staff with PERM_INVENTORY_VIEW.
     */
    private Long activeAlertCount;
}
