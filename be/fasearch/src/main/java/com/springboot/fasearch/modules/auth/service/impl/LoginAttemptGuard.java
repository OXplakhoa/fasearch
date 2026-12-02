package com.springboot.fasearch.modules.auth.service.impl;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.util.HexFormat;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.search.ratelimit.ClientIpResolver;

/**
 * Gioi han dang nhap sai (trong bo nho, single-instance), dung chung cho khach va nhan vien.
 *
 * <p>Chi dem lan SAI. Theo IP client (cung logic tin cay header voi gioi han tim AI cho khach) va theo
 * dinh danh da chuan hoa (khong phu thuoc tai khoan co ton tai hay khong) -> 429 chung. Theo tai khoan da
 * phan giai -> tu choi nhu sai mat khau (401 chung), de 429 khong lo ra hai dinh danh cung mot tai khoan.
 * Dang nhap dung xoa bo dem cua dinh danh va tai khoan (khong xoa bo dem IP).
 */
@Component
public class LoginAttemptGuard {

    private final InMemoryRateLimiter limiter;
    private final Duration window;
    private final int maxPerIp;
    private final int maxPerIdentifier;
    private final int maxPerAccount;

    public LoginAttemptGuard(InMemoryRateLimiter limiter,
            @Value("${auth.login-limit.window-minutes:15}") long windowMinutes,
            @Value("${auth.login-limit.per-ip:30}") int maxPerIp,
            @Value("${auth.login-limit.per-identifier:5}") int maxPerIdentifier,
            @Value("${auth.login-limit.per-account:10}") int maxPerAccount) {
        this.limiter = limiter;
        this.window = Duration.ofMinutes(Math.max(1, windowMinutes));
        this.maxPerIp = Math.max(1, maxPerIp);
        this.maxPerIdentifier = Math.max(1, maxPerIdentifier);
        this.maxPerAccount = Math.max(1, maxPerAccount);
    }

    /** Truoc khi tra DB/so mat khau: 429 neu IP hoac dinh danh da qua nguong. */
    public void checkBeforeAttempt(String normalizedIdentifier) {
        checkBeforeAttempt(normalizedIdentifier, false);
    }

    public void checkBeforeAttempt(String normalizedIdentifier, boolean isDemo) {
        if (limiter.exceeded(ipKey(), maxPerIp, window)
                || (!isDemo && limiter.exceeded(identifierKey(normalizedIdentifier), maxPerIdentifier, window))) {
            throw new AppException(ErrorCode.TOO_MANY_REQUESTS);
        }
    }

    /** True khi tai khoan da phan giai bi do qua nguong; caller xu ly nhu sai mat khau. */
    public boolean accountBlocked(Long accountId) {
        return accountBlocked(accountId, false);
    }

    public boolean accountBlocked(Long accountId, boolean isDemo) {
        return !isDemo && accountId != null && limiter.exceeded(accountKey(accountId), maxPerAccount, window);
    }

    public void recordFailure(String normalizedIdentifier, Long accountId) {
        recordFailure(normalizedIdentifier, accountId, false);
    }

    public void recordFailure(String normalizedIdentifier, Long accountId, boolean isDemo) {
        limiter.record(ipKey(), maxPerIp);
        if (!isDemo) {
            limiter.record(identifierKey(normalizedIdentifier), maxPerIdentifier);
            if (accountId != null) {
                limiter.record(accountKey(accountId), maxPerAccount);
            }
        }
    }

    public void recordSuccess(String normalizedIdentifier, Long accountId) {
        recordSuccess(normalizedIdentifier, accountId, false);
    }

    public void recordSuccess(String normalizedIdentifier, Long accountId, boolean isDemo) {
        if (!isDemo) {
            limiter.clear(identifierKey(normalizedIdentifier));
            if (accountId != null) {
                limiter.clear(accountKey(accountId));
            }
        }
    }

    /**
     * Dang ky bao "da ton tai" cho ten dang nhap/email/SĐT (can cho UX), nen gioi han so lan do trung
     * theo IP de khong dung form dang ky do hang loat dinh danh dang nhap.
     */
    public void checkRegisterProbe() {
        if (limiter.exceeded(registerProbeKey(), maxPerIdentifier * 2, window)) {
            throw new AppException(ErrorCode.TOO_MANY_REQUESTS);
        }
    }

    public void recordRegisterProbe() {
        limiter.record(registerProbeKey(), maxPerIdentifier * 2);
    }

    private static String registerProbeKey() {
        return "register-dup:" + ipKey();
    }

    private static String ipKey() {
        String ip = "unknown";
        if (RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attrs) {
            ip = ClientIpResolver.resolve(attrs.getRequest());
        }
        return "login-fail:ip:" + ip;
    }

    private static String accountKey(Long accountId) {
        return "login-fail:account:" + accountId;
    }

    /** Bam SHA-256 de khoa co do dai co dinh va khong giu email/SĐT dang ro trong heap. */
    private static String identifierKey(String normalizedIdentifier) {
        String value = normalizedIdentifier == null ? "" : normalizedIdentifier;
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
            return "login-fail:id:" + HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is unavailable", e);
        }
    }
}
