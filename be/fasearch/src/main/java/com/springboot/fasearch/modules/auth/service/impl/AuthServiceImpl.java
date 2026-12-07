package com.springboot.fasearch.modules.auth.service.impl;

import com.springboot.fasearch.common.util.LogMask;
import java.util.ArrayList;
import java.util.IdentityHashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import com.springboot.fasearch.modules.auth.repository.AccountSpecifications;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import com.springboot.fasearch.common.enums.AccountStatus;
import com.springboot.fasearch.common.enums.RoleType;
import com.springboot.fasearch.common.softdelete.SoftDeleteRecorder;
import com.springboot.fasearch.config.JwtConfig;
import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.auth.dto.request.AccountCreateReq;
import com.springboot.fasearch.modules.auth.dto.request.AccountUpdateReq;
import com.springboot.fasearch.modules.auth.dto.request.LoginReq;
import com.springboot.fasearch.modules.auth.dto.request.RegisterReq;
import com.springboot.fasearch.modules.auth.dto.response.AccountInfoRes;
import com.springboot.fasearch.modules.auth.dto.response.AuthRes;
import com.springboot.fasearch.modules.auth.entity.Account;
import com.springboot.fasearch.modules.auth.entity.Role;
import com.springboot.fasearch.modules.auth.mapper.AccountMapper;
import com.springboot.fasearch.modules.auth.repository.AccountRepository;
import com.springboot.fasearch.modules.auth.repository.RoleRepository;
import com.springboot.fasearch.modules.auth.repository.StaffRoleRepository;
import com.springboot.fasearch.modules.auth.service.interfaces.AuthService;
import com.springboot.fasearch.modules.auth.service.interfaces.EmailTokenService;
import com.springboot.fasearch.modules.trash.service.impl.DeleteGuards;
import com.springboot.fasearch.modules.user.entity.Customer;
import com.springboot.fasearch.modules.user.entity.Employee;
import com.springboot.fasearch.modules.user.repository.EmployeeRepository;
import com.springboot.fasearch.modules.user.repository.UserRepository;
import com.springboot.fasearch.security.DemoPiiMasker;
import com.springboot.fasearch.security.JwtProvider;
import com.springboot.fasearch.security.RolePermissionResolver;
import com.springboot.fasearch.security.SecurityUtils;
import com.springboot.fasearch.shared.PageResponse;
import com.springboot.fasearch.shared.PageableSortSanitizer;

import jakarta.persistence.criteria.Predicate;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

@Slf4j
@Service
@RequiredArgsConstructor
public class AuthServiceImpl implements AuthService {

    private static final Set<String> ALLOWED_ACCOUNT_SORTS = Set.of("id", "username", "email", "status", "createdAt");
    private static final Set<String> DEMO_ACCOUNT_SORTS = Set.of("id");
    private static final Sort DEFAULT_ACCOUNT_SORT = Sort.by(Sort.Direction.DESC, "id");

    private final AccountRepository accountRepository;
    private final RoleRepository roleRepository;
    private final UserRepository userRepository;
    private final EmployeeRepository employeeRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtProvider jwtProvider;
    private final JwtConfig jwtConfig;
    private final AccountMapper accountMapper;
    private final EmailTokenService emailTokenService;
    private final DeleteGuards deleteGuards;
    private final SoftDeleteRecorder softDeleteRecorder;
    private final RolePermissionResolver rolePermissionResolver;
    private final LoginAttemptGuard loginAttemptGuard;
    private final StaffRoleRepository staffRoleRepository;

    private static final String DUMMY_PASSWORD_HASH =
            new org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder()
                    .encode(java.util.UUID.randomUUID().toString());

    @Value("${email.verification-required:false}")
    private boolean verificationRequired;

