package com.springboot.fasearch.modules.auth.service.impl;

import com.springboot.fasearch.common.util.LogMask;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.Executor;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import java.util.regex.Pattern;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import com.springboot.fasearch.client.BrevoMailClient;
import com.springboot.fasearch.client.EmailTemplates;
import com.springboot.fasearch.client.EmailTemplates.MailMessage;
import com.springboot.fasearch.common.enums.AccountStatus;
import com.springboot.fasearch.common.enums.EmailTokenPurpose;
import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.auth.dto.response.ForgotPasswordRes;
import com.springboot.fasearch.modules.auth.dto.response.VerifyPasswordOtpRes;
import com.springboot.fasearch.modules.auth.entity.Account;
import com.springboot.fasearch.modules.auth.entity.EmailToken;
import com.springboot.fasearch.modules.auth.entity.PasswordResetOtp;
import com.springboot.fasearch.modules.auth.repository.AccountRepository;
import com.springboot.fasearch.modules.auth.repository.EmailTokenRepository;
import com.springboot.fasearch.modules.auth.repository.PasswordResetOtpRepository;
import com.springboot.fasearch.modules.auth.service.interfaces.EmailTokenService;
import com.springboot.fasearch.modules.search.ratelimit.ClientIpResolver;

import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/**
 * Token email dung mot lan (SHA-256) va ma OTP 6 chu so (HMAC-SHA256 voi salt rieng).
 * Cac endpoint cong khai tra phan hoi giong nhau du email co ton tai hay khong.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class EmailTokenServiceImpl implements EmailTokenService {

    private static final SecureRandom RANDOM = new SecureRandom();
    private static final Pattern SIX_DIGITS = Pattern.compile("^\\d{6}$");
    private static final int MAX_OTP_ATTEMPTS = 5;
    private static final int MIN_PROD_PEPPER_LENGTH = 32;
    private static final String DEV_TEST_OTP_PEPPER = "fasearch-dev-test-otp-pepper-not-for-production";
    private static final List<EmailTokenPurpose> RESET_PURPOSES =
            List.of(EmailTokenPurpose.RESET_PASSWORD, EmailTokenPurpose.RESET_TICKET);

    private final AccountRepository accountRepository;
    private final EmailTokenRepository tokenRepository;
    private final PasswordResetOtpRepository otpRepository;
    private final PasswordEncoder passwordEncoder;
    private final BrevoMailClient mailClient;
    private final InMemoryRateLimiter rateLimiter;

    private final ThreadPoolExecutor defaultMailExecutor = createMailExecutor();
    private Executor mailExecutor = defaultMailExecutor;

    @Autowired(required = false)
    private Environment environment;

    @Value("${app.frontend-base-url:http://127.0.0.1:3202}")
    private String frontendBaseUrl = "http://127.0.0.1:3202";

    @Value("${email.verify-token-hours:24}")
    private long verifyTokenHours = 24;

    @Value("${email.reset-token-minutes:30}")
    private long resetTokenMinutes = 30;

    @Value("${email.reset-otp-minutes:10}")
    private long resetOtpMinutes = 10;

    @Value("${email.reset-ticket-minutes:10}")
    private long resetTicketMinutes = 10;

    @Value("${email.reset-otp-cooldown-seconds:60}")
    private long resetOtpCooldownSeconds = 60;

    /** Tran so email dat lai mat khau moi ngay (toan he thong) de spam phan tan khong dot het quota Brevo. */
    @Value("${auth.reset-mail.daily-cap:150}")
    private int resetMailDailyCap = 150;
    private final AtomicReference<LocalDate> resetMailDay = new AtomicReference<>();
    private final AtomicInteger resetMailCount = new AtomicInteger();

    @Value("${email.otp-pepper:}")
    private String otpPepper = "";

    private Clock clock;

    void setClock(Clock clock) {
        this.clock = clock;
    }

    void setMailExecutor(Executor mailExecutor) {
        this.mailExecutor = mailExecutor != null ? mailExecutor : defaultMailExecutor;
    }

    void setEnvironment(Environment environment) {
        this.environment = environment;
    }

    @PostConstruct
    void validateOtpPepper() {
        boolean isProd = environment != null && environment.acceptsProfiles(Profiles.of("prod", "production"));
        String configured = otpPepper == null ? "" : otpPepper.trim();
        if (isProd && configured.length() < MIN_PROD_PEPPER_LENGTH) {
            throw new IllegalStateException(
                    "email.otp-pepper (EMAIL_OTP_PEPPER) must be configured with at least 32 characters in prod profile");
        }
        if (!isProd && configured.isBlank()) {
            log.warn("email.otp-pepper is not configured; using non-production default pepper. Configure EMAIL_OTP_PEPPER in production.");
        }
    }

    @PreDestroy
    void shutdownMailExecutor() {
        defaultMailExecutor.shutdown();
    }

    private static ThreadPoolExecutor createMailExecutor() {
        AtomicInteger seq = new AtomicInteger(1);
        return new ThreadPoolExecutor(
                2,
                4,
                60L,
                TimeUnit.SECONDS,
                new ArrayBlockingQueue<>(256),
                r -> {
                    Thread t = new Thread(r, "reset-mail-" + seq.getAndIncrement());
                    t.setDaemon(true);
                    return t;
                },
                (r, ex) -> log.warn("Hang doi gui email dat lai mat khau da day; bo qua tac vu gui mail."));
    }

    /** Tra true neu con duoc gui trong ngay; khong nem loi de phan hoi van giong nhau. */
    synchronized boolean reserveResetMail() {
        LocalDate today = LocalDate.now(clock != null ? clock : Clock.systemDefaultZone());
        if (!today.equals(resetMailDay.get())) {
            resetMailDay.set(today);
            resetMailCount.set(0);
        }
        if (resetMailCount.get() >= resetMailDailyCap) {
            return false;
        }
        resetMailCount.incrementAndGet();
        return true;
    }

    @Override
    @Transactional
    public ForgotPasswordRes requestPasswordReset(String email) {
        String normalized = email == null ? "" : email.trim().toLowerCase();
        rateLimiter.check("pwd-forgot:email:" + normalized, 5);
        rateLimiter.check("pwd-forgot:ip:" + currentIp(), 20);
        int cooldown = Math.max(0, (int) resetOtpCooldownSeconds);
        int remaining = rateLimiter.tryAcquireCooldown("pwd-forgot:cd:" + normalized, Duration.ofSeconds(cooldown));
        // Lam phang thoi gian xu ly du email co ton tai hay khong.
        dummyHash();
        if (remaining > 0) {
            return new ForgotPasswordRes(remaining);
        }
        LocalDateTime now = currentNow();
        findEligibleAccount(normalized).ifPresent(account -> {
            Optional<PasswordResetOtp> activeOtp = otpRepository.findTopByAccountIdAndUsedAtIsNullOrderByIdDesc(account.getId());
            if (activeOtp.isPresent() && activeOtp.get().getCreatedAt() != null
                    && activeOtp.get().getCreatedAt().isAfter(now.minusSeconds(cooldown))) {
                return;
            }
            if (!reserveResetMail()) {
                log.warn("Da cham tran email dat lai mat khau trong ngay ({}); bo qua yeu cau emailHash={}",
                        resetMailDailyCap, emailHashPrefix(normalized));
                return;
            }
            tokenRepository.invalidateActivePurposes(account.getId(), RESET_PURPOSES);
            otpRepository.invalidateActive(account.getId(), now);
            String rawLink = createEmailToken(account, EmailTokenPurpose.RESET_PASSWORD, now);
            String rawCode = createPasswordResetOtp(account, now);
            String targetEmail = account.getEmail();
            String username = account.getUsername();
            String link = resetLink(rawLink);
            dispatchAfterCommit(() -> sendResetMail(targetEmail, username, rawCode, link));
        });
        return new ForgotPasswordRes(cooldown);
    }

    @Override
    @Transactional(noRollbackFor = AppException.class)
    public VerifyPasswordOtpRes verifyPasswordResetOtp(String email, String code) {
        String normalized = email == null ? "" : email.trim().toLowerCase();
        String trimmedCode = code == null ? "" : code.trim();
        rateLimiter.check("pwd-otp-verify:email:" + normalized, 15);
        rateLimiter.check("pwd-otp-verify:ip:" + currentIp(), 40);

        if (!SIX_DIGITS.matcher(trimmedCode).matches()) {
            dummyOtpHmac();
            throw new AppException(ErrorCode.PASSWORD_OTP_INVALID);
        }

        Account account = findEligibleAccount(normalized).orElse(null);
        if (account == null) {
            dummyOtpHmac();
            throw new AppException(ErrorCode.PASSWORD_OTP_INVALID);
        }

        PasswordResetOtp otp = otpRepository.findActiveUnexpiredForUpdate(account.getId()).orElse(null);
        if (otp == null) {
            otpRepository.expireStale(account.getId());
            dummyOtpHmac();
            throw new AppException(ErrorCode.PASSWORD_OTP_INVALID);
        }

        LocalDateTime now = currentNow();
        if (otp.getExpiresAt() == null || !otp.getExpiresAt().isAfter(now) || otp.getFailedAttempts() >= MAX_OTP_ATTEMPTS) {
            otp.setUsedAt(now);
            otpRepository.save(otp);
            dummyOtpHmac();
            throw new AppException(ErrorCode.PASSWORD_OTP_INVALID);
        }

        String expectedHash = otpHmacHex(otp.getCodeSalt(), account.getId(), trimmedCode);
        if (!constantTimeEquals(otp.getCodeHash(), expectedHash)) {
            int nextAttempts = otp.getFailedAttempts() + 1;
            otp.setFailedAttempts(nextAttempts);
            if (nextAttempts >= MAX_OTP_ATTEMPTS) {
                otp.setUsedAt(now);
            }
            otpRepository.save(otp);
            throw new AppException(ErrorCode.PASSWORD_OTP_INVALID);
        }

        otp.setUsedAt(now);
        otpRepository.save(otp);
        tokenRepository.invalidateActive(account.getId(), EmailTokenPurpose.RESET_TICKET);
        String resetTicket = createEmailToken(account, EmailTokenPurpose.RESET_TICKET, now);
        return new VerifyPasswordOtpRes(resetTicket, resetTicketMinutes * 60);
    }

    @Override
    @Transactional
    public void confirmPasswordReset(String token, String newPassword) {
        rateLimiter.check("pwd-reset:ip:" + currentIp(), 20);
        LocalDateTime now = currentNow();
        EmailToken emailToken = loadValidResetToken(token, now);
        Long accountId = emailToken.getAccount().getId();
        // Khoa Account truoc de tuan tu hoa reset dong thoi (cung ticket hoac ticket vs link).
        Account account = accountRepository.findByIdForUpdate(accountId)
                .orElseThrow(() -> new AppException(ErrorCode.EMAIL_TOKEN_INVALID));
        if (Boolean.TRUE.equals(account.getIsDemo())) {
            throw new AppException(ErrorCode.DEMO_READ_ONLY);
        }
        if (Boolean.TRUE.equals(account.getIsDeleted()) || account.getStatus() != AccountStatus.ACTIVE) {
            throw new AppException(ErrorCode.EMAIL_TOKEN_INVALID);
        }
        if (tokenRepository.consumeAtomically(emailToken.getId()) != 1) {
            throw new AppException(ErrorCode.EMAIL_TOKEN_INVALID);
        }
        account.setPassword(passwordEncoder.encode(newPassword));
        account.setTokenVersion(account.getTokenVersion() == null ? 1L : account.getTokenVersion() + 1);
        accountRepository.save(account);
        tokenRepository.invalidateActivePurposes(account.getId(), RESET_PURPOSES);
        otpRepository.invalidateActive(account.getId(), now);
        log.info("Dat lai mat khau qua email thanh cong: username={}", LogMask.identity(account.getUsername()));
        String targetEmail = account.getEmail();
        String username = account.getUsername();
        dispatchAfterCommit(() -> sendPasswordChangedNoticeSafe(targetEmail, username));
    }

    @Override
    @Transactional
    public void requestVerificationEmail(Long accountId) {
        rateLimiter.check("verify-req:account:" + accountId, 5);
        rateLimiter.check("verify-req:ip:" + currentIp(), 20);
        Account account = accountRepository.findById(accountId)
                .orElseThrow(() -> new AppException(ErrorCode.USER_NOT_FOUND));
        if (Boolean.TRUE.equals(account.getIsDemo())) {
            throw new AppException(ErrorCode.DEMO_READ_ONLY);
        }
        if (account.getEmail() == null || account.getEmail().isBlank()) {
            throw new AppException(ErrorCode.EMAIL_ADDRESS_MISSING);
        }
        if (account.getEmailVerifiedAt() != null) {
            return;
        }
        tokenRepository.invalidateActive(account.getId(), EmailTokenPurpose.VERIFY_EMAIL);
        LocalDateTime now = currentNow();
        String raw = createEmailToken(account, EmailTokenPurpose.VERIFY_EMAIL, now);
        sendVerifyMail(account, verifyLink(raw));
    }

    @Override
    @Transactional
    public void confirmVerification(String token) {
        rateLimiter.check("verify:ip:" + currentIp(), 20);
        LocalDateTime now = currentNow();
        EmailToken emailToken = loadValidToken(token, EmailTokenPurpose.VERIFY_EMAIL, now);
        Account account = accountRepository.findByIdForUpdate(emailToken.getAccount().getId())
                .orElseThrow(() -> new AppException(ErrorCode.EMAIL_TOKEN_INVALID));
        if (Boolean.TRUE.equals(account.getIsDemo())) {
            throw new AppException(ErrorCode.DEMO_READ_ONLY);
        }
        if (tokenRepository.consumeAtomically(emailToken.getId()) != 1) {
            throw new AppException(ErrorCode.EMAIL_TOKEN_INVALID);
        }
        if (account.getEmailVerifiedAt() == null) {
            account.setEmailVerifiedAt(now);
            accountRepository.save(account);
        }
        tokenRepository.invalidateActive(account.getId(), EmailTokenPurpose.VERIFY_EMAIL);
        log.info("Xac thuc email thanh cong: username={}", LogMask.identity(account.getUsername()));
    }

    @Override
    @Transactional
    public void sendPasswordChangedNotice(Long accountId) {
        Account account = accountRepository.findById(accountId)
                .orElseThrow(() -> new AppException(ErrorCode.USER_NOT_FOUND));
        if (Boolean.TRUE.equals(account.getIsDemo())) {
            throw new AppException(ErrorCode.DEMO_READ_ONLY);
        }
        if (account.getEmail() == null || account.getEmail().isBlank()) {
            return;
        }
        MailMessage mail = EmailTemplates.passwordChanged(account.getUsername());
        mailClient.send(account.getEmail(), account.getUsername(), mail.subject(), mail.htmlContent(), mail.textContent());
    }

    @Override
    @Transactional
    public String createEmailToken(Long accountId, EmailTokenPurpose purpose) {
        Account account = accountRepository.findById(accountId)
                .orElseThrow(() -> new AppException(ErrorCode.USER_NOT_FOUND));
        return createEmailToken(account, purpose, currentNow());
    }

    private String createEmailToken(Account account, EmailTokenPurpose purpose, LocalDateTime now) {
        long minutes = switch (purpose) {
            case RESET_PASSWORD -> resetTokenMinutes;
            case RESET_TICKET -> resetTicketMinutes;
            case VERIFY_EMAIL -> verifyTokenHours * 60;
        };
        String raw = randomToken();
        EmailToken emailToken = EmailToken.builder()
                .tokenHash(sha256Hex(raw))
                .purpose(purpose)
                .account(account)
                .email(account.getEmail())
                .expiresAt(now.plusMinutes(minutes))
                .createdAt(now)
                .requestIp(currentIp())
                .build();
        tokenRepository.save(emailToken);
        return raw;
    }

    private LocalDateTime currentNow() {
        if (clock != null) {
            return LocalDateTime.now(clock);
        }
        LocalDateTime dbNow = otpRepository.currentDbTime();
        return dbNow != null ? dbNow : LocalDateTime.now();
    }

    private Optional<Account> findEligibleAccount(String normalizedEmail) {
        if (normalizedEmail == null || normalizedEmail.isBlank()) {
            return Optional.empty();
        }
        List<Account> nonDeleted = accountRepository.findAllByNormalizedEmail(normalizedEmail).stream()
                .filter(a -> !Boolean.TRUE.equals(a.getIsDeleted()))
                .toList();
        if (nonDeleted.size() > 1) {
            log.warn("Ambiguous active accounts matched normalized email hash={}: count={}",
                    emailHashPrefix(normalizedEmail), nonDeleted.size());
            return Optional.empty();
        }
        if (nonDeleted.isEmpty()) {
            return Optional.empty();
        }
        return Optional.of(nonDeleted.get(0))
                .filter(a -> a.getStatus() == AccountStatus.ACTIVE)
                .filter(a -> !Boolean.TRUE.equals(a.getIsDemo()));
    }

    private String createPasswordResetOtp(Account account, LocalDateTime now) {
        String code = randomSixDigitCode();
        String salt = randomHex(16);
        String hash = otpHmacHex(salt, account.getId(), code);
        PasswordResetOtp otp = PasswordResetOtp.builder()
                .account(account)
                .email(account.getEmail())
                .codeSalt(salt)
                .codeHash(hash)
                .failedAttempts(0)
                .expiresAt(now.plusMinutes(resetOtpMinutes))
                .createdAt(now)
                .requestIp(currentIp())
                .build();
        otpRepository.save(otp);
        return code;
    }

    private EmailToken loadValidResetToken(String token, LocalDateTime now) {
        String hash = token == null ? "" : sha256Hex(token.trim());
        EmailToken emailToken = tokenRepository.findByTokenHashAndPurposeIn(hash, RESET_PURPOSES)
                .filter(t -> constantTimeEquals(t.getTokenHash(), hash))
                .orElseThrow(() -> new AppException(ErrorCode.EMAIL_TOKEN_INVALID));
        if (emailToken.getUsedAt() != null || emailToken.getExpiresAt() == null || !emailToken.getExpiresAt().isAfter(now)) {
            throw new AppException(ErrorCode.EMAIL_TOKEN_INVALID);
        }
        return emailToken;
    }

    private EmailToken loadValidToken(String token, EmailTokenPurpose purpose, LocalDateTime now) {
        String hash = token == null ? "" : sha256Hex(token.trim());
        EmailToken emailToken = tokenRepository.findByTokenHashAndPurpose(hash, purpose)
                .filter(t -> constantTimeEquals(t.getTokenHash(), hash))
                .orElseThrow(() -> new AppException(ErrorCode.EMAIL_TOKEN_INVALID));
        if (emailToken.getUsedAt() != null || emailToken.getExpiresAt() == null || !emailToken.getExpiresAt().isAfter(now)) {
            throw new AppException(ErrorCode.EMAIL_TOKEN_INVALID);
        }
        return emailToken;
    }

    private void dispatchAfterCommit(Runnable task) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    submitMailTask(task);
                }
            });
        } else {
            submitMailTask(task);
        }
    }

    private void submitMailTask(Runnable task) {
        try {
            mailExecutor.execute(task);
        } catch (Exception e) {
            log.warn("Khong the day tac vu gui email vao hang doi: {}", e.getMessage());
        }
    }

    private void sendResetMail(String targetEmail, String username, String code, String link) {
        if (targetEmail == null || targetEmail.isBlank()) {
            return;
        }
        try {
            MailMessage mail = EmailTemplates.resetPassword(username, code, link);
            mailClient.send(targetEmail, username, mail.subject(), mail.htmlContent(), mail.textContent());
        } catch (Exception e) {
            // Nguoi dung van nhan phan hoi thanh cong chung; log de van hanh gui lai.
            log.error("Gui email dat lai mat khau that bai (username={}): {}", LogMask.identity(username), e.getMessage());
        }
    }

    private void sendPasswordChangedNoticeSafe(String targetEmail, String username) {
        if (targetEmail == null || targetEmail.isBlank()) {
            return;
        }
        try {
            MailMessage mail = EmailTemplates.passwordChanged(username);
            mailClient.send(targetEmail, username, mail.subject(), mail.htmlContent(), mail.textContent());
        } catch (Exception e) {
            log.warn("Khong gui duoc thong bao doi mat khau cho username={}: {}", LogMask.identity(username), e.getMessage());
        }
    }

    private void sendVerifyMail(Account account, String link) {
        try {
            MailMessage mail = EmailTemplates.verifyEmail(account.getUsername(), link);
            mailClient.send(account.getEmail(), account.getUsername(),
                    mail.subject(), mail.htmlContent(), mail.textContent());
        } catch (Exception e) {
            log.error("Gui email xac thuc that bai (username={}): {}", LogMask.identity(account.getUsername()), e.getMessage());
        }
    }

    private String resetLink(String rawToken) {
        return base() + "/dat-lai-mat-khau?token=" + rawToken;
    }

    private String verifyLink(String rawToken) {
        return base() + "/xac-thuc-email?token=" + rawToken;
    }

    private String base() {
        return frontendBaseUrl.endsWith("/") ? frontendBaseUrl.substring(0, frontendBaseUrl.length() - 1) : frontendBaseUrl;
    }

    private static String randomToken() {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private static String randomSixDigitCode() {
        return String.format("%06d", RANDOM.nextInt(1_000_000));
    }

    private static String randomHex(int numBytes) {
        byte[] bytes = new byte[numBytes];
        RANDOM.nextBytes(bytes);
        return HexFormat.of().formatHex(bytes);
    }

    private String otpHmacHex(String salt, Long accountId, String code) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            String effectivePepper = (otpPepper == null || otpPepper.isBlank()) ? DEV_TEST_OTP_PEPPER : otpPepper;
            byte[] keyBytes = effectivePepper.getBytes(StandardCharsets.UTF_8);
            mac.init(new SecretKeySpec(keyBytes, "HmacSHA256"));
            String payload = salt + ":" + (accountId == null ? 0L : accountId) + ":" + code;
            return HexFormat.of().formatHex(mac.doFinal(payload.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) {
            throw new IllegalStateException("HmacSHA256 unavailable", e);
        }
    }

    private void dummyOtpHmac() {
        otpHmacHex("00000000000000000000000000000000", 0L, "000000");
    }

    static String emailHashPrefix(String normalizedEmail) {
        return sha256Hex(normalizedEmail == null ? "" : normalizedEmail).substring(0, 12);
    }

    static String sha256Hex(String raw) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hashed = digest.digest(raw.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hashed);
        } catch (Exception e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }

    private static void dummyHash() {
        sha256Hex(randomToken());
    }

    private static boolean constantTimeEquals(String a, String b) {
        return MessageDigest.isEqual(
                a.getBytes(StandardCharsets.UTF_8), b.getBytes(StandardCharsets.UTF_8));
    }

    static String currentIp() {
        try {
            ServletRequestAttributes attrs =
                    (ServletRequestAttributes) RequestContextHolder.getRequestAttributes();
            if (attrs != null) {
                HttpServletRequest request = attrs.getRequest();
                return ClientIpResolver.resolve(request);
            }
        } catch (Exception e) {
            log.debug("Khong lay duoc IP request: {}", e.getMessage());
        }
        return "unknown";
    }
}
