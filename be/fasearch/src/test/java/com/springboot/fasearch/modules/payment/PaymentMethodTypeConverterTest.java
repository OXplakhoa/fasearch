package com.springboot.fasearch.modules.payment;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import org.junit.jupiter.api.Test;

import com.springboot.fasearch.common.enums.PaymentMethodType;
import com.springboot.fasearch.modules.payment.entity.PaymentMethodTypeConverter;

class PaymentMethodTypeConverterTest {

    private final PaymentMethodTypeConverter converter = new PaymentMethodTypeConverter();

    @Test
    void readsEveryKnownCode() {
        for (PaymentMethodType type : PaymentMethodType.values()) {
            assertEquals(type, converter.convertToEntityAttribute(type.name()));
            assertEquals(type.name(), converter.convertToDatabaseColumn(type));
        }
    }

    @Test
    void legacyCodMapsToCash() {
        assertEquals(PaymentMethodType.CASH, converter.convertToEntityAttribute("COD"));
        assertEquals(PaymentMethodType.CASH, converter.convertToEntityAttribute(" cod "));
    }

    @Test
    void unknownOrBlankReadsAsNullInsteadOfThrowing() {
        assertNull(converter.convertToEntityAttribute("PAYPAL"));
        assertNull(converter.convertToEntityAttribute(""));
        assertNull(converter.convertToEntityAttribute(null));
        assertNull(converter.convertToDatabaseColumn(null));
    }

    @Test
    void normalisesCase() {
        assertEquals(PaymentMethodType.VNPAY_QR, converter.convertToEntityAttribute("vnpay_qr"));
    }
}