    @Override
    @Transactional(readOnly = true)
    public AuthRes login(LoginReq req) {
        String limitKey = LoginIdentifierResolver.parse(req.getUsername()).primary();
        Optional<Account> resolved = resolveLoginAccount(req.getUsername());
        boolean isDemo = resolved.map(a -> Boolean.TRUE.equals(a.getIsDemo())).orElse(false);
        if (isDemo) {
            loginAttemptGuard.checkBeforeAttempt(limitKey, true);
        } else {
            loginAttemptGuard.checkBeforeAttempt(limitKey);
        }
        Long accountId = resolved.map(Account::getId).orElse(null);
        boolean blocked = isDemo
                ? loginAttemptGuard.accountBlocked(accountId, true)
                : loginAttemptGuard.accountBlocked(accountId);
        if (resolved.isEmpty() || blocked) {
            // Unknown, ambiguous or throttled account: burn a hash compare so timing matches a wrong password.
            passwordEncoder.matches(req.getPassword(), DUMMY_PASSWORD_HASH);
            if (isDemo) {
                loginAttemptGuard.recordFailure(limitKey, accountId, true);
            } else {
                loginAttemptGuard.recordFailure(limitKey, accountId);
            }
            throw new AppException(ErrorCode.INVALID_CREDENTIALS);
        }
        Account account = resolved.get();

        if (!passwordEncoder.matches(req.getPassword(), account.getPassword())) {
            if (isDemo) {
                loginAttemptGuard.recordFailure(limitKey, accountId, true);
            } else {
                loginAttemptGuard.recordFailure(limitKey, accountId);
            }
            throw new AppException(ErrorCode.INVALID_CREDENTIALS);
        }
        if (isDemo) {
            loginAttemptGuard.recordSuccess(limitKey, accountId, true);
        } else {
            loginAttemptGuard.recordSuccess(limitKey, accountId);
        }

        if (account.getStatus() == AccountStatus.LOCKED) {
            throw new AppException(ErrorCode.ACCOUNT_LOCKED);
        }

        if (account.getStatus() == AccountStatus.INACTIVE || account.getStatus() == AccountStatus.DELETED) {
            throw new AppException(ErrorCode.ACCOUNT_INACTIVE);
        }

        // Round nay login KHONG chan tai khoan chua xac thuc (FE hien banner).
        // Bat chan dang nhap bang EMAIL_VERIFICATION_REQUIRED=true.
        if (verificationRequired && account.getEmailVerifiedAt() == null) {
            throw new AppException(ErrorCode.EMAIL_NOT_VERIFIED);
        }

        String roleName = account.getRole() != null ? account.getRole().getName().name() : RoleType.CUSTOMER.name();
        String token = jwtProvider.generateToken(account.getUsername(), roleName, account.getId(), account.getTokenVersion());

        return AuthRes.builder()
                .accessToken(token)
                .tokenType("Bearer")
                .expiresIn(jwtConfig.getExpirationMs() / 1000)
                .username(account.getUsername())
                .role(roleName)
                .emailVerified(account.getEmailVerifiedAt() != null)
                .build();
    }

    private Optional<Account> resolveLoginAccount(String rawIdentifier) {
        LoginIdentifierResolver.Parsed parsed = LoginIdentifierResolver.parse(rawIdentifier);
        if (parsed.primary().isEmpty()) {
            return Optional.empty();
        }
        Optional<Account> byIdentifier = resolveByKind(parsed);
        // Registration does not forbid usernames shaped like an email/phone: fall back to an exact username.
        if (byIdentifier.isEmpty() && parsed.kind() != LoginIdentifierResolver.Kind.USERNAME) {
            return accountRepository.findByUsername(rawIdentifier.trim());
        }
        return byIdentifier;
    }

    private Optional<Account> resolveByKind(LoginIdentifierResolver.Parsed parsed) {
        return switch (parsed.kind()) {
            case EMAIL -> {
                List<Account> matches = accountRepository.findAllByNormalizedEmail(parsed.primary()).stream()
                        .filter(a -> !Boolean.TRUE.equals(a.getIsDeleted()))
                        .toList();
                if (matches.size() > 1) {
                    log.warn("Duplicate active accounts matched normalized email during login: count={}", matches.size());
                    yield Optional.empty();
                }
                yield matches.isEmpty() ? Optional.empty() : Optional.of(matches.get(0));
            }
            case PHONE -> {
                List<Account> candidates = new ArrayList<>();
                for (Customer c : userRepository.findAllWithAccountByNormalizedPhoneIn(parsed.phoneVariants())) {
                    if (c.getAccount() != null) {
                        candidates.add(c.getAccount());
                    }
                }
                if (employeeRepository != null) {
                    for (Employee e : employeeRepository.findAllWithAccountByNormalizedPhoneIn(parsed.phoneVariants())) {
                        if (e.getAccount() != null) {
                            candidates.add(e.getAccount());
                        }
                    }
                }
                List<Account> unique = deduplicateActiveAccounts(candidates);
                if (unique.size() > 1) {
                    log.warn("Duplicate active accounts matched normalized phone during login: count={}", unique.size());
                    yield Optional.empty();
                }
                yield unique.isEmpty() ? Optional.empty() : Optional.of(unique.get(0));
            }
            case USERNAME -> accountRepository.findByUsername(parsed.primary());
        };
    }

