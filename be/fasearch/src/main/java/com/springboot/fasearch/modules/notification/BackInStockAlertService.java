package com.springboot.fasearch.modules.notification;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.Base64;
import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.Executor;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.Collectors;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import com.springboot.fasearch.client.BrevoMailClient;
import com.springboot.fasearch.client.EmailTemplates;
import com.springboot.fasearch.common.enums.AccountStatus;
import com.springboot.fasearch.common.enums.BackInStockAlertStatus;
import com.springboot.fasearch.common.enums.ProductStatus;
import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.auth.entity.Account;
import com.springboot.fasearch.modules.auth.repository.AccountRepository;
import com.springboot.fasearch.modules.auth.service.impl.InMemoryRateLimiter;
import com.springboot.fasearch.modules.inventory.entity.Inventory;
import com.springboot.fasearch.modules.inventory.repository.InventoryRepository;
import com.springboot.fasearch.modules.notification.dto.request.BackInStockAlertSubscribeReq;
import com.springboot.fasearch.modules.notification.dto.response.BackInStockAlertRes;
import com.springboot.fasearch.modules.product.entity.Product;
import com.springboot.fasearch.modules.product.entity.ProductVariant;
import com.springboot.fasearch.modules.product.repository.ProductVariantRepository;
import com.springboot.fasearch.modules.publish.entity.PublicationStatus;
import com.springboot.fasearch.modules.search.ratelimit.ClientIpResolver;
import com.springboot.fasearch.modules.system.service.RestoreMaintenance;
import com.springboot.fasearch.security.SecurityUtils;

import jakarta.annotation.PreDestroy;
import jakarta.servlet.http.HttpServletRequest;
import lombok.extern.slf4j.Slf4j;

@Slf4j
@Service
public class BackInStockAlertService {

    static final int ALERT_TTL_DAYS = 90;
    static final int GUEST_IP_LIMIT_PER_HOUR = 20;
    static final Duration CONFIRM_EMAIL_COOLDOWN = Duration.ofMinutes(10);
    private static final Set<String> SENTINEL_VALUES = Set.of(
            "", "default title", "default", "unknown", "n/a", "không xác định", "khong xac dinh");
    private static final SecureRandom RANDOM = new SecureRandom();

    private final BackInStockAlertRepository alertRepository;
    private final ProductVariantRepository variantRepository;
    private final InventoryRepository inventoryRepository;
    private final AccountRepository accountRepository;
    private final InMemoryRateLimiter rateLimiter;
    private final BrevoMailClient mailClient;
    private final RestoreMaintenance maintenance;
    private final boolean dryRun;
    private final String baseUrl;

    private final ThreadPoolExecutor defaultMailExecutor = createMailExecutor();
    private Executor mailExecutor = defaultMailExecutor;
    private Clock clock = Clock.systemUTC();

    @Autowired
    public BackInStockAlertService(
            BackInStockAlertRepository alertRepository,
            ProductVariantRepository variantRepository,
            InventoryRepository inventoryRepository,
            AccountRepository accountRepository,
            InMemoryRateLimiter rateLimiter,
            BrevoMailClient mailClient,
            RestoreMaintenance maintenance,
            @Value("${notifications.dry-run:true}") boolean dryRun,
            @Value("${app.frontend-base-url:http://127.0.0.1:3211}") String baseUrl) {
        this.alertRepository = alertRepository;
        this.variantRepository = variantRepository;
        this.inventoryRepository = inventoryRepository;
        this.accountRepository = accountRepository;
        this.rateLimiter = rateLimiter;
        this.mailClient = mailClient;
        this.maintenance = maintenance;
        this.dryRun = dryRun;
        this.baseUrl = baseUrl.replaceAll("/+$", "");
    }

