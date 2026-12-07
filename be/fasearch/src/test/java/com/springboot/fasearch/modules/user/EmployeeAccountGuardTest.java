package com.springboot.fasearch.modules.user;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.lang.reflect.Field;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

import com.springboot.fasearch.common.enums.AccountStatus;
import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.auth.dto.request.AccountCreateReq;
import com.springboot.fasearch.modules.auth.dto.request.AccountUpdateReq;
import com.springboot.fasearch.modules.auth.entity.Account;
import com.springboot.fasearch.modules.auth.repository.AccountRepository;
import com.springboot.fasearch.modules.user.dto.request.CustomerCreateReq;
import com.springboot.fasearch.modules.user.dto.request.CustomerUpdateReq;
import com.springboot.fasearch.modules.user.dto.request.EmployeeCreateReq;
import com.springboot.fasearch.modules.user.dto.request.EmployeeUpdateReq;
import com.springboot.fasearch.modules.user.entity.Employee;
import com.springboot.fasearch.modules.user.mapper.EmployeeMapper;
import com.springboot.fasearch.modules.user.repository.EmployeeRepository;
import com.springboot.fasearch.modules.user.service.impl.EmployeeServiceImpl;

/**
 * Quản lý (STAFF) may manage employee/manager PROFILE records, but linking a login account to a profile
 * (and the account lock performed when a linked profile is deleted) is account administration: ADMIN only.
 */
@ExtendWith(MockitoExtension.class)
class EmployeeAccountGuardTest {

    @Mock private EmployeeRepository employeeRepository;
    @Mock private AccountRepository accountRepository;
    @Mock private EmployeeMapper employeeMapper;
    private EmployeeServiceImpl service;

    @org.junit.jupiter.api.BeforeEach
    void setUp() {
        service = new EmployeeServiceImpl(employeeRepository, accountRepository, employeeMapper,
                new com.springboot.fasearch.common.softdelete.SoftDeleteRecorder(accountRepository));
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    private void loginAs(String role) {
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(
                "tester", null, List.of(new SimpleGrantedAuthority("ROLE_" + role))));
    }

    private static EmployeeCreateReq createReq(Long accountId) {
        return EmployeeCreateReq.builder().lastName("Lan").phoneNumber("0900000001").cccd("012345678901")
                .accountId(accountId).build();
    }

    @Test
    void staffCannotLinkLoginAccountOnCreate() {
        loginAs("STAFF");
        when(employeeRepository.findByPhoneNumber("0900000001")).thenReturn(Optional.empty());
        when(employeeRepository.findByCccd("012345678901")).thenReturn(Optional.empty());
        AppException error = assertThrows(AppException.class, () -> service.createEmployee(createReq(7L)));
        assertEquals(ErrorCode.ACCESS_DENIED, error.getErrorCode());
        verify(accountRepository, never()).findById(any());
        verify(employeeRepository, never()).save(any());
    }

    @Test
    void staffCanCreateProfileWithoutAccount() {
        loginAs("STAFF");
        Employee entity = Employee.builder().build();
        when(employeeRepository.findByPhoneNumber("0900000001")).thenReturn(Optional.empty());
        when(employeeRepository.findByCccd("012345678901")).thenReturn(Optional.empty());
        when(employeeMapper.toEmployee(any())).thenReturn(entity);
        when(employeeRepository.save(entity)).thenReturn(entity);
        service.createEmployee(createReq(null));
        verify(employeeRepository).save(entity);
    }

    @Test
    void adminCanLinkAccountOnCreate() {
        loginAs("OWNER");
        Account account = Account.builder().id(7L)
                .role(com.springboot.fasearch.modules.auth.entity.Role.builder().name(com.springboot.fasearch.common.enums.RoleType.STAFF).build()).build();
        Employee entity = Employee.builder().build();
        when(employeeRepository.findByPhoneNumber("0900000001")).thenReturn(Optional.empty());
        when(employeeRepository.findByCccd("012345678901")).thenReturn(Optional.empty());
        when(accountRepository.findById(7L)).thenReturn(Optional.of(account));
        when(employeeRepository.findByAccountId(7L)).thenReturn(Optional.empty());
        when(employeeMapper.toEmployee(any())).thenReturn(entity);
        when(employeeRepository.save(entity)).thenReturn(entity);
        service.createEmployee(createReq(7L));
        assertEquals(account, entity.getAccount());
    }

    @Test
    void staffCannotRelinkAccountOnUpdateButNoOpSameLinkIsFine() {
        loginAs("STAFF");
        Account current = Account.builder().id(5L).build();
        Employee employee = Employee.builder().id(1L).account(current).build();
        when(employeeRepository.findById(1L)).thenReturn(Optional.of(employee));
        when(employeeRepository.save(employee)).thenReturn(employee);

        EmployeeUpdateReq other = EmployeeUpdateReq.builder().accountId(9L).build();
        AppException error = assertThrows(AppException.class, () -> service.updateEmployee(1L, other));
        assertEquals(ErrorCode.ACCESS_DENIED, error.getErrorCode());
        assertEquals(current, employee.getAccount());
        verify(accountRepository, never()).findById(any());

        service.updateEmployee(1L, EmployeeUpdateReq.builder().accountId(5L).address("Quận 1").build());
        assertEquals(current, employee.getAccount());
    }

