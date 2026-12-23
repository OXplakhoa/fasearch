package com.springboot.fasearch.modules.auth;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.Set;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import com.springboot.fasearch.common.enums.RoleType;
import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.auth.dto.request.StaffRoleCreateReq;
import com.springboot.fasearch.modules.auth.dto.request.StaffRoleUpdateReq;
import com.springboot.fasearch.modules.auth.dto.response.RoleSummaryRes;
import com.springboot.fasearch.modules.auth.dto.response.StaffAccountRolesRes;
import com.springboot.fasearch.modules.auth.dto.response.StaffRoleRes;
import com.springboot.fasearch.modules.auth.entity.Account;
import com.springboot.fasearch.modules.auth.entity.Role;
import com.springboot.fasearch.modules.auth.repository.AccountRepository;
import com.springboot.fasearch.modules.auth.repository.StaffRoleRepository;
import com.springboot.fasearch.modules.auth.repository.StaffRoleRepository.RoleRow;
import com.springboot.fasearch.modules.auth.service.impl.StaffRoleServiceImpl;
import com.springboot.fasearch.modules.user.repository.EmployeeRepository;
import com.springboot.fasearch.security.Permission;
import com.springboot.fasearch.security.RolePermissionResolver;

@ExtendWith(MockitoExtension.class)
class StaffRoleServiceTest {

    @Mock private StaffRoleRepository staffRoleRepository;
    @Mock private AccountRepository accountRepository;
    @Mock private EmployeeRepository employeeRepository;

    private RolePermissionResolver resolver;
    private StaffRoleServiceImpl service;

    @BeforeEach
    void setUp() {
        resolver = new RolePermissionResolver(staffRoleRepository);
        service = new StaffRoleServiceImpl(staffRoleRepository, accountRepository, employeeRepository, resolver);
        lenient().when(accountRepository.findByUsername("owner1"))
                .thenReturn(Optional.of(Account.builder().id(1L).username("owner1").build()));
        lenient().when(employeeRepository.findByAccountId(anyLong())).thenReturn(Optional.empty());
    }

    @Test
    void resolverGivesOwnerAllSystemAdminNoneAndStaffUnion() {
        Role ownerRole = Role.builder().id(1L).name(RoleType.OWNER).build();
        Role sysAdminRole = Role.builder().id(2L).name(RoleType.SYSTEM_ADMIN).build();
        Role staffRole = Role.builder().id(3L).name(RoleType.STAFF).build();
        Role customerRole = Role.builder().id(4L).name(RoleType.CUSTOMER).build();

        assertEquals(Permission.values().length,
                resolver.permissionsOf(Account.builder().id(10L).role(ownerRole).build()).size());

        // SYSTEM_ADMIN never gets business permissions and never even queries user_roles
        assertTrue(resolver.permissionsOf(Account.builder().id(11L).role(sysAdminRole).build()).isEmpty());
        verify(staffRoleRepository, never()).findPermissionCodesByAccountId(11L);

        assertTrue(resolver.permissionsOf(Account.builder().id(12L).role(customerRole).build()).isEmpty());

        when(staffRoleRepository.findPermissionCodesByAccountId(13L))
                .thenReturn(List.of("REPORT_VIEW", "PRODUCT_EDIT", "UNKNOWN_CODE"));
        assertEquals(Set.of(Permission.REPORT_VIEW, Permission.PRODUCT_EDIT),
                resolver.permissionsOf(Account.builder().id(13L).role(staffRole).build()));
    }

