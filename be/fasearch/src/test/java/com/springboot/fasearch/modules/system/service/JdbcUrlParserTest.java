package com.springboot.fasearch.modules.system.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;

import org.junit.jupiter.api.Test;

import com.springboot.fasearch.modules.system.service.JdbcUrlParser.DbTarget;

class JdbcUrlParserTest {

    @Test
    void parsesStandardUrlWithPortAndParams() {
        DbTarget target = JdbcUrlParser.parse("jdbc:postgresql://127.0.0.1:55442/fasearch_db?sslmode=disable&ApplicationName=test");
        assertEquals("127.0.0.1", target.host());
        assertEquals(55442, target.port());
        assertEquals("fasearch_db", target.database());
    }

    @Test
    void defaultsPortTo5432WhenOmitted() {
        DbTarget target = JdbcUrlParser.parse("jdbc:postgresql://localhost/fasearch");
        assertEquals("localhost", target.host());
        assertEquals(5432, target.port());
        assertEquals("fasearch", target.database());
    }

    @Test
    void parsesIpv6BracketedHost() {
        DbTarget target = JdbcUrlParser.parse("jdbc:postgresql://[::1]:5433/fasearch");
        assertEquals("::1", target.host());
        assertEquals(5433, target.port());
        assertEquals("fasearch", target.database());
    }

    @Test
    void rejectsMalformedOrNonPostgresUrlsWithoutEchoingInput() {
        for (String bad : new String[] {
                null,
                "",
                "jdbc:mysql://localhost:3306/db",
                "jdbc:postgresql://localhost:5432",
                "jdbc:postgresql://localhost:5432/",
                "jdbc:postgresql://user:secretpass@localhost:5432/db",
                "jdbc:postgresql://localhost:99999/db"
        }) {
            IllegalArgumentException ex = assertThrows(IllegalArgumentException.class, () -> JdbcUrlParser.parse(bad));
            assertFalse(ex.getMessage().contains("secretpass"));
        }
    }
}
