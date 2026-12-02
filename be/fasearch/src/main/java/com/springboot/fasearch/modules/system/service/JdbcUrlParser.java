package com.springboot.fasearch.modules.system.service;

import java.net.URI;

public final class JdbcUrlParser {

    public record DbTarget(String host, int port, String database) {
    }

    private static final String PREFIX = "jdbc:postgresql://";
    private static final int DEFAULT_PORT = 5432;

    private JdbcUrlParser() {
    }

    public static DbTarget parse(String jdbcUrl) {
        if (jdbcUrl == null || !jdbcUrl.startsWith(PREFIX)) {
            throw new IllegalArgumentException("Unsupported PostgreSQL JDBC URL.");
        }
        String remainder = jdbcUrl.substring(PREFIX.length());
        int queryIdx = remainder.indexOf('?');
        if (queryIdx >= 0) {
            remainder = remainder.substring(0, queryIdx);
        }
        int slashIdx = remainder.indexOf('/');
        if (slashIdx <= 0 || slashIdx == remainder.length() - 1) {
            throw new IllegalArgumentException("PostgreSQL JDBC URL is missing host or database name.");
        }
        String authority = remainder.substring(0, slashIdx);
        if (authority.contains("@") || authority.contains(",")) {
            throw new IllegalArgumentException("PostgreSQL JDBC URL authority is not supported.");
        }
        String database = remainder.substring(slashIdx + 1).trim();
        if (database.isEmpty() || database.contains("/")) {
            throw new IllegalArgumentException("Invalid PostgreSQL database name.");
        }

        String host;
        int port = DEFAULT_PORT;
        if (authority.startsWith("[")) {
            int closeBracket = authority.indexOf(']');
            if (closeBracket <= 1) {
                throw new IllegalArgumentException("Invalid IPv6 host in PostgreSQL JDBC URL.");
            }
            host = authority.substring(1, closeBracket);
            if (closeBracket + 1 < authority.length()) {
                if (authority.charAt(closeBracket + 1) != ':') {
                    throw new IllegalArgumentException("Invalid port separator in PostgreSQL JDBC URL.");
                }
                port = parsePort(authority.substring(closeBracket + 2));
            }
        } else {
            int colonIdx = authority.indexOf(':');
            if (colonIdx >= 0) {
                if (authority.indexOf(':', colonIdx + 1) >= 0) {
                    throw new IllegalArgumentException("Invalid host/port in PostgreSQL JDBC URL.");
                }
                host = authority.substring(0, colonIdx).trim();
                port = parsePort(authority.substring(colonIdx + 1));
            } else {
                host = authority.trim();
            }
        }

        if (host.isEmpty()) {
            throw new IllegalArgumentException("Missing host in PostgreSQL JDBC URL.");
        }
        return new DbTarget(host, port, database);
    }

    private static int parsePort(String rawPort) {
        try {
            int p = Integer.parseInt(rawPort.trim());
            if (p < 1 || p > 65535) {
                throw new IllegalArgumentException("Port out of range.");
            }
            return p;
        } catch (NumberFormatException e) {
            throw new IllegalArgumentException("Invalid port in PostgreSQL JDBC URL.");
        }
    }
}
