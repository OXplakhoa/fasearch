package com.springboot.fasearch.security;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.ArrayList;
import java.util.List;

import org.junit.jupiter.api.Test;

/** Demo search must never become a substring oracle over masked PII (phone, email, CCCD, names). */
class DemoSearchScopeTest {

    @Test
    void digitsMatchOnlyAFullPhone() {
        assertEquals(DemoSearchScope.Kind.PHONE, DemoSearchScope.of("0981234567").kind());
        assertEquals("0981234567", DemoSearchScope.of(" 098 123-4567 ").phone());
        // Partial digits (the char-by-char oracle) and CCCD-length numbers match nothing.
        assertEquals(DemoSearchScope.Kind.NO_MATCH, DemoSearchScope.of("098").kind());
        assertEquals(DemoSearchScope.Kind.NO_MATCH, DemoSearchScope.of("4567").kind());
        assertEquals(DemoSearchScope.Kind.NO_MATCH, DemoSearchScope.of("012345678901").kind());
    }

    @Test
    void emailsWildcardsAndMixedInputMatchNothing() {
        for (String q : List.of("a@", "@gmail.com", "nguyen%", "ng_yen", "a1b", "dh-2026")) {
            assertEquals(DemoSearchScope.Kind.NO_MATCH, DemoSearchScope.of(q).kind(), q);
        }
        assertEquals(DemoSearchScope.Kind.NONE, DemoSearchScope.of("  ").kind());
    }

    @Test
    void lettersBecomeWholeWords() {
        DemoSearchScope.Query q = DemoSearchScope.of("  Nguyễn   Văn ");
        assertEquals(DemoSearchScope.Kind.WORDS, q.kind());
        assertEquals(List.of("nguyen", "van"), q.words());
        List<Object> args = new ArrayList<>();
        String sql = DemoSearchScope.wholeWordsSql("k.search_text", List.of("ng"), args);
        assertEquals(List.of("ng", "ng %", "% ng", "% ng %"), args);
        assertEquals(true, sql.startsWith("((k.search_text = ?"));
    }

    @Test
    void maskerHidesLinkedUsernames() {
        assertEquals("a***", DemoPiiMasker.maskName("admin"));
    }
}
