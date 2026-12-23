package com.springboot.fasearch.modules.payment.service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;

/**
 * Idempotency keys are client supplied but stored globally unique per provider. Scoping them per
 * customer and purpose on the server stops one customer from pre-claiming (or probing) another
 * customer's key. Retry markers are appended later, so the scoped key stays well below 90 chars.
 */
public final class IdempotencyKeys {

    private static final int MAX_SCOPED_LENGTH = 90;

    private IdempotencyKeys() {}

    public static String scope(Long customerId, String purpose, String rawKey) {
        String prefix = customerId + ":" + purpose + ":";
        String key = rawKey == null ? "" : rawKey.strip();
        if (prefix.length() + key.length() <= MAX_SCOPED_LENGTH) {
            return prefix + key;
        }
        try {
            String digest = HexFormat.of().formatHex(
                    MessageDigest.getInstance("SHA-256").digest(key.getBytes(StandardCharsets.UTF_8)));
            return prefix + digest.substring(0, Math.min(digest.length(), Math.max(16, MAX_SCOPED_LENGTH - prefix.length())));
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
