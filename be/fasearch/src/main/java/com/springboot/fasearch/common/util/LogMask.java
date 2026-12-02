package com.springboot.fasearch.common.util;

/** Helpers that keep personal data (email addresses) out of application logs. */
public final class LogMask {

    private LogMask() {
    }

    /** "quynh@gmail.com" -> "qu***@gmail.com"; null/blank -> "-"; no '@' -> "***". */
    public static String email(String value) {
        if (value == null || value.isBlank()) return "-";
        String v = value.trim();
        int at = v.lastIndexOf('@');
        if (at < 0) return "***";
        String local = v.substring(0, at);
        String domain = v.substring(at);
        int keep = local.length() <= 3 ? Math.min(1, local.length()) : 2;
        return local.substring(0, keep) + "***" + domain;
    }

    /** For identifiers that may be a plain username or an email: masks only when it contains '@'. */
    public static String identity(String value) {
        if (value == null || value.isBlank()) return "-";
        return value.indexOf('@') >= 0 ? email(value) : value;
    }
}