    @Test
    void createRoleFromTemplateClonesPermissionsAndRejectsDuplicatesAndUnknowns() {
        RoleRow template = new RoleRow(3L, "Kế toán", "Mẫu kế toán", true, 0L, Instant.now(), Instant.now());
        RoleRow created = new RoleRow(10L, "Kế toán ca sáng", "Mô tả", false, 0L, Instant.now(), Instant.now());

        when(staffRoleRepository.existsByNameIgnoreCase("Kế toán ca sáng", null)).thenReturn(false);
        when(staffRoleRepository.findRoleById(3L)).thenReturn(Optional.of(template));
        when(staffRoleRepository.findPermissionCodesByRoleId(3L)).thenReturn(List.of("REPORT_VIEW", "ORDER_VIEW"));
        when(staffRoleRepository.insertRole("Kế toán ca sáng", "Mô tả", false)).thenReturn(10L);
        when(staffRoleRepository.findRoleById(10L)).thenReturn(Optional.of(created));
        when(staffRoleRepository.findPermissionCodesByRoleId(10L)).thenReturn(List.of("ORDER_VIEW", "REPORT_VIEW"));

        StaffRoleRes res = service.createRole(new StaffRoleCreateReq("Kế toán ca sáng", "Mô tả", 3L, null));
        assertEquals(10L, res.id());
        assertEquals(List.of("ORDER_VIEW", "REPORT_VIEW"), res.permissions());
        verify(staffRoleRepository).replaceRolePermissions(eq(10L), eq(List.of("ORDER_VIEW", "REPORT_VIEW")));

        when(staffRoleRepository.existsByNameIgnoreCase("Kế toán", null)).thenReturn(true);
        AppException dup = assertThrows(AppException.class,
                () -> service.createRole(new StaffRoleCreateReq("Kế toán", null, null, List.of())));
        assertEquals(ErrorCode.DATA_CONFLICT, dup.getErrorCode());

        when(staffRoleRepository.existsByNameIgnoreCase("Bad", null)).thenReturn(false);
        AppException bad = assertThrows(AppException.class,
                () -> service.createRole(new StaffRoleCreateReq("Bad", null, null, List.of("GOD_MODE"))));
        assertEquals(ErrorCode.INVALID_REQUEST, bad.getErrorCode());
        verify(staffRoleRepository, never()).insertRole(eq("Bad"), any(), anyBoolean());
    }

    @Test
    void assignAccountRolesRejectsSystemAdminOwnerAndCustomer() {
        Account sysAdmin = Account.builder().id(20L).username("sys1")
                .role(Role.builder().name(RoleType.SYSTEM_ADMIN).build()).build();
        Account owner = Account.builder().id(21L).username("owner1")
                .role(Role.builder().name(RoleType.OWNER).build()).build();
        Account customer = Account.builder().id(22L).username("cust1")
                .role(Role.builder().name(RoleType.CUSTOMER).build()).build();
        Account staff = Account.builder().id(23L).username("staff1")
                .role(Role.builder().name(RoleType.STAFF).build()).build();

        when(accountRepository.findById(20L)).thenReturn(Optional.of(sysAdmin));
        when(accountRepository.findById(21L)).thenReturn(Optional.of(owner));
        when(accountRepository.findById(22L)).thenReturn(Optional.of(customer));
        when(accountRepository.findById(23L)).thenReturn(Optional.of(staff));

        AppException sysErr = assertThrows(AppException.class,
                () -> service.assignAccountRoles(20L, List.of(1L), "owner1"));
        assertEquals(ErrorCode.ACCESS_DENIED, sysErr.getErrorCode());

        AppException ownerErr = assertThrows(AppException.class,
                () -> service.assignAccountRoles(21L, List.of(1L), "owner1"));
        assertEquals(ErrorCode.INVALID_REQUEST, ownerErr.getErrorCode());

        AppException custErr = assertThrows(AppException.class,
                () -> service.assignAccountRoles(22L, List.of(1L), "owner1"));
        assertEquals(ErrorCode.INVALID_REQUEST, custErr.getErrorCode());
        verify(staffRoleRepository, never()).replaceUserRoles(anyLong(), any(), any());

        when(staffRoleRepository.findExistingRoleIds(any())).thenReturn(List.of(1L, 2L));
        when(staffRoleRepository.findRolesByAccountId(23L)).thenReturn(
                List.of(new RoleSummaryRes(1L, "Kế toán"), new RoleSummaryRes(2L, "Nội dung")));
        when(staffRoleRepository.findPermissionCodesByAccountId(23L)).thenReturn(List.of("REPORT_VIEW", "PRODUCT_EDIT"));

        StaffAccountRolesRes assigned = service.assignAccountRoles(23L, List.of(1L, 2L), "owner1");
        assertEquals(2, assigned.roles().size());
        assertEquals(List.of("PRODUCT_EDIT", "REPORT_VIEW"), assigned.effectivePermissions());
        verify(staffRoleRepository).replaceUserRoles(eq(23L), any(), eq(1L));
    }

