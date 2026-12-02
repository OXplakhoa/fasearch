package com.springboot.fasearch.modules.payment.entity;

import java.util.Locale;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import com.springboot.fasearch.common.enums.PaymentMethodType;

import jakarta.persistence.AttributeConverter;
import jakarta.persistence.Converter;

/**
 * Lenient read of payment method codes stored as VARCHAR.
 * A legacy/hand-inserted value (e.g. "COD") must not make a whole admin list fail:
 * with plain @Enumerated an unknown value throws while loading the row, which surfaced
 * as HTTP 400 on /api/admin/orders. Writes still store the enum name.
 */
@Converter
public class PaymentMethodTypeConverter implements AttributeConverter<PaymentMethodType, String> {

    private static final Logger log = LoggerFactory.getLogger(PaymentMethodTypeConverter.class);

    @Override
    public String convertToDatabaseColumn(PaymentMethodType attribute) {
        return attribute == null ? null : attribute.name();
    }

    @Override
    public PaymentMethodType convertToEntityAttribute(String dbData) {
        return fromCode(dbData);
    }

    public static PaymentMethodType fromCode(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String code = raw.trim().toUpperCase(Locale.ROOT);
        if ("COD".equals(code)) {
            return PaymentMethodType.CASH;
        }
        try {
            return PaymentMethodType.valueOf(code);
        } catch (IllegalArgumentException ex) {
            log.warn("Unknown payment method code in DB ignored (length={})", code.length());
            return null;
        }
    }
}
