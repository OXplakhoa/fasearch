package com.springboot.fasearch.modules.order.dto.request;

import com.springboot.fasearch.modules.order.entity.FulfillmentStop;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor(access = lombok.AccessLevel.PRIVATE)
@Builder
public class OrderCancelReq {

    @NotBlank(message = "Lý do hủy đơn không được để trống")
    @Size(max = 500)
    private String reason;
    private FulfillmentStop outcome;
    private boolean stockRecovered;
}
