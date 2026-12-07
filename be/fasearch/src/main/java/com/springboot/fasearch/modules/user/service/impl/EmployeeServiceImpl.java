package com.springboot.fasearch.modules.user.service.impl;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import com.springboot.fasearch.common.enums.AccountStatus;
import com.springboot.fasearch.common.enums.RoleType;
import com.springboot.fasearch.common.softdelete.SoftDeleteRecorder;
import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.auth.dto.response.RoleSummaryRes;
import com.springboot.fasearch.modules.auth.entity.Account;
import com.springboot.fasearch.modules.auth.repository.AccountRepository;
import com.springboot.fasearch.modules.auth.repository.StaffRoleRepository;
import com.springboot.fasearch.modules.user.dto.request.EmployeeCreateReq;
import com.springboot.fasearch.modules.user.dto.request.EmployeeUpdateReq;
import com.springboot.fasearch.modules.user.dto.response.EmployeeRes;
import com.springboot.fasearch.modules.user.entity.Employee;
import com.springboot.fasearch.modules.user.mapper.EmployeeMapper;
import com.springboot.fasearch.modules.user.repository.EmployeeRepository;
import com.springboot.fasearch.modules.user.service.interfaces.EmployeeService;
import com.springboot.fasearch.security.DemoPiiMasker;
import com.springboot.fasearch.security.DemoSearchScope;
import com.springboot.fasearch.security.SecurityUtils;
import com.springboot.fasearch.shared.PageResponse;
import com.springboot.fasearch.shared.PageableSortSanitizer;

import lombok.extern.slf4j.Slf4j;

@Slf4j
@Service
public class EmployeeServiceImpl implements EmployeeService {

    private static final Set<String> ALLOWED_EMPLOYEE_SORTS = Set.of("id", "firstName", "lastName");
    private static final Set<String> DEMO_EMPLOYEE_SORTS = Set.of("id");
    private static final Sort DEFAULT_EMPLOYEE_SORT = Sort.by(Sort.Direction.DESC, "id");

    private final EmployeeRepository employeeRepository;
    private final AccountRepository accountRepository;
    private final EmployeeMapper employeeMapper;
    private final SoftDeleteRecorder softDeleteRecorder;
    private final StaffRoleRepository staffRoleRepository;

    public EmployeeServiceImpl(
            EmployeeRepository employeeRepository,
            AccountRepository accountRepository,
            EmployeeMapper employeeMapper,
            SoftDeleteRecorder softDeleteRecorder) {
        this(employeeRepository, accountRepository, employeeMapper, softDeleteRecorder, null);
    }

    @Autowired
    public EmployeeServiceImpl(
            EmployeeRepository employeeRepository,
            AccountRepository accountRepository,
            EmployeeMapper employeeMapper,
            SoftDeleteRecorder softDeleteRecorder,
            StaffRoleRepository staffRoleRepository) {
        this.employeeRepository = employeeRepository;
        this.accountRepository = accountRepository;
        this.employeeMapper = employeeMapper;
        this.softDeleteRecorder = softDeleteRecorder;
        this.staffRoleRepository = staffRoleRepository;
    }

    @Override
    @Transactional(readOnly = true)
    public PageResponse<EmployeeRes> getEmployees(Pageable pageable, String keyword) {
        Specification<Employee> spec = (root, query, cb) -> {
            if (!StringUtils.hasText(keyword)) {
                return cb.conjunction();
            }
            if (SecurityUtils.isDemoAccount()) {
                // Demo: whole-word name or exact phone; never CCCD or a substring oracle over masked PII.
                DemoSearchScope.Query demo = DemoSearchScope.of(keyword);
                return switch (demo.kind()) {
                    case PHONE -> cb.equal(root.get("phoneNumber"), demo.phone());
                    case WORDS -> DemoSearchScope.wholeWords(cb,
                            cb.lower(cb.concat(cb.concat(cb.coalesce(root.<String>get("lastName"), ""), " "),
                                    cb.coalesce(root.<String>get("firstName"), ""))),
                            demo.words());
                    default -> cb.disjunction();
                };
            }
            String search = "%" + keyword.trim().toLowerCase() + "%";
            return cb.or(
                    cb.like(cb.lower(root.get("firstName")), search),
                    cb.like(cb.lower(root.get("lastName")), search),
                    cb.like(cb.lower(root.get("phoneNumber")), search),
                    cb.like(cb.lower(root.get("cccd")), search)
            );
        };

        Pageable safePageable = PageableSortSanitizer.sanitize(
                pageable, ALLOWED_EMPLOYEE_SORTS, DEMO_EMPLOYEE_SORTS, DEFAULT_EMPLOYEE_SORT);
        Page<Employee> page = employeeRepository.findAll(spec, safePageable);

        List<Long> staffAccountIds = page.getContent().stream()
                .map(Employee::getAccount)
                .filter(a -> a != null && a.getId() != null && a.getRole() != null && a.getRole().getName() == RoleType.STAFF)
                .map(Account::getId)
                .distinct()
                .toList();
        Map<Long, List<RoleSummaryRes>> rolesByAccount = (staffRoleRepository != null && !staffAccountIds.isEmpty())
                ? staffRoleRepository.findRolesByAccountIds(staffAccountIds)
                : Map.of();

        Page<EmployeeRes> resPage = page.map(employee -> {
            EmployeeRes res = employeeMapper.toEmployeeResponse(employee);
            attachAssignedRoles(res, employee, rolesByAccount);
            String ownerUsername = employee.getAccount() != null ? employee.getAccount().getUsername() : null;
            DemoPiiMasker.maskEmployee(res, ownerUsername);
            return res;
        });

        return PageResponse.from(resPage);
    }

