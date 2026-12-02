package com.springboot.fasearch.modules.auth;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.password.PasswordEncoder;

import com.springboot.fasearch.common.enums.AccountStatus;
import com.springboot.fasearch.common.enums.RoleType;
import com.springboot.fasearch.common.softdelete.SoftDeleteRecorder;
import com.springboot.fasearch.config.JwtConfig;
import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.auth.dto.request.LoginReq;
import com.springboot.fasearch.modules.auth.dto.response.AuthRes;
import com.springboot.fasearch.modules.auth.entity.Account;
import com.springboot.fasearch.modules.auth.entity.Role;
import com.springboot.fasearch.modules.auth.mapper.AccountMapper;
import com.springboot.fasearch.modules.auth.repository.AccountRepository;
import com.springboot.fasearch.modules.auth.repository.RoleRepository;
import com.springboot.fasearch.modules.auth.service.impl.AuthServiceImpl;
import com.springboot.fasearch.modules.auth.service.interfaces.EmailTokenService;
import com.springboot.fasearch.modules.trash.service.impl.DeleteGuards;
import com.springboot.fasearch.modules.user.entity.Customer;
import com.springboot.fasearch.modules.user.entity.Employee;
import com.springboot.fasearch.modules.user.repository.EmployeeRepository;
import com.springboot.fasearch.modules.user.repository.UserRepository;
import com.springboot.fasearch.security.JwtProvider;
import com.springboot.fasearch.security.RolePermissionResolver;

@ExtendWith(MockitoExtension.class)
@org.mockito.junit.jupiter.MockitoSettings(strictness = org.mockito.quality.Strictness.LENIENT)
class LoginMultiIdentifierTest {

    @Mock private AccountRepository accountRepository;
    @Mock private RoleRepository roleRepository;
    @Mock private UserRepository userRepository;
    @Mock private EmployeeRepository employeeRepository;
    @Mock private PasswordEncoder passwordEncoder;
    @Mock private JwtProvider jwtProvider;
    @Mock private JwtConfig jwtConfig;
    @Mock private AccountMapper accountMapper;
    @Mock private EmailTokenService emailTokenService;
    @Mock private DeleteGuards deleteGuards;
    @Mock private SoftDeleteRecorder softDeleteRecorder;
    @Mock private RolePermissionResolver rolePermissionResolver;

    @Mock private com.springboot.fasearch.modules.auth.service.impl.LoginAttemptGuard loginAttemptGuard;
    @InjectMocks private AuthServiceImpl authService;

    private Account customerAccount;
    private Account staffAccount;

    @BeforeEach
    void setUp() {
        Role customerRole = Role.builder().name(RoleType.CUSTOMER).build();
        Role staffRole = Role.builder().name(RoleType.STAFF).build();
        customerAccount = Account.builder()
                .id(10L)
                .username("cust_one")
                .password("hash-cust")
                .email("cust.one@example.test")
                .role(customerRole)
                .status(AccountStatus.ACTIVE)
                .isDeleted(false)
                .tokenVersion(0L)
                .build();
        staffAccount = Account.builder()
                .id(20L)
                .username("staff_one")
                .password("hash-staff")
                .email("staff.one@example.test")
                .role(staffRole)
                .status(AccountStatus.ACTIVE)
                .isDeleted(false)
                .tokenVersion(0L)
                .build();

        lenient().when(jwtConfig.getExpirationMs()).thenReturn(86_400_000L);
        lenient().when(jwtProvider.generateToken("cust_one", "CUSTOMER", 10L, 0L)).thenReturn("jwt-cust");
        lenient().when(jwtProvider.generateToken("staff_one", "STAFF", 20L, 0L)).thenReturn("jwt-staff");
        lenient().when(passwordEncoder.matches("Secret@123", "hash-cust")).thenReturn(true);
        lenient().when(passwordEncoder.matches("Secret@123", "hash-staff")).thenReturn(true);
    }

    @Test
    void loginWithUsernameTrimsWhitespace() {
        when(accountRepository.findByUsername("cust_one")).thenReturn(Optional.of(customerAccount));

        AuthRes res = authService.login(LoginReq.builder().username("  cust_one ").password("Secret@123").build());

        assertEquals("cust_one", res.getUsername());
        assertEquals("CUSTOMER", res.getRole());
        assertEquals("jwt-cust", res.getAccessToken());
    }

