package com.springboot.fasearch.modules.auth.service.impl;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.slf4j.LoggerFactory;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import com.springboot.fasearch.client.BrevoMailClient;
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

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;

class EmailTokenServiceImplTest {

    private AccountRepository accounts;
    private EmailTokenRepository tokens;
    private PasswordResetOtpRepository otps;
    private PasswordEncoder encoder;
    private BrevoMailClient mailClient;
    private InMemoryRateLimiter limiter;
    private EmailTokenServiceImpl service;
    private MockHttpServletRequest request;

    @BeforeEach
    void setUp() {
        accounts = mock(AccountRepository.class);
        tokens = mock(EmailTokenRepository.class);
        otps = mock(PasswordResetOtpRepository.class);
        encoder = mock(PasswordEncoder.class);
        mailClient = mock(BrevoMailClient.class);
        limiter = mock(InMemoryRateLimiter.class);
        service = new EmailTokenServiceImpl(accounts, tokens, otps, encoder, mailClient, limiter);
        service.setMailExecutor(Runnable::run);
        request = new MockHttpServletRequest();
        request.setRemoteAddr("127.0.0.1");
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(request));
    }

    @AfterEach
    void tearDown() {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.clearSynchronization();
        }
        RequestContextHolder.resetRequestAttributes();
    }

    @Test
    void ipBucketUsesCloudflareClientIpFromLoopbackNotForgedForwardedFor() {
        request.addHeader("CF-Connecting-IP", "203.0.113.7");
        request.addHeader("X-Forwarded-For", "198.51.100.1, 198.51.100.2");
        when(accounts.findAllByNormalizedEmail(anyString())).thenReturn(List.of());

        service.requestPasswordReset("a@example.invalid");

        verify(limiter).check("pwd-forgot:ip:203.0.113.7", 20);
        assertThat(EmailTokenServiceImpl.currentIp()).isEqualTo("203.0.113.7");
    }

    @Test
    void headersIgnoredWhenNotFromLoopback() {
        request.setRemoteAddr("192.0.2.10");
        request.addHeader("CF-Connecting-IP", "203.0.113.7");
        request.addHeader("X-Forwarded-For", "198.51.100.1");
        assertThat(EmailTokenServiceImpl.currentIp()).isEqualTo("192.0.2.10");
    }

    @Test
    void differentVisitorsGetDifferentBuckets() {
        when(accounts.findAllByNormalizedEmail(anyString())).thenReturn(List.of());
        request.addHeader("CF-Connecting-IP", "203.0.113.7");
        service.requestPasswordReset("a@example.invalid");
        request.removeHeader("CF-Connecting-IP");
        request.addHeader("CF-Connecting-IP", "203.0.113.8");
        service.requestPasswordReset("b@example.invalid");
        verify(limiter).check("pwd-forgot:ip:203.0.113.7", 20);
        verify(limiter).check("pwd-forgot:ip:203.0.113.8", 20);
    }

    @Test
    void emailLookupIsTrimmedAndLowercased() {
        when(accounts.findAllByNormalizedEmail(anyString())).thenReturn(List.of());

        service.requestPasswordReset("  Mixed.Case@Example.INVALID \t");

        verify(accounts).findAllByNormalizedEmail("mixed.case@example.invalid");
        verify(limiter).check("pwd-forgot:email:mixed.case@example.invalid", 5);
    }

    @Test
    void unknownAndInactiveEmailsBehaveIdenticallyWithoutSideEffects() {
        Account inactive = Account.builder().status(AccountStatus.INACTIVE).email("x@example.invalid").build();
        when(accounts.findAllByNormalizedEmail("none@example.invalid")).thenReturn(List.of());
        when(accounts.findAllByNormalizedEmail("off@example.invalid")).thenReturn(List.of(inactive));

        service.requestPasswordReset("none@example.invalid");
        service.requestPasswordReset("Off@Example.invalid");

        verify(accounts, never()).findById(any());
        verify(mailClient, never()).send(anyString(), anyString(), anyString(), anyString(), anyString());
    }

    @Test
    void ambiguousNormalizedEmailFailsClosedUniformly() {
        Account a1 = Account.builder().id(11L).username("u1").email("Dup@Example.invalid")
                .status(AccountStatus.ACTIVE).isDeleted(false).isDemo(false).build();
        Account a2 = Account.builder().id(12L).username("u2").email("dup@example.invalid")
                .status(AccountStatus.ACTIVE).isDeleted(false).isDemo(false).build();
        when(accounts.findAllByNormalizedEmail("dup@example.invalid")).thenReturn(List.of(a1, a2));

        ForgotPasswordRes res = service.requestPasswordReset("dup@example.invalid");
        assertThat(res.getCooldownSeconds()).isEqualTo(60);
        verify(otps, never()).save(any());
        verify(tokens, never()).save(any());
        verify(mailClient, never()).send(anyString(), anyString(), anyString(), anyString(), anyString());

        assertThatThrownBy(() -> service.verifyPasswordResetOtp("dup@example.invalid", "123456"))
                .isInstanceOf(AppException.class)
                .extracting("errorCode").isEqualTo(ErrorCode.PASSWORD_OTP_INVALID);
    }

    @Test
    void forgotStoresSaltedHashNotRawCodeAndSendsCodePlusLink() {
        Account active = Account.builder()
                .id(42L).username("khach1").email("khach1@example.invalid")
                .status(AccountStatus.ACTIVE).isDeleted(false).isDemo(false).build();
        when(accounts.findAllByNormalizedEmail("khach1@example.invalid")).thenReturn(List.of(active));

        ForgotPasswordRes res = service.requestPasswordReset("KHACH1@example.invalid");
        assertThat(res.getCooldownSeconds()).isEqualTo(60);

        ArgumentCaptor<PasswordResetOtp> otpCaptor = ArgumentCaptor.forClass(PasswordResetOtp.class);
        verify(otps).save(otpCaptor.capture());
        PasswordResetOtp savedOtp = otpCaptor.getValue();

        ArgumentCaptor<String> subjectCaptor = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<String> textCaptor = ArgumentCaptor.forClass(String.class);
        verify(mailClient).send(eq("khach1@example.invalid"), eq("khach1"), subjectCaptor.capture(), anyString(), textCaptor.capture());

        Matcher m = Pattern.compile("(\\d{6})").matcher(subjectCaptor.getValue());
        assertThat(m.find()).isTrue();
        String code = m.group(1);
        assertThat(savedOtp.getCodeSalt()).hasSize(32);
        assertThat(savedOtp.getCodeHash()).hasSize(64).doesNotContain(code);
        assertThat(textCaptor.getValue()).contains(code).contains("/dat-lai-mat-khau?token=");
    }

    @Test
    void verifyOtpHappyPathWrongAttemptsBurnExpiryAndResetInvalidation() {
        MutableClock clock = new MutableClock(Instant.parse("2026-12-01T08:00:00Z"), ZoneId.of("UTC"));
        service = new EmailTokenServiceImpl(accounts, tokens, otps, encoder, mailClient, new InMemoryRateLimiter(clock));
        service.setClock(clock);
        service.setMailExecutor(Runnable::run);

        Account active = Account.builder()
                .id(77L).username("khach77").email("khach77@example.invalid")
                .status(AccountStatus.ACTIVE).isDeleted(false).isDemo(false).tokenVersion(1L).build();
        when(accounts.findAllByNormalizedEmail("khach77@example.invalid")).thenReturn(List.of(active));
        when(accounts.findByIdForUpdate(77L)).thenReturn(Optional.of(active));

        AtomicReference<PasswordResetOtp> activeOtpRef = new AtomicReference<>();
        when(otps.save(any(PasswordResetOtp.class))).thenAnswer(inv -> {
            PasswordResetOtp o = inv.getArgument(0);
            activeOtpRef.set(o.getUsedAt() == null ? o : null);
            return o;
        });
        when(otps.findActiveUnexpiredForUpdate(77L))
                .thenAnswer(inv -> Optional.ofNullable(activeOtpRef.get()));
        when(otps.findTopByAccountIdAndUsedAtIsNullOrderByIdDesc(77L))
                .thenAnswer(inv -> Optional.ofNullable(activeOtpRef.get()));

        AtomicLong tokenIdSeq = new AtomicLong(100);
        AtomicReference<EmailToken> ticketRef = new AtomicReference<>();
        when(tokens.save(any(EmailToken.class))).thenAnswer(inv -> {
            EmailToken tok = inv.getArgument(0);
            if (tok.getId() == null) {
                tok.setId(tokenIdSeq.incrementAndGet());
            }
            if (tok.getPurpose() == EmailTokenPurpose.RESET_TICKET) {
                ticketRef.set(tok);
            }
            return tok;
        });
        when(tokens.consumeAtomically(anyLong())).thenAnswer(inv -> {
            Long id = inv.getArgument(0);
            EmailToken current = ticketRef.get();
            if (current != null && id.equals(current.getId()) && current.getUsedAt() == null) {
                current.setUsedAt(LocalDateTime.now(clock));
                return 1;
            }
            return 0;
        });

        // 1. Request OTP -> cooldown 60s
        ForgotPasswordRes first = service.requestPasswordReset("khach77@example.invalid");
        assertThat(first.getCooldownSeconds()).isEqualTo(60);
        ArgumentCaptor<String> subjectCaptor = ArgumentCaptor.forClass(String.class);
        verify(mailClient, times(1)).send(eq("khach77@example.invalid"), eq("khach77"), subjectCaptor.capture(), anyString(), anyString());
        String code = extractSixDigits(subjectCaptor.getValue());

        // 2. Immediate resend within cooldown returns remaining seconds and does NOT resend or invalidate
        clock.advance(Duration.ofSeconds(15));
        ForgotPasswordRes duringCd = service.requestPasswordReset("khach77@example.invalid");
        assertThat(duringCd.getCooldownSeconds()).isEqualTo(45);
        verify(mailClient, times(1)).send(anyString(), anyString(), anyString(), anyString(), anyString());

        // Unknown email also returns honest-looking cooldown without leaking existence
        ForgotPasswordRes unknownCd = service.requestPasswordReset("missing@example.invalid");
        assertThat(unknownCd.getCooldownSeconds()).isEqualTo(60);

        // 3. Wrong code 5 times burns the OTP
        String wrong = "000000".equals(code) ? "111111" : "000000";
        for (int i = 0; i < 5; i++) {
            assertThatThrownBy(() -> service.verifyPasswordResetOtp("khach77@example.invalid", wrong))
                    .isInstanceOf(AppException.class)
                    .extracting("errorCode").isEqualTo(ErrorCode.PASSWORD_OTP_INVALID);
        }
        assertThatThrownBy(() -> service.verifyPasswordResetOtp("khach77@example.invalid", code))
                .isInstanceOf(AppException.class)
                .extracting("errorCode").isEqualTo(ErrorCode.PASSWORD_OTP_INVALID);

        // 4. Advance past 60s cooldown -> resend produces a fresh OTP
        clock.advance(Duration.ofSeconds(46));
        service.requestPasswordReset("khach77@example.invalid");
        verify(mailClient, times(2)).send(eq("khach77@example.invalid"), eq("khach77"), subjectCaptor.capture(), anyString(), anyString());
        String freshCode = extractSixDigits(subjectCaptor.getValue());

        // 5. Verify fresh OTP -> returns single-use ticket -> reset password succeeds & bumps tokenVersion
        VerifyPasswordOtpRes verified = service.verifyPasswordResetOtp("khach77@example.invalid", freshCode);
        assertThat(verified.getResetTicket()).isNotBlank();
        assertThat(verified.getExpiresInSeconds()).isEqualTo(600);
        assertThat(activeOtpRef.get()).isNull();

        when(tokens.findByTokenHashAndPurposeIn(eq(EmailTokenServiceImpl.sha256Hex(verified.getResetTicket())), any()))
                .thenReturn(Optional.ofNullable(ticketRef.get()));
        when(encoder.encode("MatKhauMoi789")).thenReturn("hashed-pw");

        service.confirmPasswordReset(verified.getResetTicket(), "MatKhauMoi789");
        assertThat(active.getTokenVersion()).isEqualTo(2L);
        verify(otps, times(3)).invalidateActive(eq(77L), any());
    }

    @Test
    void otpExactTenMinuteTtlBoundaryAcceptedAt9m59sRejectedAt10m00s() {
        MutableClock clock = new MutableClock(Instant.parse("2026-12-01T09:00:00Z"), ZoneId.of("UTC"));
        service = new EmailTokenServiceImpl(accounts, tokens, otps, encoder, mailClient, new InMemoryRateLimiter(clock));
        service.setClock(clock);
        service.setMailExecutor(Runnable::run);

        Account active = Account.builder()
                .id(88L).username("khach88").email("khach88@example.invalid")
                .status(AccountStatus.ACTIVE).isDeleted(false).isDemo(false).build();
        when(accounts.findAllByNormalizedEmail("khach88@example.invalid")).thenReturn(List.of(active));

        AtomicReference<PasswordResetOtp> activeOtpRef = new AtomicReference<>();
        when(otps.save(any(PasswordResetOtp.class))).thenAnswer(inv -> {
            PasswordResetOtp o = inv.getArgument(0);
            activeOtpRef.set(o.getUsedAt() == null ? o : null);
            return o;
        });
        when(otps.findActiveUnexpiredForUpdate(88L))
                .thenAnswer(inv -> Optional.ofNullable(activeOtpRef.get()));

        // Case A: T + 9m59s is accepted
        service.requestPasswordReset("khach88@example.invalid");
        ArgumentCaptor<String> subjectCaptor = ArgumentCaptor.forClass(String.class);
        verify(mailClient, times(1)).send(anyString(), anyString(), subjectCaptor.capture(), anyString(), anyString());
        String codeA = extractSixDigits(subjectCaptor.getValue());

        clock.advance(Duration.ofMinutes(9).plusSeconds(59));
        VerifyPasswordOtpRes ok = service.verifyPasswordResetOtp("khach88@example.invalid", codeA);
        assertThat(ok.getResetTicket()).isNotBlank();

        // Case B: fresh OTP at T2 -> T2 + 10m00s exact boundary is rejected and marked used
        clock.advance(Duration.ofSeconds(61));
        service.requestPasswordReset("khach88@example.invalid");
        verify(mailClient, times(2)).send(anyString(), anyString(), subjectCaptor.capture(), anyString(), anyString());
        String codeB = extractSixDigits(subjectCaptor.getValue());

        clock.advance(Duration.ofMinutes(10));
        assertThatThrownBy(() -> service.verifyPasswordResetOtp("khach88@example.invalid", codeB))
                .isInstanceOf(AppException.class)
                .extracting("errorCode").isEqualTo(ErrorCode.PASSWORD_OTP_INVALID);
        assertThat(activeOtpRef.get()).isNull();
    }

    @Test
    void resetTicketAndLinkExactTtlBoundaries() {
        MutableClock clock = new MutableClock(Instant.parse("2026-12-01T10:00:00Z"), ZoneId.of("UTC"));
        service = new EmailTokenServiceImpl(accounts, tokens, otps, encoder, mailClient, new InMemoryRateLimiter(clock));
        service.setClock(clock);
        service.setMailExecutor(Runnable::run);

        Account active = Account.builder()
                .id(89L).username("khach89").email("khach89@example.invalid")
                .status(AccountStatus.ACTIVE).isDeleted(false).isDemo(false).tokenVersion(1L).build();
        when(accounts.findById(89L)).thenReturn(Optional.of(active));
        when(accounts.findByIdForUpdate(89L)).thenReturn(Optional.of(active));
        when(encoder.encode(anyString())).thenReturn("pw-hash");

        AtomicLong seq = new AtomicLong(1);
        List<EmailToken> saved = new ArrayList<>();
        when(tokens.save(any(EmailToken.class))).thenAnswer(inv -> {
            EmailToken t = inv.getArgument(0);
            t.setId(seq.incrementAndGet());
            saved.add(t);
            return t;
        });
        when(tokens.consumeAtomically(anyLong())).thenReturn(1);

        // Ticket created at T0 -> accepted at T0 + 9m59s
        String ticketA = service.createEmailToken(89L, EmailTokenPurpose.RESET_TICKET);
        EmailToken entityA = saved.get(saved.size() - 1);
        when(tokens.findByTokenHashAndPurposeIn(eq(EmailTokenServiceImpl.sha256Hex(ticketA)), any()))
                .thenReturn(Optional.of(entityA));
        clock.advance(Duration.ofMinutes(9).plusSeconds(59));
        service.confirmPasswordReset(ticketA, "MatKhau9m59");

        // Ticket created at T1 -> rejected at exact T1 + 10m00s
        String ticketB = service.createEmailToken(89L, EmailTokenPurpose.RESET_TICKET);
        EmailToken entityB = saved.get(saved.size() - 1);
        when(tokens.findByTokenHashAndPurposeIn(eq(EmailTokenServiceImpl.sha256Hex(ticketB)), any()))
                .thenReturn(Optional.of(entityB));
        clock.advance(Duration.ofMinutes(10));
        assertThatThrownBy(() -> service.confirmPasswordReset(ticketB, "MatKhau10m00"))
                .isInstanceOf(AppException.class)
                .extracting("errorCode").isEqualTo(ErrorCode.EMAIL_TOKEN_INVALID);

        // Fallback link created at T2 -> accepted at T2 + 29m59s, rejected at T3 + 30m00s
        String linkA = service.createEmailToken(89L, EmailTokenPurpose.RESET_PASSWORD);
        EmailToken linkEntityA = saved.get(saved.size() - 1);
        when(tokens.findByTokenHashAndPurposeIn(eq(EmailTokenServiceImpl.sha256Hex(linkA)), any()))
                .thenReturn(Optional.of(linkEntityA));
        clock.advance(Duration.ofMinutes(29).plusSeconds(59));
        service.confirmPasswordReset(linkA, "MatKhau29m59");

        String linkB = service.createEmailToken(89L, EmailTokenPurpose.RESET_PASSWORD);
        EmailToken linkEntityB = saved.get(saved.size() - 1);
        when(tokens.findByTokenHashAndPurposeIn(eq(EmailTokenServiceImpl.sha256Hex(linkB)), any()))
                .thenReturn(Optional.of(linkEntityB));
        clock.advance(Duration.ofMinutes(30));
        assertThatThrownBy(() -> service.confirmPasswordReset(linkB, "MatKhau30m00"))
                .isInstanceOf(AppException.class)
                .extracting("errorCode").isEqualTo(ErrorCode.EMAIL_TOKEN_INVALID);
    }

    @Test
    void dailyResetMailCapStopsSendingLogsHashOnlyAndResetsNextDay() {
        MutableClock clock = new MutableClock(Instant.parse("2026-12-01T12:00:00Z"), ZoneId.of("UTC"));
        service = new EmailTokenServiceImpl(accounts, tokens, otps, encoder, mailClient, new InMemoryRateLimiter(clock));
        service.setClock(clock);
        service.setMailExecutor(Runnable::run);
        ReflectionTestUtils.setField(service, "resetMailDailyCap", 2);

        for (int i = 1; i <= 4; i++) {
            String email = "cap" + i + "@example.invalid";
            Account acc = Account.builder().id(100L + i).username("cap" + i).email(email)
                    .status(AccountStatus.ACTIVE).isDeleted(false).isDemo(false).build();
            when(accounts.findAllByNormalizedEmail(email)).thenReturn(List.of(acc));
        }

        Logger logger = (Logger) LoggerFactory.getLogger(EmailTokenServiceImpl.class);
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        logger.addAppender(appender);
        try {
            assertThat(service.requestPasswordReset("cap1@example.invalid").getCooldownSeconds()).isEqualTo(60);
            assertThat(service.requestPasswordReset("cap2@example.invalid").getCooldownSeconds()).isEqualTo(60);
            assertThat(service.requestPasswordReset("cap3@example.invalid").getCooldownSeconds()).isEqualTo(60);

            verify(mailClient, times(2)).send(anyString(), anyString(), anyString(), anyString(), anyString());
            List<ILoggingEvent> warns = appender.list.stream()
                    .filter(e -> e.getLevel() == Level.WARN && e.getFormattedMessage().contains("emailHash="))
                    .toList();
            assertThat(warns).hasSize(1);
            String warnMsg = warns.get(0).getFormattedMessage();
            assertThat(warnMsg).contains(EmailTokenServiceImpl.emailHashPrefix("cap3@example.invalid"));
            assertThat(warnMsg).doesNotContain("cap3@example.invalid");

            // Next UTC day resets the counter
            clock.advance(Duration.ofDays(1));
            assertThat(service.requestPasswordReset("cap4@example.invalid").getCooldownSeconds()).isEqualTo(60);
            verify(mailClient, times(3)).send(anyString(), anyString(), anyString(), anyString(), anyString());
        } finally {
            logger.detachAppender(appender);
        }
    }

    @Test
    void requestPasswordResetDispatchesMailAfterCommitAsynchronously() {
        List<Runnable> queued = new ArrayList<>();
        service.setMailExecutor(queued::add);

        Account active = Account.builder()
                .id(55L).username("khach55").email("khach55@example.invalid")
                .status(AccountStatus.ACTIVE).isDeleted(false).isDemo(false).build();
        when(accounts.findAllByNormalizedEmail("khach55@example.invalid")).thenReturn(List.of(active));

        TransactionSynchronizationManager.initSynchronization();
        try {
            service.requestPasswordReset("khach55@example.invalid");
            // Still inside transaction before commit -> nothing queued or sent yet
            verify(mailClient, never()).send(anyString(), anyString(), anyString(), anyString(), anyString());
            assertThat(queued).isEmpty();

            for (TransactionSynchronization sync : TransactionSynchronizationManager.getSynchronizations()) {
                sync.afterCommit();
            }
            assertThat(queued).hasSize(1);
            verify(mailClient, never()).send(anyString(), anyString(), anyString(), anyString(), anyString());

            queued.get(0).run();
            verify(mailClient, times(1)).send(eq("khach55@example.invalid"), eq("khach55"), anyString(), anyString(), anyString());
        } finally {
            TransactionSynchronizationManager.clearSynchronization();
        }
    }

    @Test
    void otpPepperValidationFailsFastInProdAndAllowsNonProdDefault() {
        MockEnvironment prodEnv = new MockEnvironment().withProperty("spring.profiles.active", "prod");
        prodEnv.setActiveProfiles("prod");
        service.setEnvironment(prodEnv);

        ReflectionTestUtils.setField(service, "otpPepper", "");
        assertThatThrownBy(() -> service.validateOtpPepper())
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("EMAIL_OTP_PEPPER");

        ReflectionTestUtils.setField(service, "otpPepper", "too-short-pepper");
        assertThatThrownBy(() -> service.validateOtpPepper())
                .isInstanceOf(IllegalStateException.class);

        ReflectionTestUtils.setField(service, "otpPepper", "a".repeat(32));
        assertThatCode(() -> service.validateOtpPepper()).doesNotThrowAnyException();

        MockEnvironment devEnv = new MockEnvironment();
        service.setEnvironment(devEnv);
        ReflectionTestUtils.setField(service, "otpPepper", "");
        assertThatCode(() -> service.validateOtpPepper()).doesNotThrowAnyException();
    }

    @Test
    void rateLimitsEnforceSixthForgotPerEmailAndIpAndVerifyCaps() {
        MutableClock clock = new MutableClock(Instant.parse("2026-12-01T14:00:00Z"), ZoneId.of("UTC"));
        service = new EmailTokenServiceImpl(accounts, tokens, otps, encoder, mailClient, new InMemoryRateLimiter(clock));
        service.setClock(clock);
        service.setMailExecutor(Runnable::run);

        Account target = Account.builder()
                .id(66L).username("khach66").email("limit66@example.invalid")
                .status(AccountStatus.ACTIVE).isDeleted(false).isDemo(false).build();
        when(accounts.findAllByNormalizedEmail("limit66@example.invalid")).thenReturn(List.of(target));

        // 5 forgot spaced past 60s cooldown succeed -> 5 mails; 6th within the hour hits 429 and sends 0 mail
        for (int i = 0; i < 5; i++) {
            service.requestPasswordReset("limit66@example.invalid");
            clock.advance(Duration.ofSeconds(61));
        }
        verify(mailClient, times(5)).send(anyString(), anyString(), anyString(), anyString(), anyString());
        assertThatThrownBy(() -> service.requestPasswordReset("limit66@example.invalid"))
                .isInstanceOf(AppException.class)
                .extracting("errorCode").isEqualTo(ErrorCode.TOO_MANY_REQUESTS);
        verify(mailClient, times(5)).send(anyString(), anyString(), anyString(), anyString(), anyString());

        // Per-IP forgot cap: 20/h from distinct emails allowed, 21st rejected with 429
        when(accounts.findAllByNormalizedEmail(anyString())).thenReturn(List.of());
        request.addHeader("CF-Connecting-IP", "203.0.113.55");
        for (int i = 0; i < 20; i++) {
            service.requestPasswordReset("ip-forgot-" + i + "@example.invalid");
        }
        assertThatThrownBy(() -> service.requestPasswordReset("ip-forgot-20@example.invalid"))
                .isInstanceOf(AppException.class)
                .extracting("errorCode").isEqualTo(ErrorCode.TOO_MANY_REQUESTS);

        // Per-email verify cap: 15/h allowed, 16th rejected with 429
        request.removeHeader("CF-Connecting-IP");
        request.addHeader("CF-Connecting-IP", "203.0.113.56");
        for (int i = 0; i < 15; i++) {
            assertThatThrownBy(() -> service.verifyPasswordResetOtp("verify-cap@example.invalid", "123456"))
                    .isInstanceOf(AppException.class)
                    .extracting("errorCode").isEqualTo(ErrorCode.PASSWORD_OTP_INVALID);
        }
        assertThatThrownBy(() -> service.verifyPasswordResetOtp("verify-cap@example.invalid", "123456"))
                .isInstanceOf(AppException.class)
                .extracting("errorCode").isEqualTo(ErrorCode.TOO_MANY_REQUESTS);

        // Per-IP verify cap: 40/h across emails allowed, 41st rejected with 429
        request.removeHeader("CF-Connecting-IP");
        request.addHeader("CF-Connecting-IP", "203.0.113.57");
        for (int i = 0; i < 40; i++) {
            final int idx = i;
            assertThatThrownBy(() -> service.verifyPasswordResetOtp("verify-ip-" + idx + "@example.invalid", "123456"))
                    .isInstanceOf(AppException.class)
                    .extracting("errorCode").isEqualTo(ErrorCode.PASSWORD_OTP_INVALID);
        }
        assertThatThrownBy(() -> service.verifyPasswordResetOtp("verify-ip-40@example.invalid", "123456"))
                .isInstanceOf(AppException.class)
                .extracting("errorCode").isEqualTo(ErrorCode.TOO_MANY_REQUESTS);
    }

    private static String extractSixDigits(String subject) {
        Matcher m = Pattern.compile("(\\d{6})").matcher(subject);
        assertThat(m.find()).isTrue();
        return m.group(1);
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
