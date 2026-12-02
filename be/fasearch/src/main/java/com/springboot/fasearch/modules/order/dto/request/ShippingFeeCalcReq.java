package com.springboot.fasearch.modules.order.dto.request;

import java.util.List;

import com.springboot.fasearch.modules.khuyenmai.dto.request.CartQuoteRequest.DemoItem;

import jakarta.validation.Valid;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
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
public class ShippingFeeCalcReq {

    @Size(max = 100)
    private String province;

    @Size(max = 50)
    private String voucherCode;

    @Size(max = 100)
    private String district;

    @Size(max = 100, message = "Phường/Xã tối đa 100 ký tự")
    private String ward;

    /** Ignored: the server derives the weight from the items. Kept so older clients still deserialize. */
    @Min(value = 1, message = "Tổng trọng lượng phải lớn hơn 0 gram")
    private Integer totalWeightGram;

    /** Item count for a product-page estimate that has no cart lines yet. */
    @Min(1)
    @jakarta.validation.constraints.Max(999)
    private Integer quantity;

    /** When true (and no selectedSkuIds/demoItems are supplied), skip cart/tier/voucher lookup and derive weight from quantity (for PDP or saved-address estimates). */
    private Boolean estimateOnly;
    @jakarta.validation.constraints.DecimalMin("-90")
    @jakarta.validation.constraints.DecimalMax("90")
    private Double deliveryLatitude;
    @jakarta.validation.constraints.DecimalMin("-180")
    @jakarta.validation.constraints.DecimalMax("180")
    private Double deliveryLongitude;

    @Size(max = 200)
    private List<Long> selectedSkuIds;

    @Size(min = 1, max = 200)
    private List<@NotNull @Valid DemoItem> demoItems;
}