    @Test
    void loginWithEmailIsCaseInsensitiveAndTrimmed() {
        when(accountRepository.findAllByNormalizedEmail("cust.one@example.test"))
                .thenReturn(List.of(customerAccount));

        AuthRes res = authService.login(LoginReq.builder().username("  Cust.One@Example.TEST  ").password("Secret@123").build());

        assertEquals("cust_one", res.getUsername());
        assertEquals("jwt-cust", res.getAccessToken());
        verify(accountRepository).findAllByNormalizedEmail("cust.one@example.test");
    }

    @Test
    @SuppressWarnings("unchecked")
    void loginWithFormattedPhonesNormalizesLocalAndPlus84() {
        Customer customer = Customer.builder().id(101L).phoneNumber("0987654321").account(customerAccount).build();
        when(userRepository.findAllWithAccountByNormalizedPhoneIn(anyCollection())).thenReturn(List.of(customer));
        when(employeeRepository.findAllWithAccountByNormalizedPhoneIn(anyCollection())).thenReturn(List.of());

        for (String input : List.of(
                "0987654321",
                "0987 654 321",
                "0987.654.321",
                "0987-654-321",
                "+84987654321",
                "+84 987 654 321",
                "+84-987.654 321",
                "84 987 654 321",
                "+84 0987 654 321")) {
            AuthRes res = authService.login(LoginReq.builder().username(input).password("Secret@123").build());
            assertEquals("cust_one", res.getUsername(), "Failed for phone input: " + input);
        }

        ArgumentCaptor<Collection<String>> captor = ArgumentCaptor.forClass(Collection.class);
        verify(userRepository, org.mockito.Mockito.atLeastOnce()).findAllWithAccountByNormalizedPhoneIn(captor.capture());
        assertEquals(List.of("0987654321", "+84987654321"), List.copyOf(captor.getValue()));
    }

    @Test
    void loginWithStaffEmailAndEmployeePhonePreservesRole() {
        when(accountRepository.findAllByNormalizedEmail("staff.one@example.test"))
                .thenReturn(List.of(staffAccount));
        Employee emp = Employee.builder().id(5L).phoneNumber("0911222333").account(staffAccount).build();
        when(userRepository.findAllWithAccountByNormalizedPhoneIn(anyCollection())).thenReturn(List.of());
        when(employeeRepository.findAllWithAccountByNormalizedPhoneIn(anyCollection())).thenReturn(List.of(emp));

        AuthRes byEmail = authService.login(LoginReq.builder().username("STAFF.ONE@EXAMPLE.TEST").password("Secret@123").build());
        assertEquals("STAFF", byEmail.getRole());
        assertEquals("staff_one", byEmail.getUsername());

        AuthRes byPhone = authService.login(LoginReq.builder().username("+84 911 222 333").password("Secret@123").build());
        assertEquals("STAFF", byPhone.getRole());
        assertEquals("staff_one", byPhone.getUsername());
    }

    @Test
    void unknownIdentifierAndWrongPasswordReturnIdenticalError() {
        when(accountRepository.findByUsername("missing_user")).thenReturn(Optional.empty());
        when(accountRepository.findAllByNormalizedEmail("missing@example.test")).thenReturn(List.of());
        when(userRepository.findAllWithAccountByNormalizedPhoneIn(anyCollection())).thenReturn(List.of());
        when(employeeRepository.findAllWithAccountByNormalizedPhoneIn(anyCollection())).thenReturn(List.of());
        when(accountRepository.findByUsername("cust_one")).thenReturn(Optional.of(customerAccount));
        when(passwordEncoder.matches("WrongPass", "hash-cust")).thenReturn(false);

        AppException unknownUser = assertThrows(AppException.class,
                () -> authService.login(LoginReq.builder().username("missing_user").password("Secret@123").build()));
        AppException unknownEmail = assertThrows(AppException.class,
                () -> authService.login(LoginReq.builder().username("missing@example.test").password("Secret@123").build()));
        AppException unknownPhone = assertThrows(AppException.class,
                () -> authService.login(LoginReq.builder().username("0900000000").password("Secret@123").build()));
        AppException wrongPass = assertThrows(AppException.class,
                () -> authService.login(LoginReq.builder().username("cust_one").password("WrongPass").build()));

        // 3 unknown identifiers + 1 wrong password each cost one hash compare.
        verify(passwordEncoder, org.mockito.Mockito.times(4)).matches(any(), any());
        for (AppException ex : List.of(unknownUser, unknownEmail, unknownPhone, wrongPass)) {
            assertEquals(ErrorCode.INVALID_CREDENTIALS, ex.getErrorCode());
            assertEquals(ErrorCode.INVALID_CREDENTIALS.getMessage(), ex.getErrorCode().getMessage());
        }
    }

