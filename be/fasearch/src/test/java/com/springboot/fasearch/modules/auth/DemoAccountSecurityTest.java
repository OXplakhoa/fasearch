package com.springboot.fasearch.modules.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import com.springboot.fasearch.client.BrevoMailClient;
import com.springboot.fasearch.common.enums.AccountStatus;
import com.springboot.fasearch.common.enums.RoleType;
import com.springboot.fasearch.common.softdelete.SoftDeleteRecorder;
import com.springboot.fasearch.config.JwtConfig;
import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.auth.dto.response.AccountInfoRes;
import com.springboot.fasearch.modules.auth.entity.Account;
import com.springboot.fasearch.modules.auth.entity.Role;
import com.springboot.fasearch.modules.auth.mapper.AccountMapper;
import com.springboot.fasearch.modules.auth.repository.AccountRepository;
import com.springboot.fasearch.modules.auth.repository.EmailTokenRepository;
import com.springboot.fasearch.modules.auth.repository.PasswordResetOtpRepository;
import com.springboot.fasearch.modules.auth.repository.StaffRoleRepository;
import com.springboot.fasearch.modules.auth.repository.RoleRepository;
import com.springboot.fasearch.modules.auth.service.impl.AuthServiceImpl;
import com.springboot.fasearch.modules.auth.service.impl.EmailTokenServiceImpl;
import com.springboot.fasearch.modules.auth.service.impl.InMemoryRateLimiter;
import com.springboot.fasearch.modules.auth.service.impl.LoginAttemptGuard;
import com.springboot.fasearch.modules.auth.service.interfaces.EmailTokenService;
import com.springboot.fasearch.modules.trash.service.impl.DeleteGuards;
import com.springboot.fasearch.modules.user.repository.EmployeeRepository;
import com.springboot.fasearch.modules.user.repository.UserRepository;
import com.springboot.fasearch.security.JwtProvider;
import com.springboot.fasearch.security.RolePermissionResolver;
import com.springboot.fasearch.security.SecurityUtils;

class DemoAccountSecurityTest {

    private AccountRepository accountRepository;
    private PasswordEncoder passwordEncoder;
    private AccountMapper accountMapper;
    private EmailTokenService emailTokenService;
    private StaffRoleRepository staffRoleRepository;
    private RolePermissionResolver rolePermissionResolver;
    private AuthServiceImpl authService;
    private EmailTokenRepository emailTokenRepository;
    private BrevoMailClient mailClient;
    private EmailTokenServiceImpl realEmailTokenService;

