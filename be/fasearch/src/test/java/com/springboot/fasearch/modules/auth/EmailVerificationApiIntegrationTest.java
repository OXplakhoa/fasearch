package com.springboot.fasearch.modules.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.springboot.fasearch.client.BrevoMailClient;
import com.springboot.fasearch.common.enums.AccountStatus;
import com.springboot.fasearch.common.enums.EmailTokenPurpose;
import com.springboot.fasearch.common.enums.RoleType;
import com.springboot.fasearch.modules.auth.entity.Account;
import com.springboot.fasearch.modules.auth.entity.EmailToken;
import com.springboot.fasearch.modules.auth.entity.PasswordResetOtp;
import com.springboot.fasearch.modules.auth.entity.Role;
import com.springboot.fasearch.modules.auth.repository.AccountRepository;
import com.springboot.fasearch.modules.auth.repository.EmailTokenRepository;
import com.springboot.fasearch.modules.auth.repository.PasswordResetOtpRepository;
import com.springboot.fasearch.modules.auth.repository.RoleRepository;
import com.springboot.fasearch.modules.auth.service.impl.EmailTokenServiceImpl;
import com.springboot.fasearch.modules.auth.service.impl.InMemoryRateLimiter;
import com.springboot.fasearch.modules.auth.service.interfaces.EmailTokenService;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;

