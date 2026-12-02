package com.springboot.fasearch.modules.auth.service.impl;

import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Classifies and normalizes a login identifier into username, email, or Vietnamese phone.
 */
final class LoginIdentifierResolver {

    private static final Pattern PHONE_LOCAL = Pattern.compile("^0([0-9]{9})$");
    private static final Pattern PHONE_INTL_PLUS84 = Pattern.compile("^\\+840?([0-9]{9})$");
    private static final Pattern PHONE_INTL_84 = Pattern.compile("^84([0-9]{9})$");

    enum Kind {
        EMAIL,
        PHONE,
        USERNAME
    }

    record Parsed(Kind kind, String primary, List<String> phoneVariants) {
    }

    private LoginIdentifierResolver() {
    }

    static Parsed parse(String raw) {
        if (raw == null) {
            return new Parsed(Kind.USERNAME, "", List.of());
        }
        String trimmed = raw.trim();
        if (trimmed.isEmpty()) {
            return new Parsed(Kind.USERNAME, "", List.of());
        }
        if (trimmed.contains("@")) {
            return new Parsed(Kind.EMAIL, trimmed.toLowerCase(Locale.ROOT), List.of());
        }
        String tail = extractVietnamesePhoneTail(trimmed);
        if (tail != null) {
            String local = "0" + tail;
            String intl = "+84" + tail;
            return new Parsed(Kind.PHONE, local, List.of(local, intl));
        }
        return new Parsed(Kind.USERNAME, trimmed, List.of());
    }

    static String extractVietnamesePhoneTail(String raw) {
        if (raw == null) {
            return null;
        }
        String compact = raw.trim().replaceAll("[\\s.\\-]+", "");
        Matcher local = PHONE_LOCAL.matcher(compact);
        if (local.matches()) {
            return local.group(1);
        }
        Matcher plus84 = PHONE_INTL_PLUS84.matcher(compact);
        if (plus84.matches()) {
            return plus84.group(1);
        }
        Matcher bare84 = PHONE_INTL_84.matcher(compact);
        if (bare84.matches()) {
            return bare84.group(1);
        }
        return null;
    }
}
