package com.springboot.fasearch.modules.auth.service.impl;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;

class LoginAttemptGuardTest {

    private final InMemoryRateLimiter limiter = new InMemoryRateLimiter();
    private final LoginAttemptGuard guard = new LoginAttemptGuard(limiter, 15, 4, 2, 3);

    @BeforeEach
    void setUp() {
        from("127.0.0.1", "203.0.113.7");
    }

    @AfterEach
    void tearDown() {
        RequestContextHolder.resetRequestAttributes();
    }

    private static void from(String remote, String cfIp) {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setRemoteAddr(remote);
        if (cfIp != null) request.addHeader("CF-Connecting-IP", cfIp);
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(request));
    }

    private static void assert429(Runnable call) {
        assertThatThrownBy(call::run).isInstanceOf(AppException.class)
                .extracting(e -> ((AppException) e).getErrorCode()).isEqualTo(ErrorCode.TOO_MANY_REQUESTS);
    }

    @Test
    void identifierThresholdIsIndependentOfAccountExistenceAndOtherIdentifiers() {
        guard.recordFailure("ghost@example.invalid", null);
        guard.recordFailure("ghost@example.invalid", null);
        assert429(() -> guard.checkBeforeAttempt("ghost@example.invalid"));
        assertThatCode(() -> guard.checkBeforeAttempt("other@example.invalid")).doesNotThrowAnyException();
    }

    @Test
    void accountThresholdCountsAcrossIdentifiersAndSuccessClears() {
        guard.recordFailure("user_a", 7L);
        guard.recordFailure("a@example.invalid", 7L);
        assertThat(guard.accountBlocked(7L)).isFalse();
        guard.recordFailure("0912345678", 7L);
        assertThat(guard.accountBlocked(7L)).isTrue();
        assertThat(guard.accountBlocked(8L)).isFalse();
        guard.recordSuccess("user_a", 7L);
        assertThat(guard.accountBlocked(7L)).isFalse();
    }

    @Test
    void ipThresholdUsesTrustedClientIpAndIgnoresSpoofedHeaderFromRemoteClients() {
        for (int i = 0; i < 4; i++) guard.recordFailure("id-" + i, null);
        assert429(() -> guard.checkBeforeAttempt("fresh"));

        from("127.0.0.1", "203.0.113.8");
        assertThatCode(() -> guard.checkBeforeAttempt("fresh")).doesNotThrowAnyException();

        // A direct (non-loopback) client cannot pick a bucket via CF-Connecting-IP.
        from("198.51.100.20", "203.0.113.99");
        for (int i = 0; i < 4; i++) guard.recordFailure("rot-" + i, null);
        from("198.51.100.20", "203.0.113.100");
        assert429(() -> guard.checkBeforeAttempt("fresh"));
    }

    @Test
    void successDoesNotResetIpBucket() {
        for (int i = 0; i < 4; i++) guard.recordFailure("id-" + i, 1L);
        guard.recordSuccess("id-0", 1L);
        assert429(() -> guard.checkBeforeAttempt("anything"));
    }

    @Test
    void registerDuplicateProbesAreLimitedPerClientIp() {
        for (int i = 0; i < 4; i++) guard.recordRegisterProbe();
        assert429(guard::checkRegisterProbe);
        from("127.0.0.1", "203.0.113.50");
        assertThatCode(guard::checkRegisterProbe).doesNotThrowAnyException();
    }
}