    @Test
    void updateRoleValidatesPermissions() {
        RoleRow existing = new RoleRow(5L, "Custom", null, false, 1L, Instant.now(), Instant.now());
        when(staffRoleRepository.findRoleById(5L)).thenReturn(Optional.of(existing));
        when(staffRoleRepository.existsByNameIgnoreCase("Custom 2", 5L)).thenReturn(false);
        when(staffRoleRepository.findPermissionCodesByRoleId(5L)).thenReturn(List.of("ORDER_VIEW"));

        StaffRoleRes updated = service.updateRole(5L, new StaffRoleUpdateReq("Custom 2", "Updated", List.of("ORDER_VIEW")));
        verify(staffRoleRepository).updateRole(5L, "Custom 2", "Updated");
        verify(staffRoleRepository).replaceRolePermissions(5L, List.of("ORDER_VIEW"));
        assertEquals(List.of("ORDER_VIEW"), updated.permissions());
    }

    @Test
    void catalogGroupsContainAllCatalogPermissions() {
        long count = service.catalog().stream().mapToLong(g -> g.permissions().size()).sum();
        assertEquals(Permission.values().length - Permission.OWNER_ONLY.size(), count);
    }

    @Test
    void roleManageIsOwnerOnlyEverywhereForRoles() {
        assertTrue(service.catalog().stream().flatMap(g -> g.permissions().stream())
                .noneMatch(item -> "ROLE_MANAGE".equals(item.code())));
        when(staffRoleRepository.findRoleById(5L))
                .thenReturn(Optional.of(new RoleRow(5L, "Custom", null, false, 1L, Instant.now(), Instant.now())));
        AppException update = assertThrows(AppException.class, () -> service.updateRole(5L,
                new StaffRoleUpdateReq("Custom 2", null, List.of("REPORT_VIEW", "ROLE_MANAGE"))));
        assertEquals(ErrorCode.INVALID_REQUEST, update.getErrorCode());
        StaffRoleCreateReq create = new StaffRoleCreateReq();
        create.setName("Giả owner");
        create.setPermissions(List.of("ROLE_MANAGE"));
        assertThrows(AppException.class, () -> service.createRole(create));
        verify(staffRoleRepository, never()).insertRole(anyString(), any(), anyBoolean());
        verify(staffRoleRepository, never()).replaceRolePermissions(anyLong(), any());

        // stale row for STAFF is ignored by the resolver and by role/account views
        Account staff = Account.builder().id(30L).role(Role.builder().name(RoleType.STAFF).build()).build();
        when(staffRoleRepository.findPermissionCodesByAccountId(30L)).thenReturn(List.of("REPORT_VIEW", "ROLE_MANAGE"));
        assertEquals(Set.of(Permission.REPORT_VIEW), resolver.permissionsOf(staff));
    }

    @Test
    void nonOwnerCannotChangeOwnRoleAssignments() {
        Account staff = Account.builder().id(23L).username("staff1")
                .role(Role.builder().name(RoleType.STAFF).build()).build();
        when(accountRepository.findById(23L)).thenReturn(Optional.of(staff));
        AppException e = assertThrows(AppException.class, () -> service.assignAccountRoles(23L, List.of(), "staff1"));
        assertEquals(ErrorCode.ACCESS_DENIED, e.getErrorCode());
        verify(staffRoleRepository, never()).replaceUserRoles(anyLong(), any(), any());
    }
}
