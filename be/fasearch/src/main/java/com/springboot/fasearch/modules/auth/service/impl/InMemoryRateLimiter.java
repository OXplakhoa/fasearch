package com.springboot.fasearch.modules.auth.service.impl;

import java.time.Clock;
import java.time.Duration;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

import org.springframework.stereotype.Component;

import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;

/**
 * Gioi han tan suat trong bo nho (single-instance).
 *
 * <p>Du cho cac endpoint email cong khai (forgot/reset/verify): chan spam ma
 * khong can ha tang ngoai. GHI CHU: state nam trong heap cua instance nay,
 * khi chay nhieu replica can thay bang Redis/DB.
 */
@Component
public class InMemoryRateLimiter {

    private final ConcurrentHashMap<String, Deque<Long>> buckets = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, Long> cooldowns = new ConcurrentHashMap<>();
    private final int maxKeys;
    private Clock clock = Clock.systemUTC();

    public InMemoryRateLimiter() {
        this(Clock.systemUTC(), MAX_KEYS);
    }

    InMemoryRateLimiter(Clock clock) {
        this(clock, MAX_KEYS);
    }

    InMemoryRateLimiter(Clock clock, int maxKeys) {
        this.clock = clock;
        this.maxKeys = Math.max(1, maxKeys);
    }

    void setClock(Clock clock) {
        this.clock = clock;
    }

    /** Gioi han mac dinh: so luot toi da moi gio. Vuot qua -> 429. */
    public void check(String key, int maxPerHour) {
        check(key, maxPerHour, Duration.ofHours(1));
    }

    void check(String key, int maxPerHour, Duration window) {
        long now = clock.millis();
        long cutoff = now - window.toMillis();
        if (!buckets.containsKey(key) && buckets.size() >= maxKeys) {
            ensureBucketCapacity(now);
        }
        Deque<Long> deque = buckets.computeIfAbsent(key, k -> new ArrayDeque<>());
        synchronized (deque) {
            while (!deque.isEmpty() && deque.peekFirst() <= cutoff) {
                deque.pollFirst();
            }
            if (deque.size() >= maxPerHour) {
                throw new AppException(ErrorCode.TOO_MANY_REQUESTS);
            }
            deque.addLast(now);
        }
    }

    /**
     * Kiem tra va giu thoi gian cho toi thieu giua 2 lan gui lai.
     * Tra ve 0 neu duoc phep (da ghi nhan moc moi), hoac so giay con lai (> 0) neu dang trong thoi gian cho.
     */
    public int tryAcquireCooldown(String key, Duration cooldown) {
        long windowMs = Math.max(0L, cooldown.toMillis());
        if (windowMs == 0L) {
            return 0;
        }
        long now = clock.millis();
        if (!cooldowns.containsKey(key) && cooldowns.size() >= maxKeys) {
            ensureCooldownCapacity(now);
        }
        AtomicInteger remaining = new AtomicInteger(0);
        cooldowns.compute(key, (k, expiresAt) -> {
            if (expiresAt != null && expiresAt > now) {
                long remMs = expiresAt - now;
                int sec = (int) Math.max(1L, Math.min(cooldown.toSeconds(), (remMs + 999L) / 1000L));
                remaining.set(sec);
                return expiresAt;
            }
            remaining.set(0);
            return now + windowMs;
        });
        return remaining.get();
    }

    /** True khi key da co tu {@code max} su kien trong cua so (khong ghi them su kien). */
    public boolean exceeded(String key, int max, Duration window) {
        Deque<Long> deque = buckets.get(key);
        if (deque == null) {
            return false;
        }
        long cutoff = clock.millis() - window.toMillis();
        synchronized (deque) {
            while (!deque.isEmpty() && deque.peekFirst() <= cutoff) {
                deque.pollFirst();
            }
            return deque.size() >= max;
        }
    }

    /** Ghi mot su kien (vd. dang nhap sai) cho key; giu toi da {@code cap} moc gan nhat. */
    public void record(String key, int cap) {
        long now = clock.millis();
        if (!buckets.containsKey(key) && buckets.size() >= maxKeys) {
            ensureBucketCapacity(now);
        }
        Deque<Long> deque = buckets.computeIfAbsent(key, k -> new ArrayDeque<>());
        synchronized (deque) {
            deque.addLast(now);
            while (deque.size() > cap) {
                deque.pollFirst();
            }
        }
    }

    public void clear(String key) {
        buckets.remove(key);
    }

    private static final int MAX_KEYS = 50_000;
    private static final long MAX_WINDOW_MS = Duration.ofHours(1).toMillis();

    private void ensureBucketCapacity(long now) {
        pruneEmpty(now);
        if (buckets.size() < maxKeys) {
            return;
        }
        int toEvict = buckets.size() - maxKeys + 1;
        java.util.List<java.util.Map.Entry<String, Long>> oldest = new java.util.ArrayList<>(buckets.size());
        for (java.util.Map.Entry<String, Deque<Long>> entry : buckets.entrySet()) {
            Deque<Long> d = entry.getValue();
            Long last;
            synchronized (d) {
                last = d.peekLast();
            }
            oldest.add(java.util.Map.entry(entry.getKey(), last == null ? Long.MIN_VALUE : last));
        }
        oldest.sort(java.util.Map.Entry.comparingByValue());
        for (int i = 0; i < Math.min(toEvict, oldest.size()); i++) {
            buckets.remove(oldest.get(i).getKey());
        }
    }

    private void ensureCooldownCapacity(long now) {
        cooldowns.entrySet().removeIf(e -> e.getValue() <= now);
        if (cooldowns.size() < maxKeys) {
            return;
        }
        int toEvict = cooldowns.size() - maxKeys + 1;
        java.util.List<java.util.Map.Entry<String, Long>> oldest = new java.util.ArrayList<>(cooldowns.entrySet());
        oldest.sort(java.util.Map.Entry.comparingByValue());
        for (int i = 0; i < Math.min(toEvict, oldest.size()); i++) {
            cooldowns.remove(oldest.get(i).getKey(), oldest.get(i).getValue());
        }
    }

    /** Bo cac key khong con moc nao trong 1 gio, tranh heap phinh khi bi do dinh danh ngau nhien. */
    private void pruneEmpty(long now) {
        long cutoff = now - MAX_WINDOW_MS;
        buckets.entrySet().removeIf(e -> {
            Deque<Long> d = e.getValue();
            synchronized (d) {
                Long last = d.peekLast();
                return last == null || last <= cutoff;
            }
        });
    }

    int bucketCount() {
        return buckets.size();
    }

    int cooldownCount() {
        return cooldowns.size();
    }

    /** Xoa het state (phuc vu test). */
    public void reset() {
        buckets.clear();
        cooldowns.clear();
    }
}
