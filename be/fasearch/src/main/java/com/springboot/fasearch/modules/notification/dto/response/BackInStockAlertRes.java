package com.springboot.fasearch.modules.notification.dto.response;

import java.math.BigDecimal;
import java.time.OffsetDateTime;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.springboot.fasearch.common.enums.BackInStockAlertStatus;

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
public class BackInStockAlertRes {

    private Long id;
    private Long skuId;
    private Long productId;
    private String productName;
    private String color;
    private String size;
    private BigDecimal price;
    private String imageUrl;
    private String email;
    private BackInStockAlertStatus status;
    private OffsetDateTime createdAt;
    private OffsetDateTime confirmedAt;
    private OffsetDateTime notifiedAt;
    private OffsetDateTime expiresAt;
    private Boolean confirmationSent;
    private Integer cooldownSecondsRemaining;
}
