package com.springboot.fasearch.modules.sale.dto;

import java.math.BigDecimal;

/** Response objects that carry the optional sale fields next to their regular price. */
public interface SalePriced {
    Long getId();

    BigDecimal getPrice();

    void applySale(SaleView sale);
}