/**
 * IT vong doi email (candidate-only, che do LOG — khong gui mail that):
 * forgot (hang so) -> otp/verify -> reset (chet phien cu) -> verify email -> rate/concurrency/expiry.
 *
 * <p>Chay qua {@code scripts/it-db/run-it.sh}: DB tach biet, bien
 * {@code PROMOTION_TEST_DB_*} (duoc script export san).
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class EmailVerificationApiIntegrationTest {

    @DynamicPropertySource
    static void datasource(DynamicPropertyRegistry registry) {
        String database = System.getenv("PROMOTION_TEST_DB_NAME");
        if (database == null || database.isBlank()) {
            throw new IllegalStateException("Set PROMOTION_TEST_DB_NAME to the isolated candidate database before running API tests");
        }
        registry.add("spring.datasource.url", () -> "jdbc:postgresql://"
                + env("PROMOTION_TEST_DB_HOST", "127.0.0.1") + ":"
                + env("PROMOTION_TEST_DB_PORT", "55440") + "/" + database);
        registry.add("spring.datasource.username", () -> env("PROMOTION_TEST_DB_USER", "fasearch"));
        registry.add("spring.datasource.password", () -> env("PROMOTION_TEST_DB_PASSWORD", ""));
    }

    private static String env(String key, String fallback) {
        String value = System.getenv(key);
        return value == null || value.isBlank() ? fallback : value;
    }

    @LocalServerPort private int port;
    private final ObjectMapper mapper = new ObjectMapper();
    private final HttpClient http = HttpClient.newHttpClient();

    @Autowired private AccountRepository accountRepository;
    @Autowired private RoleRepository roleRepository;
    @Autowired private PasswordResetOtpRepository otpRepository;
    @Autowired private EmailTokenRepository emailTokenRepository;
    @Autowired private EmailTokenService emailTokenService;
    @Autowired private InMemoryRateLimiter rateLimiter;
    @Autowired private JdbcTemplate jdbcTemplate;
    @Autowired private PasswordEncoder passwordEncoder;

    private String suffix;
    private Account account;
    private String oldPassword = "MatKhauCu123";

    @BeforeEach
    void setUp() {
        rateLimiter.reset();
        suffix = "mail" + Long.toString(System.nanoTime(), 36);
        Role customerRole = roleRepository.findByName(RoleType.CUSTOMER).orElseThrow();
        account = accountRepository.saveAndFlush(Account.builder()
                .username("mail-it-" + suffix)
                .password(passwordEncoder.encode(oldPassword))
                .email("mail-it-" + suffix + "@example.invalid")
                .role(customerRole)
                .status(AccountStatus.ACTIVE)
                .isDeleted(false)
                .build());
    }

    @Test
    void forgotPasswordRespondsIdenticallyForUnknownAndKnownEmail() throws Exception {
        Resp unknown = call("POST", "/api/v1/auth/password/forgot",
                "{\"email\":\"khong-ton-tai-" + suffix + "@example.invalid\"}", null);
        Resp known = call("POST", "/api/v1/auth/password/forgot",
                "{\"email\":\"" + account.getEmail() + "\"}", null);

        assertThat(unknown.status()).isEqualTo(200);
        assertThat(known.status()).isEqualTo(200);
        assertThat(json(unknown).get("success").asBoolean()).isTrue();
        assertThat(json(known).get("message").asText()).isEqualTo(json(unknown).get("message").asText());
        assertThat(json(known).get("result").get("cooldownSeconds").asInt())
                .isEqualTo(json(unknown).get("result").get("cooldownSeconds").asInt())
                .isEqualTo(60);
    }

    @Test
    void otpFlowHappyPathInvalidatesOldSessionAndTicketIsSingleUse() throws Exception {
        String loginToken = result(call("POST", "/api/v1/auth/login",
                "{\"username\":\"" + account.getUsername() + "\",\"password\":\"" + oldPassword + "\"}", null))
                .get("accessToken").asText();

        String code = requestOtpAndCaptureCode(account.getEmail());
        Resp verified = call("POST", "/api/v1/auth/password/otp/verify",
                "{\"email\":\"" + account.getEmail() + "\",\"code\":\"" + code + "\"}", null);
        assertThat(verified.status()).isEqualTo(200);
        String resetTicket = result(verified).get("resetTicket").asText();
        assertThat(resetTicket).isNotBlank();
        assertThat(result(verified).get("expiresInSeconds").asLong()).isEqualTo(600L);

        // OTP khong dung lai duoc lan thu hai.
        assertThat(call("POST", "/api/v1/auth/password/otp/verify",
                "{\"email\":\"" + account.getEmail() + "\",\"code\":\"" + code + "\"}", null).status()).isEqualTo(400);

        Resp reset = call("POST", "/api/v1/auth/password/reset",
                "{\"token\":\"" + resetTicket + "\",\"newPassword\":\"MatKhauOtpMoi999\"}", null);
        assertThat(reset.status()).isEqualTo(200);

        // Ticket dung mot lan.
        assertThat(call("POST", "/api/v1/auth/password/reset",
                "{\"token\":\"" + resetTicket + "\",\"newPassword\":\"MatKhauKhac888\"}", null).status()).isEqualTo(400);

        // Phien cu het hieu luc; mat khau moi dang nhap duoc.
        assertThat(call("GET", "/api/v1/auth/my-info", null, loginToken).status()).isEqualTo(401);
        assertThat(call("POST", "/api/v1/auth/login",
                "{\"username\":\"" + account.getUsername() + "\",\"password\":\"MatKhauOtpMoi999\"}", null).status())
                .isEqualTo(200);
    }

    @Test
    void otpFiveWrongAttemptsBurnCodeAndResponsesMatchUnknownEmail() throws Exception {
        String code = requestOtpAndCaptureCode(account.getEmail());
        String wrong = "000000".equals(code) ? "111111" : "000000";

        Resp unknownResp = call("POST", "/api/v1/auth/password/otp/verify",
                "{\"email\":\"unknown-" + suffix + "@example.invalid\",\"code\":\"" + wrong + "\"}", null);
        assertThat(unknownResp.status()).isEqualTo(400);

        for (int i = 0; i < 5; i++) {
            Resp wrongResp = call("POST", "/api/v1/auth/password/otp/verify",
                    "{\"email\":\"" + account.getEmail() + "\",\"code\":\"" + wrong + "\"}", null);
            assertThat(wrongResp.status()).isEqualTo(400);
            assertThat(json(wrongResp).path("code").asInt()).isEqualTo(json(unknownResp).path("code").asInt()).isEqualTo(400);
            assertThat(json(wrongResp).path("errorCode").asText()).isEqualTo("PASSWORD_OTP_INVALID");
            assertThat(json(wrongResp).path("message").asText()).isEqualTo(json(unknownResp).path("message").asText());
        }

        // Sau 5 lan sai, nhap ma dung cung bi tu choi voi cung loi chung.
        Resp burnedResp = call("POST", "/api/v1/auth/password/otp/verify",
                "{\"email\":\"" + account.getEmail() + "\",\"code\":\"" + code + "\"}", null);
        assertThat(burnedResp.status()).isEqualTo(400);
        assertThat(json(burnedResp).path("code").asInt()).isEqualTo(400);
        assertThat(json(burnedResp).path("message").asText())
                .isEqualTo("Mã xác nhận không đúng hoặc đã hết hạn.")
                .isEqualTo(json(unknownResp).path("message").asText());
    }

    @Test
    void parallelWrongGuessesNeverExceedFiveAttempts() throws Exception {
        String code = requestOtpAndCaptureCode(account.getEmail());
        Long otpId = otpRepository.findTopByAccountIdAndUsedAtIsNullOrderByIdDesc(account.getId()).orElseThrow().getId();
        String wrong = "000000".equals(code) ? "111111" : "000000";
        String body = "{\"email\":\"" + account.getEmail() + "\",\"code\":\"" + wrong + "\"}";
        ExecutorService pool = Executors.newFixedThreadPool(8);
        try {
            CountDownLatch ready = new CountDownLatch(8);
            CountDownLatch go = new CountDownLatch(1);
            List<Future<Resp>> futures = new ArrayList<>();
            for (int i = 0; i < 8; i++) {
                futures.add(pool.submit(() -> {
                    ready.countDown();
                    go.await();
                    return call("POST", "/api/v1/auth/password/otp/verify", body, null);
                }));
            }
            ready.await();
            go.countDown();
            for (Future<Resp> future : futures) {
                assertThat(future.get().status()).isEqualTo(400);
            }
        } finally {
            pool.shutdownNow();
        }
        // Khoa dong (FOR UPDATE) giu bo dem dung = 5 va ma da bi dot.
        PasswordResetOtp stored = otpRepository.findById(otpId).orElseThrow();
        assertThat(stored.getFailedAttempts()).isEqualTo(5);
        assertThat(stored.getUsedAt()).isNotNull();
        assertThat(otpRepository.findTopByAccountIdAndUsedAtIsNullOrderByIdDesc(account.getId())).isEmpty();
        assertThat(call("POST", "/api/v1/auth/password/otp/verify",
                "{\"email\":\"" + account.getEmail() + "\",\"code\":\"" + code + "\"}", null).status()).isEqualTo(400);
    }

    @Test
    void parallelConfirmPasswordResetAllowsOnlyOneSuccess() throws Exception {
        String code = requestOtpAndCaptureCode(account.getEmail());
        Resp verified = call("POST", "/api/v1/auth/password/otp/verify",
                "{\"email\":\"" + account.getEmail() + "\",\"code\":\"" + code + "\"}", null);
        assertThat(verified.status()).isEqualTo(200);
        String resetTicket = result(verified).get("resetTicket").asText();

        String body = "{\"token\":\"" + resetTicket + "\",\"newPassword\":\"MatKhauDongThoi1\"}";
        ExecutorService pool = Executors.newFixedThreadPool(6);
        List<Integer> statuses = new ArrayList<>();
        try {
            CountDownLatch ready = new CountDownLatch(6);
            CountDownLatch go = new CountDownLatch(1);
            List<Future<Resp>> futures = new ArrayList<>();
            for (int i = 0; i < 6; i++) {
                futures.add(pool.submit(() -> {
                    ready.countDown();
                    go.await();
                    return call("POST", "/api/v1/auth/password/reset", body, null);
                }));
            }
            ready.await();
            go.countDown();
            for (Future<Resp> future : futures) {
                statuses.add(future.get().status());
            }
        } finally {
            pool.shutdownNow();
        }
        assertThat(statuses.stream().filter(s -> s == 200).count()).isEqualTo(1);
        assertThat(statuses.stream().filter(s -> s == 400).count()).isEqualTo(5);
    }

    @Test
    void parallelTicketAndFallbackLinkResetAllowsOnlyOneSuccess() throws Exception {
        CapturedMail mail = requestForgotAndCaptureMail(account.getEmail());
        Resp verified = call("POST", "/api/v1/auth/password/otp/verify",
                "{\"email\":\"" + account.getEmail() + "\",\"code\":\"" + mail.code() + "\"}", null);
        assertThat(verified.status()).isEqualTo(200);
        String resetTicket = result(verified).get("resetTicket").asText();

        ExecutorService pool = Executors.newFixedThreadPool(2);
        List<Integer> statuses = new ArrayList<>();
        try {
            CountDownLatch ready = new CountDownLatch(2);
            CountDownLatch go = new CountDownLatch(1);
            Future<Resp> ticketFuture = pool.submit(() -> {
                ready.countDown();
                go.await();
                return call("POST", "/api/v1/auth/password/reset",
                        "{\"token\":\"" + resetTicket + "\",\"newPassword\":\"MatKhauTicket123\"}", null);
            });
            Future<Resp> linkFuture = pool.submit(() -> {
                ready.countDown();
                go.await();
                return call("POST", "/api/v1/auth/password/reset",
                        "{\"token\":\"" + mail.linkToken() + "\",\"newPassword\":\"MatKhauLink123\"}", null);
            });
            ready.await();
            go.countDown();
            statuses.add(ticketFuture.get().status());
            statuses.add(linkFuture.get().status());
        } finally {
            pool.shutdownNow();
        }
        assertThat(statuses.stream().filter(s -> s == 200).count()).isEqualTo(1);
        assertThat(statuses.stream().filter(s -> s == 400).count()).isEqualTo(1);
    }

    @Test
    void exactBoundaryExpiryInDbRejectsOtpAndTicketAtTtlInstant() throws Exception {
        String code = requestOtpAndCaptureCode(account.getEmail());
        PasswordResetOtp activeOtp = otpRepository.findTopByAccountIdAndUsedAtIsNullOrderByIdDesc(account.getId()).orElseThrow();
        // Set het_han = LOCALTIMESTAMP -> strictly expired at exact boundary (het_han > LOCALTIMESTAMP is false)
        jdbcTemplate.update("UPDATE password_reset_otp SET het_han = LOCALTIMESTAMP WHERE ma_otp = ?", activeOtp.getId());

        Resp expiredOtp = call("POST", "/api/v1/auth/password/otp/verify",
                "{\"email\":\"" + account.getEmail() + "\",\"code\":\"" + code + "\"}", null);
        assertThat(expiredOtp.status()).isEqualTo(400);
        assertThat(json(expiredOtp).path("message").asText()).isEqualTo("Mã xác nhận không đúng hoặc đã hết hạn.");

        String freshTicket = emailTokenService.createEmailToken(account.getId(), EmailTokenPurpose.RESET_TICKET);
        jdbcTemplate.update("UPDATE email_token SET het_han = LOCALTIMESTAMP WHERE ma_tk = ? AND muc_dich = 'RESET_TICKET' AND da_dung IS NULL",
                account.getId());

        Resp expiredTicket = call("POST", "/api/v1/auth/password/reset",
                "{\"token\":\"" + freshTicket + "\",\"newPassword\":\"MatKhauHetHan1\"}", null);
        assertThat(expiredTicket.status()).isEqualTo(400);
    }

    @Test
    void resetTicketRejectedByEmailVerifyAndAsBearerJwt() throws Exception {
        String code = requestOtpAndCaptureCode(account.getEmail());
        Resp verified = call("POST", "/api/v1/auth/password/otp/verify",
                "{\"email\":\"" + account.getEmail() + "\",\"code\":\"" + code + "\"}", null);
        String resetTicket = result(verified).get("resetTicket").asText();

        assertThat(call("POST", "/api/v1/auth/email/verify", "{\"token\":\"" + resetTicket + "\"}", null).status())
                .isEqualTo(400);
        assertThat(call("GET", "/api/v1/auth/my-info", null, resetTicket).status())
                .isEqualTo(401);
    }

    @Test
    void newForgotAfterCooldownInvalidatesEarlierOtpTicketAndLink() throws Exception {
        CapturedMail first = requestForgotAndCaptureMail(account.getEmail());
        Resp verifiedFirst = call("POST", "/api/v1/auth/password/otp/verify",
                "{\"email\":\"" + account.getEmail() + "\",\"code\":\"" + first.code() + "\"}", null);
        assertThat(verifiedFirst.status()).isEqualTo(200);
        String firstTicket = result(verifiedFirst).get("resetTicket").asText();

        // Vuot qua cooldown 60s de gui yeu cau moi
        rateLimiter.reset();
        jdbcTemplate.update("UPDATE password_reset_otp SET ngay_tao = ngay_tao - INTERVAL '2 minutes' WHERE ma_tk = ?", account.getId());

        CapturedMail second = requestForgotAndCaptureMail(account.getEmail());
        // Ticket cu va link cu deu bi vo hieu hoa
        assertThat(call("POST", "/api/v1/auth/password/reset",
                "{\"token\":\"" + firstTicket + "\",\"newPassword\":\"MatKhauCuTicket1\"}", null).status()).isEqualTo(400);
        assertThat(call("POST", "/api/v1/auth/password/reset",
                "{\"token\":\"" + first.linkToken() + "\",\"newPassword\":\"MatKhauCuLink1\"}", null).status()).isEqualTo(400);

        // OTP moi hoat dong binh thuong
        assertThat(call("POST", "/api/v1/auth/password/otp/verify",
                "{\"email\":\"" + account.getEmail() + "\",\"code\":\"" + second.code() + "\"}", null).status()).isEqualTo(200);

        // Yeu cau moi nua cung vo hieu hoa luon OTP chua xac nhan va link thu 2
        rateLimiter.reset();
        jdbcTemplate.update("UPDATE password_reset_otp SET ngay_tao = ngay_tao - INTERVAL '2 minutes' WHERE ma_tk = ?", account.getId());
        CapturedMail third = requestForgotAndCaptureMail(account.getEmail());
        assertThat(call("POST", "/api/v1/auth/password/otp/verify",
                "{\"email\":\"" + account.getEmail() + "\",\"code\":\"" + second.code() + "\"}", null).status()).isEqualTo(400);
        assertThat(call("POST", "/api/v1/auth/password/reset",
                "{\"token\":\"" + second.linkToken() + "\",\"newPassword\":\"MatKhauLink2\"}", null).status()).isEqualTo(400);
        assertThat(call("POST", "/api/v1/auth/password/otp/verify",
                "{\"email\":\"" + account.getEmail() + "\",\"code\":\"" + third.code() + "\"}", null).status()).isEqualTo(200);
    }

    @Test
    void successfulOtpResetInvalidatesFallbackLinkAndSendsPasswordChangedNotice() throws Exception {
        CapturedMail mail = requestForgotAndCaptureMail(account.getEmail());
        Resp verified = call("POST", "/api/v1/auth/password/otp/verify",
                "{\"email\":\"" + account.getEmail() + "\",\"code\":\"" + mail.code() + "\"}", null);
        String resetTicket = result(verified).get("resetTicket").asText();

        Logger mailLogger = (Logger) LoggerFactory.getLogger(BrevoMailClient.class);
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        mailLogger.addAppender(appender);
        try {
            Resp reset = call("POST", "/api/v1/auth/password/reset",
                    "{\"token\":\"" + resetTicket + "\",\"newPassword\":\"MatKhauMoiNotice1\"}", null);
            assertThat(reset.status()).isEqualTo(200);

            // Fallback link khong con hieu luc sau khi da reset bang OTP
            assertThat(call("POST", "/api/v1/auth/password/reset",
                    "{\"token\":\"" + mail.linkToken() + "\",\"newPassword\":\"MatKhauKhacNotice2\"}", null).status())
                    .isEqualTo(400);

            // Email thong bao doi mat khau duoc gui bat dong bo sau commit
            awaitLogCount(appender, 1, Duration.ofSeconds(3));
            assertThat(appender.list.get(0).getFormattedMessage())
                    .contains("Mật khẩu FaSearch vừa được thay đổi");
        } finally {
            mailLogger.detachAppender(appender);
        }
    }

    @Test
    void lockedInactiveUnverifiedAndDemoAccountsRespondIdentically() throws Exception {
        Role customerRole = roleRepository.findByName(RoleType.CUSTOMER).orElseThrow();
        Account locked = accountRepository.saveAndFlush(Account.builder()
                .username("locked-" + suffix).password(passwordEncoder.encode(oldPassword))
                .email("locked-" + suffix + "@example.invalid").role(customerRole)
                .status(AccountStatus.LOCKED).isDeleted(false).isDemo(false).build());
        Account inactive = accountRepository.saveAndFlush(Account.builder()
                .username("inactive-" + suffix).password(passwordEncoder.encode(oldPassword))
                .email("inactive-" + suffix + "@example.invalid").role(customerRole)
                .status(AccountStatus.INACTIVE).isDeleted(false).isDemo(false).build());
        Account unverified = accountRepository.saveAndFlush(Account.builder()
                .username("unver-" + suffix).password(passwordEncoder.encode(oldPassword))
                .email("unver-" + suffix + "@example.invalid").role(customerRole)
                .status(AccountStatus.ACTIVE).emailVerifiedAt(null).isDeleted(false).isDemo(false).build());
        Account demo = accountRepository.saveAndFlush(Account.builder()
                .username("demo-" + suffix).password(passwordEncoder.encode(oldPassword))
                .email("demo-" + suffix + "@example.invalid").role(customerRole)
                .status(AccountStatus.ACTIVE).isDeleted(false).isDemo(true).build());

        Logger mailLogger = (Logger) LoggerFactory.getLogger(BrevoMailClient.class);
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        mailLogger.addAppender(appender);
        try {
            Resp baselineForgot = call("POST", "/api/v1/auth/password/forgot",
                    "{\"email\":\"missing-" + suffix + "@example.invalid\"}", null);
            Resp baselineVerify = call("POST", "/api/v1/auth/password/otp/verify",
                    "{\"email\":\"missing-" + suffix + "@example.invalid\",\"code\":\"123456\"}", null);

            for (Account candidate : List.of(locked, inactive, demo)) {
                Resp forgot = call("POST", "/api/v1/auth/password/forgot",
                        "{\"email\":\"" + candidate.getEmail() + "\"}", null);
                assertThat(forgot.status()).isEqualTo(200);
                assertThat(json(forgot).path("message").asText()).isEqualTo(json(baselineForgot).path("message").asText());
                assertThat(json(forgot).path("result").path("cooldownSeconds").asInt()).isEqualTo(60);

                Resp verify = call("POST", "/api/v1/auth/password/otp/verify",
                        "{\"email\":\"" + candidate.getEmail() + "\",\"code\":\"123456\"}", null);
                assertThat(verify.status()).isEqualTo(400);
                assertThat(json(verify).path("code").asInt()).isEqualTo(400);
                assertThat(json(verify).path("errorCode").asText()).isEqualTo("PASSWORD_OTP_INVALID");
                assertThat(json(verify).path("message").asText()).isEqualTo(json(baselineVerify).path("message").asText());
            }
            // Khong gui email nao cho missing/locked/inactive/demo
            Thread.sleep(200);
            assertThat(appender.list).isEmpty();

            // Tai khoan chua xac minh email van co the forgot voi cung phan hoi dong nhat
            Resp unverForgot = call("POST", "/api/v1/auth/password/forgot",
                    "{\"email\":\"" + unverified.getEmail() + "\"}", null);
            assertThat(unverForgot.status()).isEqualTo(200);
            assertThat(json(unverForgot).path("message").asText()).isEqualTo(json(baselineForgot).path("message").asText());
            assertThat(json(unverForgot).path("result").path("cooldownSeconds").asInt()).isEqualTo(60);
            awaitLogCount(appender, 1, Duration.ofSeconds(3));
        } finally {
            mailLogger.detachAppender(appender);
        }
    }

    @Test
    void immediateResendWithinCooldownKeepsExistingOtpAndSkipsSecondEmail() throws Exception {
        Logger mailLogger = (Logger) LoggerFactory.getLogger(BrevoMailClient.class);
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        mailLogger.addAppender(appender);
        try {
            Resp first = call("POST", "/api/v1/auth/password/forgot",
                    "{\"email\":\"" + account.getEmail() + "\"}", null);
            assertThat(first.status()).isEqualTo(200);
            awaitLogCount(appender, 1, Duration.ofSeconds(3));
            int firstCount = appender.list.size();
            assertThat(firstCount).isEqualTo(1);
            String code = extractOtpFromLog(appender.list.get(0).getFormattedMessage());

            Resp second = call("POST", "/api/v1/auth/password/forgot",
                    "{\"email\":\"" + account.getEmail() + "\"}", null);
            assertThat(second.status()).isEqualTo(200);
            assertThat(json(second).get("result").get("cooldownSeconds").asInt()).isBetween(1, 60);
            Thread.sleep(150);
            assertThat(appender.list.size()).isEqualTo(firstCount);

            // Ma dau van dung duoc.
            assertThat(call("POST", "/api/v1/auth/password/otp/verify",
                    "{\"email\":\"" + account.getEmail() + "\",\"code\":\"" + code + "\"}", null).status())
                    .isEqualTo(200);
        } finally {
            mailLogger.detachAppender(appender);
        }
    }

    @Test
    void rateLimitCapsEnforcedOnForgotAndVerify() throws Exception {
        // 1. 6th forgot request for an existing account in 1 hour returns 429 and sends 0 additional email
        Logger mailLogger = (Logger) LoggerFactory.getLogger(BrevoMailClient.class);
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        mailLogger.addAppender(appender);
        try {
            for (int i = 0; i < 5; i++) {
                assertThat(call("POST", "/api/v1/auth/password/forgot",
                        "{\"email\":\"" + account.getEmail() + "\"}", null).status()).isEqualTo(200);
            }
            awaitLogCount(appender, 1, Duration.ofSeconds(3));
            int sentBeforeSixth = appender.list.size();
            assertThat(call("POST", "/api/v1/auth/password/forgot",
                    "{\"email\":\"" + account.getEmail() + "\"}", null).status()).isEqualTo(429);
            Thread.sleep(150);
            assertThat(appender.list.size()).isEqualTo(sentBeforeSixth);
        } finally {
            mailLogger.detachAppender(appender);
        }

        // 2. Per-IP forgot cap (20/h) across distinct emails -> 21st returns 429
        rateLimiter.reset();
        for (int i = 0; i < 20; i++) {
            assertThat(call("POST", "/api/v1/auth/password/forgot",
                    "{\"email\":\"ip-cap-" + i + "-" + suffix + "@example.invalid\"}", null).status()).isEqualTo(200);
        }
        assertThat(call("POST", "/api/v1/auth/password/forgot",
                "{\"email\":\"ip-cap-20-" + suffix + "@example.invalid\"}", null).status()).isEqualTo(429);

        // 3. Per-email verify cap (15/h) -> 16th returns 429
        rateLimiter.reset();
        for (int i = 0; i < 15; i++) {
            assertThat(call("POST", "/api/v1/auth/password/otp/verify",
                    "{\"email\":\"" + account.getEmail() + "\",\"code\":\"123456\"}", null).status()).isEqualTo(400);
        }
        assertThat(call("POST", "/api/v1/auth/password/otp/verify",
                "{\"email\":\"" + account.getEmail() + "\",\"code\":\"123456\"}", null).status()).isEqualTo(429);

        // 4. Per-IP verify cap (40/h) across distinct emails -> 41st returns 429
        rateLimiter.reset();
        for (int i = 0; i < 40; i++) {
            assertThat(call("POST", "/api/v1/auth/password/otp/verify",
                    "{\"email\":\"v-ip-" + i + "-" + suffix + "@example.invalid\",\"code\":\"123456\"}", null).status()).isEqualTo(400);
        }
        assertThat(call("POST", "/api/v1/auth/password/otp/verify",
                "{\"email\":\"v-ip-40-" + suffix + "@example.invalid\",\"code\":\"123456\"}", null).status()).isEqualTo(429);
    }

    private record CapturedMail(String code, String linkToken) {
    }

    private String requestOtpAndCaptureCode(String email) throws InterruptedException {
        return requestForgotAndCaptureMail(email).code();
    }

    private CapturedMail requestForgotAndCaptureMail(String email) throws InterruptedException {
        Logger mailLogger = (Logger) LoggerFactory.getLogger(BrevoMailClient.class);
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        mailLogger.addAppender(appender);
        try {
            Resp resp = call("POST", "/api/v1/auth/password/forgot", "{\"email\":\"" + email + "\"}", null);
            assertThat(resp.status()).isEqualTo(200);
            awaitLogCount(appender, 1, Duration.ofSeconds(3));
            String msg = appender.list.get(appender.list.size() - 1).getFormattedMessage();
            return new CapturedMail(extractOtpFromLog(msg), extractLinkTokenFromLog(msg));
        } finally {
            mailLogger.detachAppender(appender);
        }
    }

    private static void awaitLogCount(ListAppender<ILoggingEvent> appender, int minCount, Duration timeout)
            throws InterruptedException {
        long deadline = System.nanoTime() + timeout.toNanos();
        while (appender.list.size() < minCount && System.nanoTime() < deadline) {
            Thread.sleep(20);
        }
        assertThat(appender.list.size()).as("expected at least %d async mail log(s)", minCount)
                .isGreaterThanOrEqualTo(minCount);
    }

    private static String extractOtpFromLog(String msg) {
        Matcher m = Pattern.compile("Mã đặt lại mật khẩu FaSearch: (\\d{6})").matcher(msg);
        assertThat(m.find()).as("log=%s", msg).isTrue();
        return m.group(1);
    }

    private static String extractLinkTokenFromLog(String msg) {
        Matcher m = Pattern.compile("/dat-lai-mat-khau\\?token=([A-Za-z0-9_-]+)").matcher(msg);
        assertThat(m.find()).as("log=%s", msg).isTrue();
        return m.group(1);
    }

    @Test
    void registerReportsUnverifiedThenVerifyFlipsBanner() throws Exception {
        String username = "mail-reg-" + suffix;
        String email = "mail-reg-" + suffix + "@example.invalid";
        Resp registered = call("POST", "/api/v1/auth/register", """
                {"username":"%s","password":"MatKhau123","email":"%s",
                 "firstName":"Kiem","lastName":"Thu","phoneNumber":"09%08d","gender":"MALE"}
                """.formatted(username, email, Math.floorMod(System.nanoTime(), 100_000_000L)), null);

        assertThat(registered.status()).isEqualTo(201);
        assertThat(result(registered).get("emailVerified").asBoolean()).isFalse();

        String loginToken = result(call("POST", "/api/v1/auth/login",
                "{\"username\":\"" + username + "\",\"password\":\"MatKhau123\"}", null))
                .get("accessToken").asText();
        assertThat(json(call("GET", "/api/v1/auth/my-info", null, loginToken))
                .get("result").get("emailVerified").asBoolean()).isFalse();

        Long accountId = accountRepository.findByUsername(username).orElseThrow().getId();
        String raw = emailTokenService.createEmailToken(accountId, EmailTokenPurpose.VERIFY_EMAIL);
        assertThat(call("POST", "/api/v1/auth/email/verify", "{\"token\":\"" + raw + "\"}", null).status())
                .isEqualTo(200);
        assertThat(json(call("GET", "/api/v1/auth/my-info", null, loginToken))
                .get("result").get("emailVerified").asBoolean()).isTrue();

        // Token da dung: xac nhan lai phai that bai.
        assertThat(call("POST", "/api/v1/auth/email/verify", "{\"token\":\"" + raw + "\"}", null).status())
                .isEqualTo(400);
    }

    @Test
    void invalidTokenIsRejected() {
        assertThat(call("POST", "/api/v1/auth/email/verify", "{\"token\":\"token-gia-mao\"}", null).status())
                .isEqualTo(400);
    }

    @Test
    void resetPasswordInvalidatesOldSession() throws Exception {
        String loginToken = result(call("POST", "/api/v1/auth/login",
                "{\"username\":\"" + account.getUsername() + "\",\"password\":\"" + oldPassword + "\"}", null))
                .get("accessToken").asText();
        assertThat(call("GET", "/api/v1/auth/my-info", null, loginToken).status()).isEqualTo(200);

        String raw = emailTokenService.createEmailToken(account.getId(), EmailTokenPurpose.RESET_PASSWORD);
        Resp reset = call("POST", "/api/v1/auth/password/reset",
                "{\"token\":\"" + raw + "\",\"newPassword\":\"MatKhauMoi456\"}", null);
        assertThat(reset.status()).isEqualTo(200);

        // Phien cu chet theo tokenVersion (giong doi mat khau).
        assertThat(call("GET", "/api/v1/auth/my-info", null, loginToken).status()).isEqualTo(401);

        // Dang nhap lai bang mat khau moi.
        Resp relogin = call("POST", "/api/v1/auth/login",
                "{\"username\":\"" + account.getUsername() + "\",\"password\":\"MatKhauMoi456\"}", null);
        assertThat(relogin.status()).isEqualTo(200);
    }

    @Test
    void verificationRequestEndpointSendsAgainForAuthenticatedAccount() throws Exception {
        String loginToken = result(call("POST", "/api/v1/auth/login",
                "{\"username\":\"" + account.getUsername() + "\",\"password\":\"" + oldPassword + "\"}", null))
                .get("accessToken").asText();

        Resp requested = call("POST", "/api/v1/auth/email/verification-request", "{}", loginToken);
        assertThat(requested.status()).isEqualTo(200);

        // Chua xac thuc -> van unverified.
        assertThat(json(call("GET", "/api/v1/auth/my-info", null, loginToken))
                .get("result").get("emailVerified").asBoolean()).isFalse();
    }

    @Test
    void forgotPasswordRateLimitTripsAfterFivePerHour() {
        String email = "gioi-han-" + suffix + "@example.invalid";
        for (int i = 0; i < 5; i++) {
            assertThat(call("POST", "/api/v1/auth/password/forgot",
                    "{\"email\":\"" + email + "\"}", null).status()).isEqualTo(200);
        }
        assertThat(call("POST", "/api/v1/auth/password/forgot",
                "{\"email\":\"" + email + "\"}", null).status()).isEqualTo(429);
    }

    private record Resp(int status, String body) {
    }

    private Resp call(String method, String path, String body, String token) {
        try {
            HttpRequest.Builder request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                    .header("Content-Type", "application/json");
            if (token != null) {
                request.header("Authorization", "Bearer " + token);
            }
            request.method(method, body == null ? HttpRequest.BodyPublishers.noBody()
                    : HttpRequest.BodyPublishers.ofString(body));
            HttpResponse<String> response = http.send(request.build(), HttpResponse.BodyHandlers.ofString());
            return new Resp(response.statusCode(), response.body());
        } catch (Exception e) {
            throw new IllegalStateException("HTTP test call failed: " + method + " " + path, e);
        }
    }

    private JsonNode result(Resp response) throws Exception {
        assertThat(response.status()).as("body=%s", response.body()).isBetween(200, 299);
        return json(response).get("result");
    }

    private JsonNode json(Resp response) {
        try {
            return mapper.readTree(response.body());
        } catch (Exception e) {
            throw new IllegalStateException("Invalid JSON response", e);
        }
    }
}