    @Test
    void staffCannotDeleteProfileThatWouldLockALoginAccount() {
        loginAs("STAFF");
        Account account = Account.builder().id(5L).status(AccountStatus.ACTIVE).build();
        Employee employee = Employee.builder().id(1L).account(account).build();
        when(employeeRepository.findById(1L)).thenReturn(Optional.of(employee));
        AppException error = assertThrows(AppException.class, () -> service.deleteEmployee(1L, null));
        assertEquals(ErrorCode.ACCESS_DENIED, error.getErrorCode());
        assertEquals(AccountStatus.ACTIVE, account.getStatus());
        verify(accountRepository, never()).save(any());
        verify(employeeRepository, never()).save(any());
    }

    @Test
    void staffCanDeleteUnlinkedProfileAndAdminStillLocksLinkedAccount() {
        loginAs("STAFF");
        Employee unlinked = Employee.builder().id(2L).build();
        when(employeeRepository.findById(2L)).thenReturn(Optional.of(unlinked));
        service.deleteEmployee(2L, null);
        assertTrue(unlinked.getIsDeleted());
        verify(accountRepository, never()).save(any());

        loginAs("OWNER");
        Account account = Account.builder().id(5L).status(AccountStatus.ACTIVE).build();
        Employee linked = Employee.builder().id(1L).account(account).build();
        when(employeeRepository.findById(1L)).thenReturn(Optional.of(linked));
        service.deleteEmployee(1L, null);
        assertEquals(AccountStatus.LOCKED, account.getStatus());
    }

    private com.springboot.fasearch.modules.auth.entity.Role adminRole() {
        return com.springboot.fasearch.modules.auth.entity.Role.builder()
                .name(com.springboot.fasearch.common.enums.RoleType.SYSTEM_ADMIN).build();
    }

    private com.springboot.fasearch.modules.auth.entity.Role staffRole() {
        return com.springboot.fasearch.modules.auth.entity.Role.builder()
                .name(com.springboot.fasearch.common.enums.RoleType.STAFF).build();
    }

    @Test
    void staffDeniedPatchOnAdminLinkedProfile() {
        loginAs("STAFF");
        com.springboot.fasearch.modules.auth.entity.Account adminAccount = com.springboot.fasearch.modules.auth.entity.Account.builder()
                .id(10L).role(adminRole()).build();
        Employee adminLinked = Employee.builder().id(20L).account(adminAccount)
                .phoneNumber("0900000010").cccd("012345678910").build();
        when(employeeRepository.findById(20L)).thenReturn(Optional.of(adminLinked));
        EmployeeUpdateReq req = EmployeeUpdateReq.builder().phoneNumber("0900000099").build();
        AppException error = assertThrows(AppException.class, () -> service.updateEmployee(20L, req));
        assertEquals(ErrorCode.ACCESS_DENIED, error.getErrorCode());
        verify(employeeRepository, never()).save(any());
    }

    @Test
    void staffAllowedPatchOnNonAdminProfile() {
        loginAs("STAFF");
        com.springboot.fasearch.modules.auth.entity.Account staffAccount = com.springboot.fasearch.modules.auth.entity.Account.builder()
                .id(11L).role(staffRole()).build();
        Employee staffLinked = Employee.builder().id(21L).account(staffAccount)
                .phoneNumber("0900000011").cccd("012345678911").build();
        when(employeeRepository.findById(21L)).thenReturn(Optional.of(staffLinked));
        when(employeeRepository.save(staffLinked)).thenReturn(staffLinked);
        EmployeeUpdateReq req = EmployeeUpdateReq.builder().address("Quận 1").build();
        service.updateEmployee(21L, req);
        verify(employeeRepository).save(staffLinked);
    }

    @Test
    void ownerDeniedPatchOnSystemAdminLinkedProfile() {
        loginAs("OWNER");
        com.springboot.fasearch.modules.auth.entity.Account adminAccount = com.springboot.fasearch.modules.auth.entity.Account.builder()
                .id(14L).role(adminRole()).build();
        Employee adminLinked = Employee.builder().id(24L).account(adminAccount)
                .phoneNumber("0900000014").cccd("012345678914").build();
        when(employeeRepository.findById(24L)).thenReturn(Optional.of(adminLinked));
        EmployeeUpdateReq req = EmployeeUpdateReq.builder().phoneNumber("0900000098").build();
        AppException error = assertThrows(AppException.class, () -> service.updateEmployee(24L, req));
        assertEquals(ErrorCode.ACCESS_DENIED, error.getErrorCode());
        verify(employeeRepository, never()).save(any());
    }

