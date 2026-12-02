package com.springboot.fasearch.common.util;

import java.math.BigDecimal;
import java.math.RoundingMode;

/** Retail prices already include 10% VAT: the tax is a portion of the amount paid, never an addition to it. */
public final class VatMath {
    public static final BigDecimal RATE = new BigDecimal("0.10");
    private static final BigDecimal DIVISOR = new BigDecimal("1.10");

    private VatMath() {
    }

    /** VAT contained in a VAT-inclusive amount: {@code gross - gross / 1.1}, with the net rounded to whole dong. */
    public static BigDecimal includedIn(BigDecimal gross) {
        if (gross == null || gross.signum() <= 0) return BigDecimal.ZERO.setScale(2);
        BigDecimal net = gross.divide(DIVISOR, 0, RoundingMode.HALF_UP);
        return gross.subtract(net).setScale(2, RoundingMode.HALF_UP);
    }
}
