package com.springboot.fasearch.common.util;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;

class LogMaskTest {

    @Test
    void masksLocalPartKeepingDomain() {
        assertEquals("qu***@gmail.com", LogMask.email("quynh@gmail.com"));
        assertEquals("de***@fasearch.me", LogMask.email("demo.customer@fasearch.me"));
    }

    @Test
    void shortLocalPartKeepsOneChar() {
        assertEquals("a***@x.io", LogMask.email("ab@x.io"));
        assertEquals("a***@x.io", LogMask.email("a@x.io"));
        assertEquals("a***@x.io", LogMask.email("abc@x.io"));
        assertEquals("ab***@x.io", LogMask.email("abcd@x.io"));
    }

    @Test
    void handlesNullBlankAndNoAt() {
        assertEquals("-", LogMask.email(null));
        assertEquals("-", LogMask.email("  "));
        assertEquals("***", LogMask.email("not-an-email"));
    }

    @Test
    void identityMasksOnlyEmails() {
        assertEquals("admin", LogMask.identity("admin"));
        assertEquals("qu***@gmail.com", LogMask.identity("quynh@gmail.com"));
        assertEquals("-", LogMask.identity(null));
    }
}