    @Override
    @Transactional(readOnly = true)
    public EmployeeRes getEmployeeById(Long id) {
        Employee employee = employeeRepository.findById(id)
                .orElseThrow(() -> new AppException(ErrorCode.EMPLOYEE_NOT_FOUND));

        EmployeeRes res = employeeMapper.toEmployeeResponse(employee);
        if (staffRoleRepository != null && employee.getAccount() != null && employee.getAccount().getId() != null
                && employee.getAccount().getRole() != null && employee.getAccount().getRole().getName() == RoleType.STAFF) {
            res.setAssignedRoles(staffRoleRepository.findRolesByAccountId(employee.getAccount().getId()));
        }
        String ownerUsername = employee.getAccount() != null ? employee.getAccount().getUsername() : null;
        DemoPiiMasker.maskEmployee(res, ownerUsername);
        return res;
    }

    @Override
    @Transactional
    public EmployeeRes createEmployee(EmployeeCreateReq req) {
        if (employeeRepository.findByPhoneNumber(req.getPhoneNumber()).isPresent()) {
            throw new AppException(ErrorCode.PHONE_NUMBER_ALREADY_EXISTS);
        }

        if (employeeRepository.findByCccd(req.getCccd()).isPresent()) {
            throw new AppException(ErrorCode.CCCD_ALREADY_EXISTS);
        }

        Account account = null;
        if (req.getAccountId() != null) {
            requireOwnerForAccountLink();
            account = accountRepository.findById(req.getAccountId())
                    .orElseThrow(() -> new AppException(ErrorCode.ACCOUNT_NOT_FOUND));
            if (account.getRole() != null && account.getRole().getName() != RoleType.STAFF) {
                throw new AppException(ErrorCode.ACCESS_DENIED,
                        "Chỉ được liên kết tài khoản nhân viên (STAFF) vào hồ sơ nhân sự.");
            }
            if (employeeRepository.findByAccountId(req.getAccountId()).isPresent()) {
                throw new AppException(ErrorCode.ACCOUNT_ALREADY_LINKED);
            }
        }

        Employee employee = employeeMapper.toEmployee(req);
        employee.setAccount(account);
        employee.setIsDeleted(false);

        Employee saved = employeeRepository.save(employee);
        log.info("Created employee successfully with ID: {}", saved.getId());

        EmployeeRes res = employeeMapper.toEmployeeResponse(saved);
        if (staffRoleRepository != null && account != null && account.getId() != null) {
            res.setAssignedRoles(staffRoleRepository.findRolesByAccountId(account.getId()));
        }
        return res;
    }

