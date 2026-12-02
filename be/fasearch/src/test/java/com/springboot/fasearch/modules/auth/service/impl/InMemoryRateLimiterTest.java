package com.springboot.fasearch.modules.auth.service.impl;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;

class InMemoryRateLimiterTest {

    private MutableClock clock;
    private InMemoryRateLimiter limiter;

    @BeforeEach
    void setUp() {
        clock = new MutableClock(Instant.parse("2026-12-01T10:00:00Z"), ZoneId.of("UTC"));
        limiter = new InMemoryRateLimiter(clock);
    }

    @Test
    void allowsUpToLimitThenRejectsWith429() {
        for (int i = 0; i < 5; i++) {
            limiter.check("key-1", 5, Duration.ofMinutes(1));
        }
        assertThatThrownBy(() -> limiter.check("key-1", 5, Duration.ofMinutes(1)))
                .isInstanceOf(AppException.class)
                .satisfies(e -> assertThat(((AppException) e).getErrorCode()).isEqualTo(ErrorCode.TOO_MANY_REQUESTS));
    }

    @Test
    void bucketsAreIndependentPerKey() {
        for (int i = 0; i < 5; i++) {
            limiter.check("key-a", 5, Duration.ofMinutes(1));
        }
        limiter.check("key-b", 5, Duration.ofMinutes(1));
    }

    @Test
    void windowExpiryRefillsBudget() {
        limiter.check("key-c", 1, Duration.ofMinutes(1));
        assertThatThrownBy(() -> limiter.check("key-c", 1, Duration.ofMinutes(1)))
                .isInstanceOf(AppException.class);
        clock.advance(Duration.ofSeconds(61));
        limiter.check("key-c", 1, Duration.ofMinutes(1));
    }

    @Test
    void tryAcquireCooldownReturnsRemainingSecondsAndRefillsAfterExpiry() {
        assertThat(limiter.tryAcquireCooldown("cd-1", Duration.ofSeconds(60))).isZero();
        clock.advance(Duration.ofSeconds(15));
        assertThat(limiter.tryAcquireCooldown("cd-1", Duration.ofSeconds(60))).isEqualTo(45);
        clock.advance(Duration.ofSeconds(45));
        assertThat(limiter.tryAcquireCooldown("cd-1", Duration.ofSeconds(60))).isZero();
    }

    @Test
    void checkEvictsExpiredAndCapsBucketsAtMaxKeys() {
        InMemoryRateLimiter bounded = new InMemoryRateLimiter(clock, 10);
        for (int i = 0; i < 50; i++) {
            bounded.check("spam-" + i, 5, Duration.ofHours(1));
            clock.advance(Duration.ofSeconds(1));
        }
        assertThat(bounded.bucketCount()).isLessThanOrEqualTo(10);

        clock.advance(Duration.ofHours(1).plusSeconds(1));
        bounded.check("fresh-key", 5, Duration.ofHours(1));
        assertThat(bounded.bucketCount()).isEqualTo(1);
    }

    @Test
    void tryAcquireCooldownEvictsExpiredAndCapsMapAtMaxKeys() {
        InMemoryRateLimiter bounded = new InMemoryRateLimiter(clock, 10);
        for (int i = 0; i < 50; i++) {
            assertThat(bounded.tryAcquireCooldown("cd-spam-" + i, Duration.ofSeconds(60))).isZero();
            clock.advance(Duration.ofSeconds(1));
        }
        assertThat(bounded.cooldownCount()).isLessThanOrEqualTo(10);

        clock.advance(Duration.ofSeconds(61));
        assertThat(bounded.tryAcquireCooldown("cd-fresh", Duration.ofSeconds(60))).isZero();
        assertThat(bounded.cooldownCount()).isEqualTo(1);
    }

    private static final class MutableClock extends Clock {
        private Instant instant;
        private final ZoneId zone;

        MutableClock(Instant instant, ZoneId zone) {
            this.instant = instant;
            this.zone = zone;
        }

        void advance(Duration d) {
            this.instant = this.instant.plus(d);
        }

        @Override
        public ZoneId getZone() {
            return zone;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return new MutableClock(instant, zone);
        }

        @Override
        public Instant instant() {
            return instant;
        }
    }
}