    private static List<Account> deduplicateActiveAccounts(List<Account> candidates) {
        Map<Long, Account> byId = new LinkedHashMap<>();
        IdentityHashMap<Account, Boolean> seenWithoutId = new IdentityHashMap<>();
        List<Account> result = new ArrayList<>();
        for (Account account : candidates) {
            if (account == null || Boolean.TRUE.equals(account.getIsDeleted())) {
                continue;
            }
            Long id = account.getId();
            if (id != null) {
                if (byId.putIfAbsent(id, account) == null) {
                    result.add(account);
                }
            } else if (seenWithoutId.putIfAbsent(account, Boolean.TRUE) == null) {
                result.add(account);
            }
        }
        return result;
    }

    @Override
    @Transactional
    public AuthRes register(RegisterReq req) {
        loginAttemptGuard.checkRegisterProbe();
        if (accountRepository.existsByUsername(req.getUsername())) {
            loginAttemptGuard.recordRegisterProbe();
            throw new AppException(ErrorCode.USERNAME_ALREADY_EXISTS);
        }

        if (accountRepository.existsByEmail(req.getEmail())) {
            loginAttemptGuard.recordRegisterProbe();
            throw new AppException(ErrorCode.EMAIL_ALREADY_EXISTS);
        }

        if (userRepository.findByPhoneNumber(req.getPhoneNumber()).isPresent()) {
            loginAttemptGuard.recordRegisterProbe();
            throw new AppException(ErrorCode.PHONE_NUMBER_ALREADY_EXISTS);
        }

        Role customerRole = roleRepository.findByName(RoleType.CUSTOMER)
                .orElseThrow(() -> new AppException(ErrorCode.ROLE_NOT_FOUND));

        Account account = Account.builder()
                .username(req.getUsername())
                .password(passwordEncoder.encode(req.getPassword()))
                .email(req.getEmail())
                .role(customerRole)
                .status(AccountStatus.ACTIVE)
                .isDeleted(false)
                .build();

        account = accountRepository.save(account);

        Customer customer = Customer.builder()
                .firstName(req.getFirstName())
                .lastName(req.getLastName())
                .phoneNumber(req.getPhoneNumber())
                .gender(req.getGender())
                .accumulatePoint(0)
                .salesHistoryComplete(true)
                .account(account)
                .isDeleted(false)
                .build();

        userRepository.save(customer);

        String roleName = customerRole.getName().name();
        String token = jwtProvider.generateToken(account.getUsername(), roleName, account.getId(), account.getTokenVersion());

        log.info("Khách hàng mới đã đăng ký thành công: username={}", LogMask.identity(account.getUsername()));

        try {
            emailTokenService.requestVerificationEmail(account.getId());
        } catch (Exception e) {
            // Dang ky van thanh cong du email xac thuc gui that bai; FE hien banner + gui lai.
            log.warn("Khong gui duoc email xac thuc sau dang ky (username={}): {}", LogMask.identity(account.getUsername()), e.getMessage());
        }

        return AuthRes.builder()
                .accessToken(token)
                .tokenType("Bearer")
                .expiresIn(jwtConfig.getExpirationMs() / 1000)
                .username(account.getUsername())
                .role(roleName)
                .emailVerified(false)
                .build();
    }

