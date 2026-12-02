package com.springboot.fasearch.modules.search.ratelimit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.concurrent.atomic.AtomicLong;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.AuthorityUtils;

class GuestSearchLimiterTest {

    private final AtomicLong now = new AtomicLong(1_000_000_000L);

    private GuestSearchLimiter limiter() {
        return new GuestSearchLimiter(10, 30, now::get);
    }

    @Test
    void blocksEleventhSearchInAnHourWithRetryAfter() {
        GuestSearchLimiter l = limiter();
        for (int i = 0; i < 10; i++) {
            l.checkAndRecord("1.1.1.1");
            now.addAndGet(1000);
        }
        assertThatThrownBy(() -> l.checkAndRecord("1.1.1.1"))
                .isInstanceOfSatisfying(GuestSearchLimitException.class, e -> {
                    assertThat(e.getRetryAfterSeconds()).isBetween(3500L, 3600L);
                    assertThat(e.getErrorCode().getHttpStatus().value()).isEqualTo(429);
                });
        l.checkAndRecord("2.2.2.2");
    }

    @Test
    void windowSlidesAfterAnHour() {
        GuestSearchLimiter l = limiter();
        for (int i = 0; i < 10; i++) {
            l.checkAndRecord("1.1.1.1");
        }
        now.addAndGet(3_600_001L);
        l.checkAndRecord("1.1.1.1");
    }

    @Test
    void dailyCapAppliesAcrossHours() {
        GuestSearchLimiter l = limiter();
        for (int hour = 0; hour < 3; hour++) {
            for (int i = 0; i < 10; i++) {
                l.checkAndRecord("1.1.1.1");
            }
            now.addAndGet(3_600_001L);
        }
        assertThatThrownBy(() -> l.checkAndRecord("1.1.1.1"))
                .isInstanceOfSatisfying(GuestSearchLimitException.class,
                        e -> assertThat(e.getRetryAfterSeconds()).isGreaterThan(3600L));
    }

    @Test
    void signedInCustomersAreNotLimited() {
        GuestSearchLimiter l = limiter();
        MockHttpServletRequest req = new MockHttpServletRequest();
        req.setRemoteAddr("9.9.9.9");
        var auth = UsernamePasswordAuthenticationToken.authenticated("u", null, AuthorityUtils.createAuthorityList("ROLE_CUSTOMER"));
        for (int i = 0; i < 100; i++) {
            l.checkAndRecord(auth, req);
        }
    }

    @Test
    void anonymousAndNullAuthAreLimited() {
        GuestSearchLimiter l = limiter();
        MockHttpServletRequest req = new MockHttpServletRequest();
        req.setRemoteAddr("9.9.9.9");
        var anon = new AnonymousAuthenticationToken("k", "anon", AuthorityUtils.createAuthorityList("ROLE_ANONYMOUS"));
        for (int i = 0; i < 5; i++) {
            l.checkAndRecord(anon, req);
            l.checkAndRecord(null, req);
        }
        assertThatThrownBy(() -> l.checkAndRecord(null, req)).isInstanceOf(GuestSearchLimitException.class);
    }

    @Test
    void spoofedHeadersCannotChangeBucketWhenNotFromLoopback() {
        GuestSearchLimiter l = limiter();
        for (int i = 0; i < 10; i++) {
            MockHttpServletRequest req = new MockHttpServletRequest();
            req.setRemoteAddr("203.0.113.5");
            req.addHeader("CF-Connecting-IP", "198.51.100." + i);
            req.addHeader("X-Forwarded-For", "10.0.0." + i);
            l.checkAndRecord(null, req);
        }
        MockHttpServletRequest req = new MockHttpServletRequest();
        req.setRemoteAddr("203.0.113.5");
        req.addHeader("CF-Connecting-IP", "198.51.100.200");
        assertThatThrownBy(() -> l.checkAndRecord(null, req)).isInstanceOf(GuestSearchLimitException.class);
    }

    @Test
    void loopbackTrustsCfHeaderAndRejectsGarbage() {
        MockHttpServletRequest req = new MockHttpServletRequest();
        req.setRemoteAddr("127.0.0.1");
        req.addHeader("CF-Connecting-IP", "198.51.100.7");
        assertThat(ClientIpResolver.resolve(req)).isEqualTo("198.51.100.7");

        MockHttpServletRequest bad = new MockHttpServletRequest();
        bad.setRemoteAddr("127.0.0.1");
        bad.addHeader("CF-Connecting-IP", "not an ip; drop");
        assertThat(ClientIpResolver.resolve(bad)).isEqualTo("127.0.0.1");
    }

    @Test
    void loopbackXffUsesLastHopNotClientControlledFirst() {
        MockHttpServletRequest req = new MockHttpServletRequest();
        req.setRemoteAddr("127.0.0.1");
        req.addHeader("X-Forwarded-For", "6.6.6.6, 198.51.100.9");
        assertThat(ClientIpResolver.resolve(req)).isEqualTo("198.51.100.9");
    }

    @Test
    void ipv6SharesBucketPerSlash64() {
        MockHttpServletRequest a = new MockHttpServletRequest();
        a.setRemoteAddr("127.0.0.1");
        a.addHeader("CF-Connecting-IP", "2001:db8:1:2:aaaa::1");
        MockHttpServletRequest b = new MockHttpServletRequest();
        b.setRemoteAddr("127.0.0.1");
        b.addHeader("CF-Connecting-IP", "2001:db8:1:2:bbbb::9");
        assertThat(ClientIpResolver.resolve(a)).isEqualTo(ClientIpResolver.resolve(b));
    }

    @Test
    void demoAccountsAreLimitedPerIpSeparatelyFromGuestsAndRealUsers() {
        GuestSearchLimiter l = new GuestSearchLimiter(10, 30, 2, 5, now::get);
        MockHttpServletRequest req = new MockHttpServletRequest();
        req.setRemoteAddr("127.0.0.1");
        req.addHeader("CF-Connecting-IP", "203.0.113.44");
        var demoAuth = UsernamePasswordAuthenticationToken.authenticated(
                "demo_customer", null, AuthorityUtils.createAuthorityList("ROLE_CUSTOMER", "DEMO_READONLY"));
        l.checkAndRecord(demoAuth, req);
        l.checkAndRecord(demoAuth, req);
        assertThatThrownBy(() -> l.checkAndRecord(demoAuth, req)).isInstanceOf(GuestSearchLimitException.class);

        // Regular customer from the same IP is unaffected
        var realAuth = UsernamePasswordAuthenticationToken.authenticated(
                "real_customer", null, AuthorityUtils.createAuthorityList("ROLE_CUSTOMER"));
        for (int i = 0; i < 10; i++) {
            l.checkAndRecord(realAuth, req);
        }
    }
}
