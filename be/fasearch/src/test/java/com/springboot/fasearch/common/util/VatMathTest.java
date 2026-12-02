package com.springboot.fasearch.common.util;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;

import org.junit.jupiter.api.Test;

class VatMathTest {
    @Test
    void vatIsThePortionInsideAnInclusivePrice() {
        assertThat(VatMath.includedIn(new BigDecimal("110000.00"))).isEqualByComparingTo("10000.00");
        assertThat(VatMath.includedIn(new BigDecimal("75000.00"))).isEqualByComparingTo("6818.00");
        assertThat(VatMath.includedIn(new BigDecimal("595000.00"))).isEqualByComparingTo("54091.00");
        assertThat(VatMath.includedIn(new BigDecimal("1.00"))).isEqualByComparingTo("0.00");
    }

    @Test
    void netPlusVatAlwaysEqualsGrossInWholeDong() {
        for (long gross = 1000; gross < 200000; gross += 777) {
            BigDecimal vat = VatMath.includedIn(BigDecimal.valueOf(gross));
            assertThat(vat.stripTrailingZeros().scale()).isLessThanOrEqualTo(0);
            assertThat(vat.doubleValue()).isBetween(gross / 11.0 - 0.5, gross / 11.0 + 0.5);
        }
    }

    @Test
    void zeroNegativeAndMissingAmountsHaveNoVat() {
        assertThat(VatMath.includedIn(null)).isEqualByComparingTo("0");
        assertThat(VatMath.includedIn(BigDecimal.ZERO)).isEqualByComparingTo("0");
        assertThat(VatMath.includedIn(new BigDecimal("-5000"))).isEqualByComparingTo("0");
    }
}
