package com.springboot.fasearch.modules.publish.entity;

import java.math.BigDecimal;

public record DraftSkuSnapshot(Long skuId, String color, String size, String barcode,
        BigDecimal additionalPrice, Integer stock) {
}
