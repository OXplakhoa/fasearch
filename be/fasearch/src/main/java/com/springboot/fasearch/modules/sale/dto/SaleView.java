package com.springboot.fasearch.modules.sale.dto;

import java.math.BigDecimal;
import java.time.OffsetDateTime;

/** Public pricing facts of one product inside a live sale campaign. */
public record SaleView(Long itemId, String campaignSlug, BigDecimal originalPrice, BigDecimal salePrice, int percent,
        OffsetDateTime endsAt, Integer quota, Integer remaining, boolean soldOut) {
}
