package com.springboot.fasearch.modules.auth;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

import com.springboot.fasearch.common.enums.AccountStatus;
import com.springboot.fasearch.common.enums.RoleType;
import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.auth.dto.request.AccountCreateReq;
import com.springboot.fasearch.modules.auth.dto.request.AccountUpdateReq;
import com.springboot.fasearch.modules.auth.dto.response.AccountInfoRes;
import com.springboot.fasearch.modules.auth.entity.Account;
import com.springboot.fasearch.modules.auth.entity.Role;
import com.springboot.fasearch.modules.auth.mapper.AccountMapper;
import com.springboot.fasearch.modules.auth.repository.AccountRepository;
import com.springboot.fasearch.modules.auth.repository.RoleRepository;
import com.springboot.fasearch.modules.auth.service.impl.AuthServiceImpl;
import com.springboot.fasearch.security.TestAuthorities;

/** Quản trị hệ thống không đi vòng qua tài khoản khác để chạm dữ liệu nghiệp vụ; OWNER chỉ có ngoại lệ khởi tạo ban đầu. */
@ExtendWith(MockitoExtension.class)
class AccountKindGuardTest {

    @Mock private AccountRepository accountRepository;
    @Mock private RoleRepository roleRepository;
    @Mock private AccountMapper accountMapper;
    @Mock private org.springframework.security.crypto.password.PasswordEncoder passwordEncoder;
    @Mock private com.springboot.fasearch.modules.auth.service.impl.LoginAttemptGuard loginAttemptGuard;
    @InjectMocks private AuthServiceImpl authService;

    private static Account account(long id, String username, RoleType kind) {
        Role role = new Role();
        role.setName(kind);
        return Account.builder().id(id).username(username).status(AccountStatus.ACTIVE).role(role).tokenVersion(3L).build();
    }