    void setClock(Clock clock) {
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    void setMailExecutor(Executor mailExecutor) {
        this.mailExecutor = mailExecutor != null ? mailExecutor : defaultMailExecutor;
    }

    @PreDestroy
    void shutdownMailExecutor() {
        defaultMailExecutor.shutdown();
    }

    private static ThreadPoolExecutor createMailExecutor() {
        AtomicInteger seq = new AtomicInteger(1);
        return new ThreadPoolExecutor(
                1,
                3,
                60L,
                TimeUnit.SECONDS,
                new ArrayBlockingQueue<>(256),
                r -> {
                    Thread t = new Thread(r, "bis-mail-" + seq.getAndIncrement());
                    t.setDaemon(true);
                    return t;
                },
                (r, ex) -> log.warn("Hàng đợi gửi email xác nhận báo có hàng đã đầy; bỏ qua tác vụ gửi mail."));
    }

    @Transactional
    public BackInStockAlertRes subscribe(BackInStockAlertSubscribeReq req, HttpServletRequest request) {
        if (req == null || req.getSkuId() == null) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Không được để trống mã biến thể.");
        }
        var currentUser = SecurityUtils.getCurrentUsername();
        if (currentUser.isPresent()) {
            if (SecurityUtils.isDemoAccount()) {
                throw new AppException(ErrorCode.DEMO_READ_ONLY);
            }
            if (!SecurityUtils.hasRole("CUSTOMER")) {
                throw new AppException(ErrorCode.ACCESS_DENIED,
                        "Chức năng đăng ký báo có hàng chỉ dành cho khách hàng.");
            }
            Account account = loadActiveAccount(currentUser.get());
            if (account.getEmail() == null || account.getEmail().isBlank()) {
                throw new AppException(ErrorCode.EMAIL_ADDRESS_MISSING);
            }
            String email = normalizeEmail(account.getEmail());
            ProductVariant variant = requireOutOfStockVariant(req.getSkuId());
            return subscribeCustomer(account, variant, email);
        }

        String rawEmail = req.getEmail();
        if (rawEmail == null || rawEmail.isBlank()) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Vui lòng nhập địa chỉ email.");
        }
        String email = normalizeEmail(rawEmail);
        rateLimiter.check("bis-guest:ip:" + currentIp(request), GUEST_IP_LIMIT_PER_HOUR);
        ProductVariant variant = requireOutOfStockVariant(req.getSkuId());
        return subscribeGuest(variant, email);
    }

    private BackInStockAlertRes subscribeCustomer(Account account, ProductVariant variant, String email) {
        OffsetDateTime now = now();
        BackInStockAlert existing = alertRepository.findOpenForUpdate(variant.getId(), email).orElse(null);
        if (existing != null) {
            boolean changed = false;
            if (existing.getAccountId() == null) {
                existing.setAccountId(account.getId());
                changed = true;
            }
            if (existing.getStatus() == BackInStockAlertStatus.PENDING_CONFIRM) {
                existing.setStatus(BackInStockAlertStatus.ACTIVE);
                existing.setConfirmedAt(now);
                existing.setConfirmTokenHash(null);
                changed = true;
            }
            if (changed) {
                existing.setUpdatedAt(now);
                existing = alertRepository.save(existing);
            }
            return toRes(existing, variant, false, null);
        }

        BackInStockAlert alert = BackInStockAlert.builder()
                .skuId(variant.getId())
                .productId(variant.getProduct().getId())
                .accountId(account.getId())
                .email(email)
                .status(BackInStockAlertStatus.ACTIVE)
                .unsubscribeToken(newToken())
                .createdAt(now)
                .updatedAt(now)
                .confirmedAt(now)
                .expiresAt(now.plusDays(ALERT_TTL_DAYS))
                .build();
        alert = alertRepository.save(alert);
        return toRes(alert, variant, false, null);
    }

    private BackInStockAlertRes subscribeGuest(ProductVariant variant, String email) {
        OffsetDateTime now = now();
        BackInStockAlert existing = alertRepository.findOpenForUpdate(variant.getId(), email).orElse(null);
        if (existing != null) {
            if (existing.getStatus() == BackInStockAlertStatus.ACTIVE) {
                return toRes(existing, variant, false, null);
            }
            int remaining = checkOrAcquireConfirmCooldown(existing.getConfirmSentAt(), variant.getId(), email, now);
            if (remaining > 0) {
                return toRes(existing, variant, false, remaining);
            }
            String rawConfirm = newToken();
            existing.setConfirmTokenHash(sha256Hex(rawConfirm));
            existing.setConfirmSentAt(now);
            existing.setExpiresAt(now.plusDays(ALERT_TTL_DAYS));
            existing.setUpdatedAt(now);
            existing = alertRepository.save(existing);
            dispatchConfirmMailAfterCommit(existing, variant, rawConfirm);
            return toRes(existing, variant, true, null);
        }

        int remaining = checkOrAcquireConfirmCooldown(null, variant.getId(), email, now);
        if (remaining > 0) {
            throw new AppException(ErrorCode.TOO_MANY_REQUESTS);
        }
        String rawConfirm = newToken();
        BackInStockAlert alert = BackInStockAlert.builder()
                .skuId(variant.getId())
                .productId(variant.getProduct().getId())
                .accountId(null)
                .email(email)
                .status(BackInStockAlertStatus.PENDING_CONFIRM)
                .confirmTokenHash(sha256Hex(rawConfirm))
                .confirmSentAt(now)
                .unsubscribeToken(newToken())
                .createdAt(now)
                .updatedAt(now)
                .expiresAt(now.plusDays(ALERT_TTL_DAYS))
                .build();
        alert = alertRepository.save(alert);
        dispatchConfirmMailAfterCommit(alert, variant, rawConfirm);
        return toRes(alert, variant, true, null);
    }

    @Transactional
    public BackInStockAlertRes confirm(String rawToken) {
        String clean = rawToken == null ? "" : rawToken.trim();
        if (clean.isEmpty()) {
            throw new AppException(ErrorCode.EMAIL_TOKEN_INVALID);
        }
        BackInStockAlert alert = alertRepository.findPendingByConfirmHashForUpdate(sha256Hex(clean))
                .orElseThrow(() -> new AppException(ErrorCode.EMAIL_TOKEN_INVALID));
        OffsetDateTime now = now();
        if (!alert.getExpiresAt().isAfter(now)) {
            throw new AppException(ErrorCode.EMAIL_TOKEN_INVALID);
        }
        alert.setStatus(BackInStockAlertStatus.ACTIVE);
        alert.setConfirmedAt(now);
        alert.setConfirmTokenHash(null);
        alert.setUpdatedAt(now);
        alert = alertRepository.save(alert);
        ProductVariant variant = variantRepository.findById(alert.getSkuId()).orElse(null);
        return toRes(alert, variant, null, null);
    }

    @Transactional
    public BackInStockAlertRes unsubscribe(String rawToken) {
        String clean = rawToken == null ? "" : rawToken.trim();
        if (clean.isEmpty()) {
            throw new AppException(ErrorCode.EMAIL_TOKEN_INVALID);
        }
        BackInStockAlert alert = alertRepository.findByUnsubscribeTokenForUpdate(clean)
                .orElseThrow(() -> new AppException(ErrorCode.EMAIL_TOKEN_INVALID));
        OffsetDateTime now = now();
        if (alert.getStatus() == BackInStockAlertStatus.PENDING_CONFIRM
                || alert.getStatus() == BackInStockAlertStatus.ACTIVE) {
            alert.setStatus(BackInStockAlertStatus.CANCELLED);
            alert.setConfirmTokenHash(null);
            alert.setUpdatedAt(now);
            alert = alertRepository.save(alert);
        }
        ProductVariant variant = variantRepository.findById(alert.getSkuId()).orElse(null);
        return toRes(alert, variant, null, null);
    }

    @Transactional(readOnly = true)
    public List<BackInStockAlertRes> listMine(Long productId) {
        String username = SecurityUtils.getCurrentUsername()
                .orElseThrow(() -> new AppException(ErrorCode.UNAUTHENTICATED));
        if (SecurityUtils.isDemoAccount()) {
            return List.of();
        }
        Account account = loadActiveAccount(username);
        List<BackInStockAlert> alerts = alertRepository.findByAccountIdOrderByCreatedAtDesc(account.getId(), productId);
        if (alerts.isEmpty()) {
            return List.of();
        }
        List<Long> skuIds = alerts.stream().map(BackInStockAlert::getSkuId).distinct().toList();
        Map<Long, ProductVariant> variants = variantRepository.findExportRowsByIdIn(skuIds).stream()
                .collect(Collectors.toMap(ProductVariant::getId, v -> v));
        return alerts.stream()
                .map(alert -> toRes(alert, variants.get(alert.getSkuId()), null, null))
                .toList();
    }

    @Transactional
    public void cancelMine(Long alertId) {
        String username = SecurityUtils.getCurrentUsername()
                .orElseThrow(() -> new AppException(ErrorCode.UNAUTHENTICATED));
        if (SecurityUtils.isDemoAccount()) {
            throw new AppException(ErrorCode.DEMO_READ_ONLY);
        }
        Account account = loadActiveAccount(username);
        BackInStockAlert alert = alertRepository.findById(alertId)
                .filter(a -> account.getId().equals(a.getAccountId()))
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy đăng ký thông báo."));
        if (alert.getStatus() == BackInStockAlertStatus.PENDING_CONFIRM
                || alert.getStatus() == BackInStockAlertStatus.ACTIVE) {
            alert.setStatus(BackInStockAlertStatus.CANCELLED);
            alert.setConfirmTokenHash(null);
            alert.setUpdatedAt(now());
            alertRepository.save(alert);
        }
    }

    @Transactional(readOnly = true)
    public Map<Long, Long> activeAlertCountsBySkuIds(Collection<Long> skuIds) {
        if (skuIds == null || skuIds.isEmpty()) {
            return Collections.emptyMap();
        }
        Map<Long, Long> counts = new HashMap<>();
        for (Object[] row : alertRepository.countActiveBySkuIdIn(skuIds)) {
            counts.put(((Number) row[0]).longValue(), ((Number) row[1]).longValue());
        }
        return counts;
    }

    @Scheduled(
            fixedDelayString = "${back-in-stock.expiry-poll-ms:3600000}",
            initialDelayString = "${back-in-stock.expiry-initial-delay-ms:60000}")
    @Transactional
    public void runExpirySchedule() {
        try (var lease = maintenance.enter()) {
            if (lease != null) {
                int expired = alertRepository.expireOverdueAlerts();
                if (expired > 0) {
                    log.info("Expired {} overdue back-in-stock alerts", expired);
                }
            }
        } catch (RuntimeException e) {
            log.warn("Back-in-stock expiry job deferred ({})", e.getClass().getSimpleName());
        }
    }

    @Transactional
    public int expireOverdueAlerts() {
        return alertRepository.expireOverdueAlerts();
    }

    private ProductVariant requireOutOfStockVariant(Long skuId) {
        ProductVariant variant = variantRepository.findById(skuId)
                .orElseThrow(() -> new AppException(ErrorCode.VARIANT_NOT_FOUND));
        Product product = variant.getProduct();
        if (product == null
                || Boolean.TRUE.equals(product.getIsDeleted())
                || product.getPublicationStatus() != PublicationStatus.PUBLISHED
                || (product.getStatus() != ProductStatus.ACTIVE && product.getStatus() != ProductStatus.OUT_OF_STOCK)) {
            throw new AppException(ErrorCode.PRODUCT_NOT_FOUND);
        }
        int available = inventoryRepository.findByVariantId(skuId)
                .map(Inventory::getAvailableStock)
                .orElse(0);
        if (available > 0) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Biến thể này hiện đang còn hàng.");
        }
        return variant;
    }

    private Account loadActiveAccount(String username) {
        Account account = accountRepository.findByUsername(username)
                .orElseThrow(() -> new AppException(ErrorCode.UNAUTHENTICATED));
        if (Boolean.TRUE.equals(account.getIsDeleted()) || account.getStatus() != AccountStatus.ACTIVE) {
            throw new AppException(ErrorCode.UNAUTHENTICATED);
        }
        return account;
    }

    /**
     * Seconds left in the 10-minute per-(variant, email) confirmation cooldown, 0 when a confirmation may be sent.
     * Source of truth is the persisted send time; the in-memory limiter only guards concurrent first sends.
     */
    private int checkOrAcquireConfirmCooldown(OffsetDateTime lastSentAt, Long skuId, String email, OffsetDateTime now) {
        OffsetDateTime last = lastSentAt != null ? lastSentAt : alertRepository.findLatestConfirmSentAt(skuId, email);
        if (last != null) {
            Duration since = Duration.between(last, now);
            if (since.compareTo(CONFIRM_EMAIL_COOLDOWN) < 0) {
                long rem = Math.max(1L, CONFIRM_EMAIL_COOLDOWN.minus(since).toSeconds());
                return (int) Math.min(Integer.MAX_VALUE, rem);
            }
            return 0;
        }
        return rateLimiter.tryAcquireCooldown("bis-confirm:" + skuId + ":" + email, CONFIRM_EMAIL_COOLDOWN);
    }

    private void dispatchConfirmMailAfterCommit(BackInStockAlert alert, ProductVariant variant, String rawConfirmToken) {
        String email = alert.getEmail();
        Long alertId = alert.getId();
        Long skuId = alert.getSkuId();
        String productName = variant.getProduct().getProductName();
        String variantLabel = formatVariantLabel(variant.getColor(), variant.getSize());
        String confirmUrl = baseUrl + "/thong-bao-hang-ve/xac-nhan?token=" + rawConfirmToken;
        String unsubscribeUrl = baseUrl + "/thong-bao-hang-ve/huy?token=" + alert.getUnsubscribeToken();

        Runnable task = () -> mailExecutor.execute(() -> {
            if (dryRun) {
                log.info("[back-in-stock:dry-run] confirm alert={} sku={} (no external send)", alertId, skuId);
                return;
            }
            try {
                var msg = EmailTemplates.confirmBackInStockAlert(productName, variantLabel, confirmUrl, unsubscribeUrl);
                mailClient.send(email, email, msg.subject(), msg.htmlContent(), msg.textContent());
            } catch (RuntimeException e) {
                log.warn("Không gửi được email xác nhận báo có hàng alert={} ({})", alertId, e.getClass().getSimpleName());
            }
        });

        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    task.run();
                }
            });
        } else {
            task.run();
        }
    }

    private BackInStockAlertRes toRes(
            BackInStockAlert alert,
            ProductVariant variant,
            Boolean confirmationSent,
            Integer cooldownSecondsRemaining) {
        Product product = variant != null ? variant.getProduct() : null;
        BigDecimal price = null;
        if (product != null && product.getPrice() != null) {
            BigDecimal add = variant.getAdditionalPrice() != null ? variant.getAdditionalPrice() : BigDecimal.ZERO;
            price = product.getPrice().add(add);
        }
        return BackInStockAlertRes.builder()
                .id(alert.getId())
                .skuId(alert.getSkuId())
                .productId(alert.getProductId())
                .productName(product != null ? product.getProductName() : null)
                .color(variant != null ? cleanOption(variant.getColor()) : null)
                .size(variant != null ? cleanOption(variant.getSize()) : null)
                .price(price)
                .imageUrl(product != null ? product.getImageUrl() : null)
                .email(alert.getEmail())
                .status(alert.getStatus())
                .createdAt(alert.getCreatedAt())
                .confirmedAt(alert.getConfirmedAt())
                .notifiedAt(alert.getNotifiedAt())
                .expiresAt(alert.getExpiresAt())
                .confirmationSent(confirmationSent)
                .cooldownSecondsRemaining(cooldownSecondsRemaining)
                .build();
    }

    static String formatVariantLabel(String color, String size) {
        String c = cleanOption(color);
        String s = cleanOption(size);
        if (c != null && s != null) {
            return c + " · " + s;
        }
        return c != null ? c : (s != null ? s : "");
    }

    private static String cleanOption(String raw) {
        if (raw == null) {
            return null;
        }
        String trimmed = raw.trim();
        return SENTINEL_VALUES.contains(trimmed.toLowerCase(Locale.ROOT)) ? null : trimmed;
    }

    private OffsetDateTime now() {
        return OffsetDateTime.now(clock);
    }

    private static String normalizeEmail(String raw) {
        return raw.trim().toLowerCase(Locale.ROOT);
    }

    private static String newToken() {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    static String sha256Hex(String value) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(Objects.requireNonNull(value).getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static String currentIp(HttpServletRequest explicit) {
        if (explicit != null) {
            return ClientIpResolver.resolve(explicit);
        }
        if (RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attrs) {
            return ClientIpResolver.resolve(attrs.getRequest());
        }
        return "unknown";
    }
}