    @Test
    void duplicateEmailGuardRejectsLogin() {
        when(accountRepository.findAllByNormalizedEmail("dup@example.test"))
                .thenReturn(List.of(customerAccount, staffAccount));

        AppException ex = assertThrows(AppException.class,
                () -> authService.login(LoginReq.builder().username("dup@example.test").password("Secret@123").build()));

        assertEquals(ErrorCode.INVALID_CREDENTIALS, ex.getErrorCode());
        verify(passwordEncoder).matches(eq("Secret@123"), any());
        verify(passwordEncoder, never()).matches("Secret@123", "hash-cust");
        verify(passwordEncoder, never()).matches("Secret@123", "hash-staff");
    }

    @Test
    void duplicatePhoneAcrossProfilesRejectsLogin() {
        Customer cust = Customer.builder().id(101L).phoneNumber("0987654321").account(customerAccount).build();
        Employee emp = Employee.builder().id(5L).phoneNumber("0987654321").account(staffAccount).build();
        when(userRepository.findAllWithAccountByNormalizedPhoneIn(anyCollection())).thenReturn(List.of(cust));
        when(employeeRepository.findAllWithAccountByNormalizedPhoneIn(anyCollection())).thenReturn(List.of(emp));

        AppException ex = assertThrows(AppException.class,
                () -> authService.login(LoginReq.builder().username("0987654321").password("Secret@123").build()));

        assertEquals(ErrorCode.INVALID_CREDENTIALS, ex.getErrorCode());
        verify(passwordEncoder).matches(eq("Secret@123"), any());
        verify(passwordEncoder, never()).matches("Secret@123", "hash-cust");
        verify(passwordEncoder, never()).matches("Secret@123", "hash-staff");
    }

    @Test
    void shortDigitsFallBackToUsernameNotPhone() {
        when(accountRepository.findByUsername("01234")).thenReturn(Optional.empty());

        assertThrows(AppException.class,
                () -> authService.login(LoginReq.builder().username("01234").password("Secret@123").build()));

        verify(accountRepository).findByUsername("01234");
        verify(userRepository, never()).findAllWithAccountByNormalizedPhoneIn(anyCollection());
    }

    @Test
    void phoneShapedUsernameStillSignsInWhenNoProfileHasThatPhone() {
        Account digits = Account.builder().id(30L).username("0987654321").password("hash-cust")
                .role(Role.builder().name(RoleType.CUSTOMER).build()).status(AccountStatus.ACTIVE)
                .isDeleted(false).tokenVersion(0L).build();
        when(userRepository.findAllWithAccountByNormalizedPhoneIn(anyCollection())).thenReturn(java.util.List.of());
        when(employeeRepository.findAllWithAccountByNormalizedPhoneIn(anyCollection())).thenReturn(java.util.List.of());
        when(accountRepository.findByUsername("0987654321")).thenReturn(Optional.of(digits));
        when(jwtProvider.generateToken("0987654321", "CUSTOMER", 30L, 0L)).thenReturn("jwt-digits");

        assertEquals("0987654321",
                authService.login(LoginReq.builder().username(" 0987654321 ").password("Secret@123").build()).getUsername());
    }

    @Test
    void throttledAccountIsRefusedWithGenericErrorWithoutCheckingItsPassword() {
        when(accountRepository.findByUsername("cust_one")).thenReturn(Optional.of(customerAccount));
        when(loginAttemptGuard.accountBlocked(10L)).thenReturn(true);

        AppException ex = assertThrows(AppException.class,
                () -> authService.login(LoginReq.builder().username("cust_one").password("Secret@123").build()));

        assertEquals(ErrorCode.INVALID_CREDENTIALS, ex.getErrorCode());
        verify(passwordEncoder, never()).matches("Secret@123", "hash-cust");
        verify(loginAttemptGuard).recordFailure("cust_one", 10L);
    }
}