    private void loginAs(String username, List<GrantedAuthority> authorities) {
        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated(username, null, authorities));
    }

    private void ownerExists(boolean exists) {
        lenient().when(accountRepository.countByRole_NameAndStatusAndIsDeletedFalse(RoleType.OWNER, AccountStatus.ACTIVE))
                .thenReturn(exists ? 1L : 0L);
    }

    @BeforeEach
    void setUp() {
        loginAs("sys", TestAuthorities.systemAdmin());
        lenient().when(accountRepository.save(any(Account.class))).thenAnswer(i -> i.getArgument(0));
        lenient().when(accountMapper.toAccountInfoResponse(any(Account.class))).thenReturn(new AccountInfoRes());
        lenient().when(passwordEncoder.encode(any())).thenReturn("hash");
        for (RoleType kind : RoleType.values()) {
            Role r = new Role();
            r.setName(kind);
            lenient().when(roleRepository.findByName(kind)).thenReturn(Optional.of(r));
        }
        lenient().when(accountRepository.countByRole_NameAndStatusAndIsDeletedFalse(RoleType.SYSTEM_ADMIN, AccountStatus.ACTIVE))
                .thenReturn(2L);
    }

    @AfterEach
    void clear() {
        SecurityContextHolder.clearContext();
    }

    private void assertDenied(Runnable call) {
        AppException e = assertThrows(AppException.class, call::run);
        assertEquals(ErrorCode.ACCESS_DENIED, e.getErrorCode());
        verify(accountRepository, never()).save(any());
    }

    @Test
    void kindChangeFromOrToCustomerIsRefused() {
        Account customer = account(5L, "khach.hang", RoleType.CUSTOMER);
        Account staff = account(6L, "nv", RoleType.STAFF);
        when(accountRepository.findById(5L)).thenReturn(Optional.of(customer));
        when(accountRepository.findById(6L)).thenReturn(Optional.of(staff));
        assertDenied(() -> authService.updateAccount(5L, AccountUpdateReq.builder().role(RoleType.STAFF).build()));
        assertDenied(() -> authService.updateAccount(5L, AccountUpdateReq.builder().role(RoleType.OWNER).build()));
        assertDenied(() -> authService.updateAccount(6L, AccountUpdateReq.builder().role(RoleType.CUSTOMER).build()));
        assertEquals(RoleType.CUSTOMER, customer.getRole().getName());
    }

    @Test
    void adminCannotSetPasswordOfCustomerAccount() {
        ownerExists(false);
        Account customer = account(5L, "khach.hang", RoleType.CUSTOMER);
        when(accountRepository.findById(5L)).thenReturn(Optional.of(customer));
        assertDenied(() -> authService.updateAccount(5L, AccountUpdateReq.builder().newPassword("Passw0rd!x").build()));
        loginAs("boss", TestAuthorities.owner());
        assertDenied(() -> authService.updateAccount(5L, AccountUpdateReq.builder().newPassword("Passw0rd!x").build()));
    }

    @Test
    void systemAdminCreatesOwnerOnlyWhileNoActiveOwnerExists() {
        AccountCreateReq req = AccountCreateReq.builder().username("chu.moi").password("Passw0rd!x")
                .email("chu@example.test").role(RoleType.OWNER).build();
        ownerExists(true);
        assertDenied(() -> authService.createInternalAccount(req));
        ownerExists(false);
        authService.createInternalAccount(req);
        verify(accountRepository).save(any(Account.class));
    }

    @Test
    void ownerCreatesAnotherOwnerAndResetsStaffPasswordButNotSystemAdminAccounts() {
        ownerExists(true);
        loginAs("boss", TestAuthorities.owner());
        authService.createInternalAccount(AccountCreateReq.builder().username("chu.hai").password("Passw0rd!x")
                .email("chu2@example.test").role(RoleType.OWNER).build());
        Account staff = account(6L, "nv", RoleType.STAFF);
        Account sys = account(7L, "sys2", RoleType.SYSTEM_ADMIN);
        when(accountRepository.findById(6L)).thenReturn(Optional.of(staff));
        when(accountRepository.findById(7L)).thenReturn(Optional.of(sys));
        authService.updateAccount(6L, AccountUpdateReq.builder().newPassword("Passw0rd!y").build());
        assertEquals(4L, staff.getTokenVersion());
        assertThrows(AppException.class,
                () -> authService.updateAccount(7L, AccountUpdateReq.builder().newPassword("Passw0rd!y").build()));
        assertEquals(3L, sys.getTokenVersion());
    }

    @Test
    void promotingToOwnerOrResettingOwnerPasswordNeedsOwnerOnceOneExists() {
        Account staff = account(6L, "nv", RoleType.STAFF);
        Account owner = account(8L, "chu", RoleType.OWNER);
        when(accountRepository.findById(6L)).thenReturn(Optional.of(staff));
        when(accountRepository.findById(8L)).thenReturn(Optional.of(owner));
        ownerExists(true);
        assertDenied(() -> authService.updateAccount(6L, AccountUpdateReq.builder().role(RoleType.OWNER).build()));
        assertDenied(() -> authService.updateAccount(8L, AccountUpdateReq.builder().newPassword("Passw0rd!y").build()));
        assertEquals(3L, owner.getTokenVersion());
        ownerExists(false);
        authService.updateAccount(6L, AccountUpdateReq.builder().role(RoleType.OWNER).build());
        assertEquals(RoleType.OWNER, staff.getRole().getName());
        authService.updateAccount(8L, AccountUpdateReq.builder().newPassword("Passw0rd!y").build());
        assertEquals(4L, owner.getTokenVersion());
    }

    @Test
    void adminSetPasswordBumpsTokenVersion() {
        Account staff = account(6L, "nv", RoleType.STAFF);
        when(accountRepository.findById(6L)).thenReturn(Optional.of(staff));
        authService.updateAccount(6L, AccountUpdateReq.builder().newPassword("Passw0rd!y").build());
        assertEquals(4L, staff.getTokenVersion());
        authService.updateAccount(6L, AccountUpdateReq.builder().status(AccountStatus.ACTIVE).build());
        assertEquals(4L, staff.getTokenVersion());
    }
}