    @Test
    void ownerAllowedPatchOnOwnerLinkedProfile() {
        loginAs("OWNER");
        com.springboot.fasearch.modules.auth.entity.Account adminAccount = com.springboot.fasearch.modules.auth.entity.Account.builder()
                .id(12L).role(com.springboot.fasearch.modules.auth.entity.Role.builder()
                        .name(com.springboot.fasearch.common.enums.RoleType.OWNER).build()).build();
        Employee adminLinked = Employee.builder().id(22L).account(adminAccount)
                .phoneNumber("0900000012").cccd("012345678912").build();
        when(employeeRepository.findById(22L)).thenReturn(Optional.of(adminLinked));
        when(employeeRepository.save(adminLinked)).thenReturn(adminLinked);
        EmployeeUpdateReq req = EmployeeUpdateReq.builder().address("Quận 3").build();
        service.updateEmployee(22L, req);
        verify(employeeRepository).save(adminLinked);
    }

    @Test
    void staffDeniedDeleteOnAdminLinkedProfile() {
        loginAs("STAFF");
        com.springboot.fasearch.modules.auth.entity.Account adminAccount = com.springboot.fasearch.modules.auth.entity.Account.builder()
                .id(13L).status(AccountStatus.ACTIVE).role(adminRole()).build();
        Employee adminLinked = Employee.builder().id(23L).account(adminAccount).build();
        when(employeeRepository.findById(23L)).thenReturn(Optional.of(adminLinked));
        AppException error = assertThrows(AppException.class, () -> service.deleteEmployee(23L, null));
        assertEquals(ErrorCode.ACCESS_DENIED, error.getErrorCode());
        assertEquals(AccountStatus.ACTIVE, adminAccount.getStatus());
        verify(employeeRepository, never()).save(any());
        verify(accountRepository, never()).save(any());
    }

    /** Role/account fields are not part of any profile request, so a profile edit cannot change a role. */
    @Test
    void profileRequestsCarryNoRoleField() {
        for (Class<?> type : List.of(CustomerCreateReq.class, CustomerUpdateReq.class, EmployeeCreateReq.class,
                EmployeeUpdateReq.class)) {
            for (Field field : type.getDeclaredFields()) {
                assertFalse(field.getName().toLowerCase().contains("role"), type.getSimpleName() + "." + field.getName());
            }
        }
        // Role is settable only through the ADMIN-only account endpoints.
        assertTrue(java.util.Arrays.stream(AccountCreateReq.class.getDeclaredFields()).anyMatch(f -> f.getName().equals("role")));
        assertTrue(java.util.Arrays.stream(AccountUpdateReq.class.getDeclaredFields()).anyMatch(f -> f.getName().equals("role")));
    }

    @Test
    void onlyAdminCanUnlinkAndNeverTogetherWithANewLink() {
        Account current = Account.builder().id(5L).build();
        Employee employee = Employee.builder().id(1L).account(current).build();
        when(employeeRepository.findById(1L)).thenReturn(Optional.of(employee));

        loginAs("STAFF");
        AppException denied = assertThrows(AppException.class,
                () -> service.updateEmployee(1L, EmployeeUpdateReq.builder().unlinkAccount(true).build()));
        assertEquals(ErrorCode.ACCESS_DENIED, denied.getErrorCode());
        assertEquals(current, employee.getAccount());

        loginAs("OWNER");
        AppException both = assertThrows(AppException.class,
                () -> service.updateEmployee(1L, EmployeeUpdateReq.builder().unlinkAccount(true).accountId(9L).build()));
        assertEquals(ErrorCode.INVALID_REQUEST, both.getErrorCode());
        assertEquals(current, employee.getAccount());

        when(employeeRepository.save(employee)).thenReturn(employee);
        service.updateEmployee(1L, EmployeeUpdateReq.builder().unlinkAccount(true).build());
        assertEquals(null, employee.getAccount());
        assertEquals(AccountStatus.ACTIVE, current.getStatus() == null ? AccountStatus.ACTIVE : current.getStatus());
    }

    @Test
    void accountWithoutRoleIsNotLinkableOnCreateOrUpdate() {
        loginAs("OWNER");
        Account noRole = Account.builder().id(9L).build();
        when(employeeRepository.findByPhoneNumber("0900000001")).thenReturn(Optional.empty());
        when(employeeRepository.findByCccd("012345678901")).thenReturn(Optional.empty());
        when(accountRepository.findById(9L)).thenReturn(Optional.of(noRole));
        AppException create = assertThrows(AppException.class, () -> service.createEmployee(createReq(9L)));
        assertEquals(ErrorCode.ACCESS_DENIED, create.getErrorCode());

        Employee existing = Employee.builder().id(4L).build();
        when(employeeRepository.findById(4L)).thenReturn(Optional.of(existing));
        AppException update = assertThrows(AppException.class,
                () -> service.updateEmployee(4L, EmployeeUpdateReq.builder().accountId(9L).build()));
        assertEquals(ErrorCode.ACCESS_DENIED, update.getErrorCode());
        verify(employeeRepository, never()).save(any());
    }
}