    @Override
    @Transactional
    public EmployeeRes updateEmployee(Long id, EmployeeUpdateReq req) {
        Employee employee = employeeRepository.findById(id)
                .orElseThrow(() -> new AppException(ErrorCode.EMPLOYEE_NOT_FOUND));

        // STAFF cannot modify OWNER/SYSTEM_ADMIN profiles; OWNER cannot modify SYSTEM_ADMIN profiles.
        denyUnprivilegedOnProtectedLinked(employee,
                "Không có quyền sửa hồ sơ nhân sự của tài khoản cấp cao hơn.");

        if (StringUtils.hasText(req.getPhoneNumber()) && !req.getPhoneNumber().equals(employee.getPhoneNumber())) {
            if (employeeRepository.findByPhoneNumber(req.getPhoneNumber()).isPresent()) {
                throw new AppException(ErrorCode.PHONE_NUMBER_ALREADY_EXISTS);
            }
        }

        if (StringUtils.hasText(req.getCccd()) && !req.getCccd().equals(employee.getCccd())) {
            if (employeeRepository.findByCccd(req.getCccd()).isPresent()) {
                throw new AppException(ErrorCode.CCCD_ALREADY_EXISTS);
            }
        }

        if (Boolean.TRUE.equals(req.getUnlinkAccount())) {
            if (req.getAccountId() != null) {
                throw new AppException(ErrorCode.INVALID_REQUEST);
            }
            requireOwnerForAccountLink();
            if (employee.getAccount() != null) {
                log.info("Unlinked account ID [{}] from employee ID [{}]", employee.getAccount().getId(), id);
                employee.setAccount(null);
            }
        }

        if (req.getAccountId() != null) {
            Long currentAccountId = employee.getAccount() != null ? employee.getAccount().getId() : null;
            if (!req.getAccountId().equals(currentAccountId)) {
                requireOwnerForAccountLink();
                Account account = accountRepository.findById(req.getAccountId())
                        .orElseThrow(() -> new AppException(ErrorCode.ACCOUNT_NOT_FOUND));
                if (account.getRole() != null && account.getRole().getName() != RoleType.STAFF) {
                    throw new AppException(ErrorCode.ACCESS_DENIED,
                            "Chỉ được liên kết tài khoản nhân viên (STAFF) vào hồ sơ nhân sự.");
                }

                Optional<Employee> existing = employeeRepository.findByAccountId(req.getAccountId());
                if (existing.isPresent() && !existing.get().getId().equals(id)) {
                    throw new AppException(ErrorCode.ACCOUNT_ALREADY_LINKED);
                }
                employee.setAccount(account);
            }
        }

        employeeMapper.updateEmployeeFromReq(req, employee);
        Employee updated = employeeRepository.save(employee);
        log.info("Updated employee successfully with ID: {}", updated.getId());

        EmployeeRes res = employeeMapper.toEmployeeResponse(updated);
        if (staffRoleRepository != null && updated.getAccount() != null && updated.getAccount().getId() != null
                && updated.getAccount().getRole() != null && updated.getAccount().getRole().getName() == RoleType.STAFF) {
            res.setAssignedRoles(staffRoleRepository.findRolesByAccountId(updated.getAccount().getId()));
        }
        return res;
    }

    @Override
    @Transactional
    public void deleteEmployee(Long id, String reason) {
        Employee employee = employeeRepository.findById(id)
                .orElseThrow(() -> new AppException(ErrorCode.EMPLOYEE_NOT_FOUND));

        denyUnprivilegedOnProtectedLinked(employee,
                "Không có quyền xóa hồ sơ nhân sự của tài khoản cấp cao hơn.");

        softDeleteRecorder.mark(employee, reason);

        // Lock linked account upon employee resignation
        if (employee.getAccount() != null) {
            // Locking a login account is reserved for OWNER (STAFF may delete unlinked profiles only).
            requireOwnerForAccountLink();
            Account account = employee.getAccount();
            account.setStatus(AccountStatus.LOCKED);
            account.setTokenVersion(account.getTokenVersion() == null ? 1L : account.getTokenVersion() + 1);
            accountRepository.save(account);
            log.info("Locked linked account ID [{}] for resigned employee ID [{}]", account.getId(), id);
        }

        employeeRepository.save(employee);
        log.info("Soft deleted employee successfully with ID: {}", id);
    }

    private static void attachAssignedRoles(
            EmployeeRes res,
            Employee employee,
            Map<Long, List<RoleSummaryRes>> rolesByAccount) {
        Account account = employee.getAccount();
        if (account != null && account.getId() != null && account.getRole() != null
                && account.getRole().getName() == RoleType.STAFF) {
            res.setAssignedRoles(rolesByAccount.getOrDefault(account.getId(), List.of()));
        }
    }

    private void denyUnprivilegedOnProtectedLinked(Employee employee, String message) {
        Account linked = employee.getAccount();
        if (linked == null || linked.getRole() == null || linked.getRole().getName() == null) {
            return;
        }
        RoleType targetKind = linked.getRole().getName();
        if (SecurityUtils.hasRole(RoleType.STAFF.name())
                && (targetKind == RoleType.OWNER || targetKind == RoleType.SYSTEM_ADMIN)) {
            throw new AppException(ErrorCode.ACCESS_DENIED, message);
        }
        if (SecurityUtils.hasRole(RoleType.OWNER.name()) && targetKind == RoleType.SYSTEM_ADMIN) {
            throw new AppException(ErrorCode.ACCESS_DENIED,
                    "Không có quyền sửa hoặc xóa hồ sơ của Quản trị hệ thống.");
        }
    }

    // Linking/unlinking a staff login account to a profile (and account lock on deletion) is reserved for OWNER,
    // so STAFF callers cannot reach account status changes through the profile endpoints.
    private void requireOwnerForAccountLink() {
        if (!SecurityUtils.hasRole(RoleType.OWNER.name())) {
            throw new AppException(ErrorCode.ACCESS_DENIED);
        }
    }
}