    @BeforeEach
    void setUp() {
        accountRepository = mock(AccountRepository.class);
        passwordEncoder = mock(PasswordEncoder.class);
        accountMapper = mock(AccountMapper.class);
        emailTokenService = mock(EmailTokenService.class);
        staffRoleRepository = mock(StaffRoleRepository.class);
        rolePermissionResolver = new RolePermissionResolver(staffRoleRepository);
        authService = new AuthServiceImpl(
                accountRepository,
                mock(RoleRepository.class),
                mock(UserRepository.class),
                mock(EmployeeRepository.class),
                passwordEncoder,
                mock(JwtProvider.class),
                mock(JwtConfig.class),
                accountMapper,
                emailTokenService,
                mock(DeleteGuards.class),
                mock(SoftDeleteRecorder.class),
                rolePermissionResolver,
                new LoginAttemptGuard(new InMemoryRateLimiter(), 15, 4, 2, 3),
                staffRoleRepository);

        emailTokenRepository = mock(EmailTokenRepository.class);
        mailClient = mock(BrevoMailClient.class);
        realEmailTokenService = new EmailTokenServiceImpl(
                accountRepository, emailTokenRepository, mock(PasswordResetOtpRepository.class),
                passwordEncoder, mailClient, new InMemoryRateLimiter());
        MockHttpServletRequest req = new MockHttpServletRequest();
        req.setRemoteAddr("127.0.0.1");
        req.addHeader("CF-Connecting-IP", "203.0.113.10");
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(req));
    }

    @AfterEach
    void tearDown() {
        RequestContextHolder.resetRequestAttributes();
    }

    private static Account account(String username, RoleType roleType, boolean isDemo) {
        Role role = Role.builder().id(roleType == RoleType.STAFF ? 2L : 3L).name(roleType).build();
        return Account.builder()
                .id(isDemo ? 75L : 99L)
                .username(username)
                .password("hashed")
                .email(username + "@example.com")
                .role(role)
                .status(AccountStatus.ACTIVE)
                .isDeleted(false)
                .isDemo(isDemo)
                .build();
    }

    @Test
    void changePasswordBlockedForDemoAndAllowedForNormalUser() {
        Account demo = account("demo_manager", RoleType.STAFF, true);
        when(accountRepository.findByUsername("demo_manager")).thenReturn(Optional.of(demo));

        AppException ex = assertThrows(AppException.class,
                () -> authService.changePassword("demo_manager", "oldPass", "newPass123456789"));
        assertEquals(ErrorCode.DEMO_READ_ONLY, ex.getErrorCode());
        verify(accountRepository, never()).save(any());

        Account normal = account("real_user", RoleType.CUSTOMER, false);
        when(accountRepository.findByUsername("real_user")).thenReturn(Optional.of(normal));
        when(passwordEncoder.matches("oldPass", "hashed")).thenReturn(true);
        when(passwordEncoder.encode("newPass123456789")).thenReturn("newHash");

        authService.changePassword("real_user", "oldPass", "newPass123456789");
        verify(accountRepository).save(normal);
    }

    @Test
    void forgotAndVerifyEmailAreBlockedWithoutSideEffectsForDemo() {
        Account demo = account("demo_customer", RoleType.CUSTOMER, true);
        when(accountRepository.findAllByNormalizedEmail("demo_customer@example.com")).thenReturn(List.of(demo));
        when(accountRepository.findById(75L)).thenReturn(Optional.of(demo));

        // Forgot password returns normally without creating tokens or sending mail
        assertThatCode(() -> realEmailTokenService.requestPasswordReset("demo_customer@example.com"))
                .doesNotThrowAnyException();
        verify(emailTokenRepository, never()).save(any());
        verify(mailClient, never()).send(anyString(), anyString(), anyString(), anyString(), anyString());

        AppException verifyEx = assertThrows(AppException.class,
                () -> realEmailTokenService.requestVerificationEmail(75L));
        assertEquals(ErrorCode.DEMO_READ_ONLY, verifyEx.getErrorCode());
        verify(mailClient, never()).send(anyString(), anyString(), anyString(), anyString(), anyString());
    }

    @Test
    void demoLoginFailureGuardTracksPerIpOnlyAndNeverLocksAcrossVisitors() {
        LoginAttemptGuard guard = new LoginAttemptGuard(new InMemoryRateLimiter(), 15, 3, 2, 2);

        // Visitor 1 fails 3 times on demo_manager -> hits per-IP limit on Visitor 1
        setClientIp("203.0.113.1");
        guard.recordFailure("demo_manager", 75L, true);
        guard.recordFailure("demo_manager", 75L, true);
        guard.recordFailure("demo_manager", 75L, true);
        assertThat(guard.accountBlocked(75L, true)).isFalse();
        assertThatThrownBy(() -> guard.checkBeforeAttempt("demo_manager", true))
                .isInstanceOf(AppException.class)
                .extracting(e -> ((AppException) e).getErrorCode())
                .isEqualTo(ErrorCode.TOO_MANY_REQUESTS);

        // Visitor 2 from a different IP can still log in as demo_manager
        setClientIp("203.0.113.2");
        assertThatCode(() -> guard.checkBeforeAttempt("demo_manager", true)).doesNotThrowAnyException();
        assertThat(guard.accountBlocked(75L, true)).isFalse();

        // Normal account still enforces per-identifier and per-account limits across IPs
        guard.recordFailure("real_user", 99L, false);
        guard.recordFailure("real_user", 99L, false);
        setClientIp("203.0.113.3");
        assertThat(guard.accountBlocked(99L, false)).isTrue();
        assertThatThrownBy(() -> guard.checkBeforeAttempt("real_user", false))
                .isInstanceOf(AppException.class)
                .extracting(e -> ((AppException) e).getErrorCode())
                .isEqualTo(ErrorCode.TOO_MANY_REQUESTS);
    }

    @Test
    void rolePermissionResolverAndMyInfoExposeDemoFlag() {
        Account demo = account("demo_manager", RoleType.STAFF, true);
        when(staffRoleRepository.findPermissionCodesByAccountId(any())).thenReturn(List.of("CUSTOMER_VIEW"));
        Set<String> demoAuthorities = rolePermissionResolver.authoritiesOf(demo).stream()
                .map(GrantedAuthority::getAuthority).collect(Collectors.toSet());
        assertTrue(demoAuthorities.contains(SecurityUtils.DEMO_AUTHORITY));
        assertTrue(demoAuthorities.contains("PERM_CUSTOMER_VIEW"));

        Account normal = account("quanly_demo", RoleType.STAFF, false);
        Set<String> normalAuthorities = rolePermissionResolver.authoritiesOf(normal).stream()
                .map(GrantedAuthority::getAuthority).collect(Collectors.toSet());
        assertFalse(normalAuthorities.contains(SecurityUtils.DEMO_AUTHORITY));

        when(accountRepository.findByUsername("demo_manager")).thenReturn(Optional.of(demo));
        when(accountMapper.toAccountInfoResponse(demo)).thenReturn(AccountInfoRes.builder().id(75L).username("demo_manager").build());
        assertEquals(Boolean.TRUE, authService.getMyInfo("demo_manager").getIsDemo());

        when(accountRepository.findByUsername("quanly_demo")).thenReturn(Optional.of(normal));
        when(accountMapper.toAccountInfoResponse(normal)).thenReturn(AccountInfoRes.builder().id(33L).username("quanly_demo").build());
        assertEquals(Boolean.FALSE, authService.getMyInfo("quanly_demo").getIsDemo());
    }

    private static void setClientIp(String ip) {
        MockHttpServletRequest req = new MockHttpServletRequest();
        req.setRemoteAddr("127.0.0.1");
        req.addHeader("CF-Connecting-IP", ip);
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(req));
    }
}