    @Override
    @Transactional
    public void changePassword(String username, String oldPassword, String newPassword) {
        Account account = accountRepository.findByUsername(username)
                .orElseThrow(() -> new AppException(ErrorCode.USER_NOT_FOUND));

        if (Boolean.TRUE.equals(account.getIsDemo())) {
            throw new AppException(ErrorCode.DEMO_READ_ONLY);
        }

        if (!passwordEncoder.matches(oldPassword, account.getPassword())) {
            throw new AppException(ErrorCode.INVALID_CREDENTIALS, "Mật khẩu cũ không đúng");
        }

        if (oldPassword.equals(newPassword)) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Mật khẩu mới phải khác mật khẩu cũ");
        }

        account.setPassword(passwordEncoder.encode(newPassword));
        account.setTokenVersion(account.getTokenVersion() == null ? 1L : account.getTokenVersion() + 1);
        accountRepository.save(account);
        log.info("Password changed successfully for account [{}]", LogMask.identity(username));
        try {
            emailTokenService.sendPasswordChangedNotice(account.getId());
        } catch (Exception e) {
            // Doi mat khau van thanh cong du thong bao email gui that bai.
            log.warn("Khong gui duoc thong bao doi mat khau (username={}): {}", LogMask.identity(username), e.getMessage());
        }
    }

    @Override
    public AccountInfoRes getMyInfo(String username) {
        Account account = accountRepository.findByUsername(username)
                .orElseThrow(() -> new AppException(ErrorCode.USER_NOT_FOUND));

        AccountInfoRes res = accountMapper.toAccountInfoResponse(account);
        res.setEmailVerified(account.getEmailVerifiedAt() != null);
        // Bổ sung id hồ sơ khách hàng để client tự tra cứu chính mình mà không phải
        // đoán/hay dùng id tài khoản (hai id khác nhau).
        res.setCustomerId(userRepository.findByAccount_Username(username)
                .map(com.springboot.fasearch.modules.user.entity.Customer::getId).orElse(null));
        res.setPermissions(RolePermissionResolver.codes(rolePermissionResolver.permissionsOf(account)));
        if (staffRoleRepository != null && account.getRole() != null
                && account.getRole().getName() == RoleType.STAFF && account.getId() != null) {
            res.setAssignedRoles(staffRoleRepository.findRolesByAccountId(account.getId()));
        }
        res.setIsDemo(Boolean.TRUE.equals(account.getIsDemo()));
        return res;
    }

    @Override
    @Transactional(readOnly = true)
    public PageResponse<AccountInfoRes> getAccounts(Pageable pageable, String keyword, RoleType role, AccountStatus status,
            boolean internal, boolean unlinked) {
        Pageable safePageable = PageableSortSanitizer.sanitize(
                pageable, ALLOWED_ACCOUNT_SORTS, DEMO_ACCOUNT_SORTS, DEFAULT_ACCOUNT_SORT);
        if (SecurityUtils.isDemoAccount() && StringUtils.hasText(keyword)) {
            return PageResponse.from(Page.empty(safePageable));
        }
        Specification<Account> spec = AccountSpecifications.list(keyword, role, status, internal, unlinked);
        Page<Account> page = accountRepository.findAll(spec, safePageable);
        return PageResponse.from(page.map(account -> {
            AccountInfoRes response = accountMapper.toAccountInfoResponse(account);
            DemoPiiMasker.maskAccount(response, account.getUsername());
            return response;
        }));
    }

    @Override
    @Transactional
    public AccountInfoRes createInternalAccount(AccountCreateReq req) {
        if (accountRepository.existsByUsername(req.getUsername())) {
            throw new AppException(ErrorCode.USERNAME_ALREADY_EXISTS);
        }

        if (accountRepository.existsByEmail(req.getEmail())) {
            throw new AppException(ErrorCode.EMAIL_ALREADY_EXISTS);
        }

        RoleType targetRoleType = req.getRole() != null ? req.getRole() : RoleType.STAFF;
        if (targetRoleType == RoleType.CUSTOMER) {
            throw new AppException(ErrorCode.INVALID_REQUEST,
                    "Chỉ được tạo tài khoản nội bộ (STAFF, OWNER, SYSTEM_ADMIN).");
        }
        if (targetRoleType == RoleType.SYSTEM_ADMIN && SecurityUtils.hasRole(RoleType.OWNER.name())) {
            throw new AppException(ErrorCode.ACCESS_DENIED, "Chủ cửa hàng không tạo tài khoản Quản trị hệ thống.");
        }
        if (targetRoleType == RoleType.OWNER) {
            requireOwnerOrBootstrap();
        }
        Role role = roleRepository.findByName(targetRoleType)
                .orElseThrow(() -> new AppException(ErrorCode.ROLE_NOT_FOUND));

        Account account = Account.builder()
                .username(req.getUsername())
                .password(passwordEncoder.encode(req.getPassword()))
                .email(req.getEmail())
                .role(role)
                .status(AccountStatus.ACTIVE)
                .isDeleted(false)
                .build();

        Account saved = accountRepository.save(account);
        log.info("Internal account created successfully with ID [{}] and role [{}]", saved.getId(), targetRoleType);

        AccountInfoRes created = accountMapper.toAccountInfoResponse(saved);
        created.setEmailVerified(saved.getEmailVerifiedAt() != null);
        return created;
    }

    /** Tạo/nâng/đặt lại mật khẩu OWNER: chỉ OWNER, trừ khi chưa có OWNER hoạt động nào (khởi tạo ban đầu). */
    private void requireOwnerOrBootstrap() {
        if (SecurityUtils.hasRole(RoleType.OWNER.name())) {
            return;
        }
        if (accountRepository.countByRole_NameAndStatusAndIsDeletedFalse(RoleType.OWNER, AccountStatus.ACTIVE) > 0L) {
            throw new AppException(ErrorCode.ACCESS_DENIED,
                    "Đã có Chủ cửa hàng: chỉ Chủ cửa hàng được tạo, nâng quyền hoặc đặt lại mật khẩu Chủ cửa hàng.");
        }
    }

    @Override
    @Transactional
    public AccountInfoRes updateAccount(Long id, AccountUpdateReq req) {
        Account account = accountRepository.findById(id)
                .orElseThrow(() -> new AppException(ErrorCode.USER_NOT_FOUND));

        RoleType currentKind = account.getRole() != null ? account.getRole().getName() : null;
        boolean actorIsOwner = SecurityUtils.hasRole(RoleType.OWNER.name());
        if (actorIsOwner && currentKind != RoleType.OWNER && currentKind != RoleType.STAFF) {
            throw new AppException(ErrorCode.ACCESS_DENIED,
                    "Chủ cửa hàng chỉ quản lý tài khoản Chủ cửa hàng và Nhân viên.");
        }
        if (actorIsOwner && req.getRole() == RoleType.SYSTEM_ADMIN) {
            throw new AppException(ErrorCode.ACCESS_DENIED, "Chủ cửa hàng không nâng tài khoản lên Quản trị hệ thống.");
        }
        if (req.getRole() != null && req.getRole() != currentKind
                && (currentKind == RoleType.CUSTOMER || req.getRole() == RoleType.CUSTOMER)) {
            throw new AppException(ErrorCode.ACCESS_DENIED, "Không thể đổi tầng của hoặc sang tài khoản khách hàng.");
        }
        if (StringUtils.hasText(req.getNewPassword()) && currentKind == RoleType.CUSTOMER) {
            throw new AppException(ErrorCode.ACCESS_DENIED,
                    "Không đặt mật khẩu cho tài khoản khách hàng; khách dùng chức năng quên mật khẩu.");
        }
        if ((req.getRole() == RoleType.OWNER && currentKind != RoleType.OWNER)
                || (StringUtils.hasText(req.getNewPassword()) && currentKind == RoleType.OWNER)) {
            requireOwnerOrBootstrap();
        }

        // Tự bảo vệ ở BE (không chỉ ở BFF): Quản trị viên không tự đổi vai trò hay trạng thái của chính mình,
        // để không tự khóa mình hoặc tự hạ quyền làm hệ thống mất Quản trị viên đang hoạt động.
        boolean self = SecurityUtils.getCurrentUsername().map(account.getUsername()::equals).orElse(false);
        if (self) {
            boolean roleChange = req.getRole() != null
                    && (account.getRole() == null || req.getRole() != account.getRole().getName());
            boolean statusChange = req.getStatus() != null && req.getStatus() != account.getStatus();
            if (roleChange || statusChange) {
                throw new AppException(ErrorCode.ACCESS_DENIED,
                        "Không thể đổi vai trò hoặc trạng thái của chính tài khoản đang đăng nhập.");
            }
        }

        if (StringUtils.hasText(req.getEmail()) && !req.getEmail().equals(account.getEmail())) {
            if (accountRepository.existsByEmail(req.getEmail())) {
                throw new AppException(ErrorCode.EMAIL_ALREADY_EXISTS);
            }
            account.setEmail(req.getEmail());
        }

        boolean wasActiveSysAdmin = account.getRole() != null
                && account.getRole().getName() == RoleType.SYSTEM_ADMIN
                && account.getStatus() == AccountStatus.ACTIVE;
        RoleType nextRoleType = req.getRole() != null ? req.getRole()
                : (account.getRole() != null ? account.getRole().getName() : null);
        AccountStatus nextStatus = req.getStatus() != null ? req.getStatus() : account.getStatus();
        if (wasActiveSysAdmin && (nextRoleType != RoleType.SYSTEM_ADMIN || nextStatus != AccountStatus.ACTIVE)) {
            if (accountRepository.countByRole_NameAndStatusAndIsDeletedFalse(RoleType.SYSTEM_ADMIN, AccountStatus.ACTIVE) == 1L) {
                throw new AppException(ErrorCode.DELETE_NOT_ALLOWED,
                        "Không thể hạ quyền hoặc khóa Quản trị hệ thống đang hoạt động cuối cùng.");
            }
        }

        if (req.getStatus() != null) {
            account.setStatus(req.getStatus());
        }

        if (req.getRole() != null) {
            if (req.getRole() != RoleType.STAFF
                    && req.getRole() != RoleType.OWNER
                    && req.getRole() != RoleType.SYSTEM_ADMIN) {
                throw new AppException(ErrorCode.INVALID_REQUEST,
                        "Chỉ được đổi tầng tài khoản giữa Nhân viên, Chủ cửa hàng và Quản trị hệ thống.");
            }
            Role role = roleRepository.findByName(req.getRole())
                    .orElseThrow(() -> new AppException(ErrorCode.ROLE_NOT_FOUND));
            account.setRole(role);
            if (req.getRole() != RoleType.STAFF && staffRoleRepository != null && account.getId() != null) {
                staffRoleRepository.deleteAllUserRolesForAccount(account.getId());
            }
        }

        if (StringUtils.hasText(req.getNewPassword())) {
            account.setPassword(passwordEncoder.encode(req.getNewPassword()));
            // Mật khẩu do quản trị đặt: mọi phiên đang mở phải chết.
            account.setTokenVersion(account.getTokenVersion() == null ? 1L : account.getTokenVersion() + 1);
        }

        Account updated = accountRepository.save(account);
        log.info("Updated account ID [{}] successfully", id);

        AccountInfoRes updatedRes = accountMapper.toAccountInfoResponse(updated);
        updatedRes.setEmailVerified(updated.getEmailVerifiedAt() != null);
        return updatedRes;
    }

    @Override
    @Transactional
    public void deleteAccount(Long id, String reason) {
        Account account = accountRepository.findById(id)
                .orElseThrow(() -> new AppException(ErrorCode.USER_NOT_FOUND));

        Long currentAccountId = SecurityUtils.getCurrentUsername()
                .flatMap(accountRepository::findByUsername)
                .map(Account::getId)
                .orElse(null);
        deleteGuards.assertAccountDeletable(id, currentAccountId);

        softDeleteRecorder.mark(account, reason);
        account.setStatus(AccountStatus.DELETED);
        // Token đã cấp trước khi xóa phải chết hẳn: bộ lọc JWT từ chối tài khoản không ACTIVE,
        // và token_version tăng để token cũ cũng không sống lại nếu tài khoản được khôi phục rồi bật.
        account.setTokenVersion(account.getTokenVersion() == null ? 1L : account.getTokenVersion() + 1);
        accountRepository.save(account);

        log.info("Soft deleted account ID [{}]", id);
    }
}
