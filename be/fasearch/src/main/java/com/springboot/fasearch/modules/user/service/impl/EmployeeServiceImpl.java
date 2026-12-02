package com.springboot.fasearch.modules.user.service.impl;

import java.util.Optional;
import java.util.Set;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import com.springboot.fasearch.common.enums.AccountStatus;
import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.common.enums.RoleType;
import com.springboot.fasearch.common.softdelete.SoftDeleteRecorder;
import com.springboot.fasearch.modules.auth.entity.Account;
import com.springboot.fasearch.security.DemoPiiMasker;
import com.springboot.fasearch.security.DemoSearchScope;
import com.springboot.fasearch.security.SecurityUtils;
import com.springboot.fasearch.modules.auth.repository.AccountRepository;
import com.springboot.fasearch.modules.user.dto.request.EmployeeCreateReq;
import com.springboot.fasearch.modules.user.dto.request.EmployeeUpdateReq;
import com.springboot.fasearch.modules.user.dto.response.EmployeeRes;
import com.springboot.fasearch.modules.user.entity.Employee;
import com.springboot.fasearch.modules.user.mapper.EmployeeMapper;
import com.springboot.fasearch.modules.user.repository.EmployeeRepository;
import com.springboot.fasearch.modules.user.service.interfaces.EmployeeService;
import com.springboot.fasearch.shared.PageResponse;
import com.springboot.fasearch.shared.PageableSortSanitizer;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

@Slf4j
@Service
@RequiredArgsConstructor
public class EmployeeServiceImpl implements EmployeeService {

    private static final Set<String> ALLOWED_EMPLOYEE_SORTS = Set.of("id", "firstName", "lastName");
    private static final Set<String> DEMO_EMPLOYEE_SORTS = Set.of("id");
    private static final Sort DEFAULT_EMPLOYEE_SORT = Sort.by(Sort.Direction.DESC, "id");

    private final EmployeeRepository employeeRepository;
    private final AccountRepository accountRepository;
    private final EmployeeMapper employeeMapper;
    private final SoftDeleteRecorder softDeleteRecorder;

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
        Page<EmployeeRes> resPage = page.map(employee -> {
            EmployeeRes res = employeeMapper.toEmployeeResponse(employee);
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
            requireAdminForAccountLink();
            account = accountRepository.findById(req.getAccountId())
                    .orElseThrow(() -> new AppException(ErrorCode.ACCOUNT_NOT_FOUND));

            if (employeeRepository.findByAccountId(req.getAccountId()).isPresent()) {
                throw new AppException(ErrorCode.ACCOUNT_ALREADY_LINKED);
            }
        }

        Employee employee = employeeMapper.toEmployee(req);
        employee.setAccount(account);
        employee.setIsDeleted(false);

        Employee saved = employeeRepository.save(employee);
        log.info("Created employee successfully with ID: {}", saved.getId());

        return employeeMapper.toEmployeeResponse(saved);
    }

    @Override
    @Transactional
    public EmployeeRes updateEmployee(Long id, EmployeeUpdateReq req) {
        Employee employee = employeeRepository.findById(id)
                .orElseThrow(() -> new AppException(ErrorCode.EMPLOYEE_NOT_FOUND));

        // STAFF (Quản lý) may manage employee/manager PROFILE records, but must not modify
        // the profile linked to an ADMIN login account (contact fields may be usable for recovery).
        denyStaffOnAdminLinked(employee, "Không có quyền sửa hồ sơ của Quản trị viên hệ thống.");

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
            requireAdminForAccountLink();
            if (employee.getAccount() != null) {
                log.info("Unlinked account ID [{}] from employee ID [{}]", employee.getAccount().getId(), id);
                employee.setAccount(null);
            }
        }

        if (req.getAccountId() != null) {
            Long currentAccountId = employee.getAccount() != null ? employee.getAccount().getId() : null;
            if (!req.getAccountId().equals(currentAccountId)) {
                requireAdminForAccountLink();
                Account account = accountRepository.findById(req.getAccountId())
                        .orElseThrow(() -> new AppException(ErrorCode.ACCOUNT_NOT_FOUND));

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

        return employeeMapper.toEmployeeResponse(updated);
    }

    @Override
    @Transactional
    public void deleteEmployee(Long id, String reason) {
        Employee employee = employeeRepository.findById(id)
                .orElseThrow(() -> new AppException(ErrorCode.EMPLOYEE_NOT_FOUND));

        denyStaffOnAdminLinked(employee, "Không có quyền xóa hồ sơ của Quản trị viên hệ thống.");

        softDeleteRecorder.mark(employee, reason);

        // Lock linked account upon employee resignation
        if (employee.getAccount() != null) {
            // Locking a login account is account administration: ADMIN only (STAFF/Quản lý may delete unlinked profiles).
            requireAdminForAccountLink();
            Account account = employee.getAccount();
            account.setStatus(AccountStatus.LOCKED);
            accountRepository.save(account);
            log.info("Locked linked account ID [{}] for resigned employee ID [{}]", account.getId(), id);
        }

        employeeRepository.save(employee);
        log.info("Soft deleted employee successfully with ID: {}", id);
    }

    private void denyStaffOnAdminLinked(Employee employee, String message) {
        if (!SecurityUtils.hasRole(RoleType.STAFF.name())) {
            return;
        }
        Account linked = employee.getAccount();
        if (linked != null && linked.getRole() != null && linked.getRole().getName() == RoleType.ADMIN) {
            throw new AppException(ErrorCode.ACCESS_DENIED, message);
        }
    }

    // Linking/unlinking a login account to a profile (and the account lock on deletion) is reserved for ADMIN,
    // so a STAFF (Quản lý) caller cannot reach account administration through the profile endpoints.
    private void requireAdminForAccountLink() {
        if (!SecurityUtils.hasRole(RoleType.ADMIN.name())) {
            throw new AppException(ErrorCode.ACCESS_DENIED);
        }
    }
}
