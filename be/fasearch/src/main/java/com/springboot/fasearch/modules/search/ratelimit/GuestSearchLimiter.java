package com.springboot.fasearch.modules.search.ratelimit;

import java.time.Duration;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Iterator;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.LongSupplier;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Component;

import com.springboot.fasearch.security.SecurityUtils;

import jakarta.servlet.http.HttpServletRequest;

/**
 * Giới hạn tìm kiếm AI của khách (chưa đăng nhập) theo IP: mặc định 10/giờ và 30/ngày,
 * tìm bằng chữ/ảnh/kết hợp dùng chung một bộ đếm. Tài khoản demo bị giới hạn riêng theo IP
 * (mặc định 30/giờ và 100/ngày). Khách hàng đăng nhập thật không bị giới hạn.
 * State nằm trong heap của instance (demo một instance).
 */
@Component
public class GuestSearchLimiter {

    private static final int MAX_KEYS = 50_000;

    private final ConcurrentHashMap<String, Deque<Long>> buckets = new ConcurrentHashMap<>();
    private final int perHour;
    private final int perDay;
    private final int demoPerHour;
    private final int demoPerDay;
    private final LongSupplier clock;

    @Autowired
    public GuestSearchLimiter(
            @Value("${fasearch.search.guest-limit.per-hour:10}") int perHour,
            @Value("${fasearch.search.guest-limit.per-day:30}") int perDay,
            @Value("${fasearch.search.demo-limit.per-hour:30}") int demoPerHour,
            @Value("${fasearch.search.demo-limit.per-day:100}") int demoPerDay) {
        this(perHour, perDay, demoPerHour, demoPerDay, System::currentTimeMillis);
    }

    GuestSearchLimiter(int perHour, int perDay, LongSupplier clock) {
        this(perHour, perDay, 30, 100, clock);
    }

    GuestSearchLimiter(int perHour, int perDay, int demoPerHour, int demoPerDay, LongSupplier clock) {
        this.perHour = perHour;
        this.perDay = perDay;
        this.demoPerHour = demoPerHour;
        this.demoPerDay = demoPerDay;
        this.clock = clock;
    }

    /** Gọi trước mỗi lần tìm AI; khách bị chặn sẽ nhận 429 kèm Retry-After. */
    public void checkAndRecord(Authentication auth, HttpServletRequest request) {
        if (isSignedIn(auth)) {
            if (isDemoAuth(auth)) {
                checkAndRecord("demo:" + ClientIpResolver.resolve(request), demoPerHour, demoPerDay);
            }
            return;
        }
        checkAndRecord(ClientIpResolver.resolve(request), perHour, perDay);
    }

    void checkAndRecord(String key) {
        checkAndRecord(key, perHour, perDay);
    }

    private void checkAndRecord(String key, int hourLimit, int dayLimit) {
        long now = clock.getAsLong();
        long hourMs = Duration.ofHours(1).toMillis();
        long dayMs = Duration.ofDays(1).toMillis();
        if (buckets.size() > MAX_KEYS) {
            sweep(now - dayMs);
        }
        Deque<Long> deque = buckets.computeIfAbsent(key, k -> new ArrayDeque<>());
        synchronized (deque) {
            while (!deque.isEmpty() && deque.peekFirst() <= now - dayMs) {
                deque.pollFirst();
            }
            long wait = 0;
            if (deque.size() >= dayLimit) {
                wait = deque.peekFirst() + dayMs - now;
            }
            int inHour = 0;
            Long oldestInHour = null;
            for (Iterator<Long> it = deque.descendingIterator(); it.hasNext();) {
                long ts = it.next();
                if (ts <= now - hourMs) {
                    break;
                }
                inHour++;
                oldestInHour = ts;
            }
            if (inHour >= hourLimit && oldestInHour != null) {
                wait = Math.max(wait, oldestInHour + hourMs - now);
            }
            if (wait > 0) {
                throw new GuestSearchLimitException((wait + 999) / 1000);
            }
            deque.addLast(now);
        }
    }

    private void sweep(long cutoff) {
        buckets.entrySet().removeIf(e -> {
            synchronized (e.getValue()) {
                return e.getValue().isEmpty() || e.getValue().peekLast() <= cutoff;
            }
        });
    }

    static boolean isSignedIn(Authentication auth) {
        return auth != null && auth.isAuthenticated() && !(auth instanceof AnonymousAuthenticationToken);
    }

    static boolean isDemoAuth(Authentication auth) {
        return auth != null && auth.getAuthorities().stream()
                .anyMatch(a -> SecurityUtils.DEMO_AUTHORITY.equals(a.getAuthority()));
    }

    void reset() {
        buckets.clear();
    }
}
