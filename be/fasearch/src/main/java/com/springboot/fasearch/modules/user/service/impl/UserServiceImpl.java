package com.springboot.fasearch.modules.user.service.impl;

import com.springboot.fasearch.common.util.LogMask;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import com.springboot.fasearch.common.enums.AccountStatus;
import com.springboot.fasearch.common.enums.RoleType;
import com.springboot.fasearch.common.search.SearchTextNormalizer;
import com.springboot.fasearch.common.softdelete.SoftDeleteRecorder;
import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.user.dto.request.CustomerCreateReq;
import com.springboot.fasearch.modules.user.dto.request.CustomerUpdateReq;
import com.springboot.fasearch.modules.user.dto.response.CustomerRes;
import com.springboot.fasearch.modules.user.entity.Customer;
import com.springboot.fasearch.modules.user.entity.MembershipTier;
import com.springboot.fasearch.modules.user.mapper.UserMapper;
import com.springboot.fasearch.modules.user.repository.CustomerSpecifications;
import com.springboot.fasearch.modules.user.repository.MembershipTierRepository;
import com.springboot.fasearch.modules.user.repository.UserRepository;
import com.springboot.fasearch.modules.loyalty.service.interfaces.LoyaltyService;
import com.springboot.fasearch.modules.trash.service.impl.DeleteGuards;
import com.springboot.fasearch.modules.auth.entity.Account;
import com.springboot.fasearch.modules.auth.repository.AccountRepository;
import com.springboot.fasearch.modules.payment.entity.Invoice;
import com.springboot.fasearch.common.enums.PaymentStatus;
import com.springboot.fasearch.modules.user.service.interfaces.UserService;
import com.springboot.fasearch.security.DemoPiiMasker;
import com.springboot.fasearch.security.Permission;
import com.springboot.fasearch.security.SecurityUtils;
import com.springboot.fasearch.shared.PageResponse;
import com.springboot.fasearch.shared.PageableSortSanitizer;

import jakarta.persistence.criteria.Join;
import jakarta.persistence.criteria.JoinType;
import jakarta.persistence.criteria.Predicate;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

@Slf4j
@Service
@RequiredArgsConstructor
public class UserServiceImpl implements UserService {

    private static final Set<String> ALLOWED_CUSTOMER_SORTS = Set.of("id", "firstName", "lastName", "accumulatePoint");
    private static final Set<String> DEMO_CUSTOMER_SORTS = Set.of("id");
    private static final Sort DEFAULT_CUSTOMER_SORT = Sort.by(Sort.Direction.DESC, "id");

    private final UserRepository userRepository;
    private final AccountRepository accountRepository;
    private final MembershipTierRepository membershipTierRepository;
    private final UserMapper userMapper;
    private final LoyaltyService loyaltyService;
    private final DeleteGuards deleteGuards;
    private final SoftDeleteRecorder softDeleteRecorder;

    @Override
    @Transactional(readOnly = true)
    public CustomerRes getCustomerById(Long id) {
        Customer customer = userRepository.findById(id)
                .orElseThrow(() -> new AppException(ErrorCode.CUSTOMER_NOT_FOUND));

        // RBAC check: Customers can only view their own profile
        verifyCustomerOwnership(customer, id, "access", Permission.CUSTOMER_VIEW);

        CustomerRes response = userMapper.toCustomerResponse(customer);
        loyaltyService.enrichCustomerProfile(response, customer);
        String ownerUsername = customer.getAccount() != null ? customer.getAccount().getUsername() : null;
        DemoPiiMasker.maskCustomer(response, ownerUsername);
        return response;
    }

    @Override
    @Transactional(readOnly = true)
    public PageResponse<CustomerRes> getCustomers(Pageable pageable, String keyword, Long tierId, Long salesTierId,
            com.springboot.fasearch.common.enums.AccountStatus accountStatus) {
        Specification<Customer> spec = CustomerSpecifications.list(
                keyword, tierId, salesTierId, accountStatus, membershipTierRepository);

        Pageable safePageable = PageableSortSanitizer.sanitize(
                pageable, ALLOWED_CUSTOMER_SORTS, DEMO_CUSTOMER_SORTS, DEFAULT_CUSTOMER_SORT);
        Page<Customer> customerPage = userRepository.findAll(spec, safePageable);
        Page<CustomerRes> responsePage = customerPage.map(customer -> {
            CustomerRes response = userMapper.toCustomerResponse(customer);
            loyaltyService.enrichCustomerProfile(response, customer);
            String ownerUsername = customer.getAccount() != null ? customer.getAccount().getUsername() : null;
            DemoPiiMasker.maskCustomer(response, ownerUsername);
            return response;
        });

        return PageResponse.from(responsePage);
    }

    @Override
    @Transactional
    public CustomerRes createCustomer(CustomerCreateReq req) {
        if (userRepository.findByPhoneNumber(req.getPhoneNumber()).isPresent()) {
            throw new AppException(ErrorCode.PHONE_NUMBER_ALREADY_EXISTS);
        }

        Customer customer = userMapper.toCustomer(req);
        customer.setAccumulatePoint(0);
        customer.setSalesHistoryComplete(true);
        customer.setIsDeleted(false);

        // Assign default membership tier (thresholdPoint = 0)
        membershipTierRepository.findFirstByOrderByThresholdPointAsc()
                .ifPresent(customer::setMembershipTier);

        Customer savedCustomer = userRepository.save(customer);
        log.info("Created customer successfully with ID: {}", savedCustomer.getId());

        return userMapper.toCustomerResponse(savedCustomer);
    }

    @Override
    @Transactional
    public CustomerRes updateCustomer(Long id, CustomerUpdateReq req) {
        Customer customer = userRepository.findByIdForUpdate(id)
                .orElseThrow(() -> new AppException(ErrorCode.CUSTOMER_NOT_FOUND));

        // RBAC check: Customers can only update their own profile
        verifyCustomerOwnership(customer, id, "update", Permission.CUSTOMER_EDIT);

        // Validate phone number uniqueness if modified
        if (StringUtils.hasText(req.getPhoneNumber()) && !req.getPhoneNumber().equals(customer.getPhoneNumber())) {
            if (userRepository.findByPhoneNumber(req.getPhoneNumber()).isPresent()) {
                throw new AppException(ErrorCode.PHONE_NUMBER_ALREADY_EXISTS);
            }
        }

        com.springboot.fasearch.modules.order.service.impl.ShippingServiceImpl.validateCoordinates(
                req.getDeliveryLatitude(), req.getDeliveryLongitude());
        boolean clearDeliveryLocation = Boolean.TRUE.equals(req.getClearDeliveryLocation());
        if (clearDeliveryLocation && req.getDeliveryLatitude() != null) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Chọn ghim mới hoặc bỏ ghim hiện tại.");
        }
        boolean addressChanged = req.getAddress() != null && !java.util.Objects.equals(req.getAddress(), customer.getAddress());
        if (req.getDeliveryLatitude() == null && (clearDeliveryLocation || addressChanged)) {
            customer.setDeliveryLatitude(null);
            customer.setDeliveryLongitude(null);
        }
        // Partial update: ignore null fields
        userMapper.updateCustomerFromReq(req, customer);

        Customer updatedCustomer = userRepository.save(customer);
        log.info("Updated customer profile for ID: {}", updatedCustomer.getId());

        return userMapper.toCustomerResponse(updatedCustomer);
    }

    @Override
    @Transactional
    public void deleteCustomer(Long id, String reason) {
        Customer customer = userRepository.findById(id)
                .orElseThrow(() -> new AppException(ErrorCode.CUSTOMER_NOT_FOUND));

        deleteGuards.assertCustomerDeletable(id);

        // Hồ sơ còn tài khoản đăng nhập liên kết: nếu tài khoản vẫn ACTIVE thì phiên đăng nhập sống
        // lâu hơn hồ sơ (mọi lời gọi của khách trả CUSTOMER_NOT_FOUND nhưng thông tin đăng nhập vẫn dùng được).
        // Khóa tài khoản khi xóa hồ sơ khách hàng có liên kết tài khoản chỉ dành cho OWNER.
        if (customer.getAccount() != null) {
            if (!SecurityUtils.hasRole(RoleType.OWNER.name())) {
                throw new AppException(ErrorCode.ACCESS_DENIED,
                        "Hồ sơ này có tài khoản đăng nhập liên kết; chỉ Chủ cửa hàng được xóa.");
            }
            Account account = customer.getAccount();
            account.setStatus(AccountStatus.LOCKED);
            account.setTokenVersion(account.getTokenVersion() == null ? 1L : account.getTokenVersion() + 1);
            accountRepository.save(account);
            log.info("Locked linked account ID [{}] for deleted customer ID [{}]", account.getId(), id);
        }

        softDeleteRecorder.mark(customer, reason);
        userRepository.save(customer);

        log.info("Soft deleted customer successfully with ID: {} (moved to trash)", id);
    }

    private void verifyCustomerOwnership(Customer customer, Long customerId, String action, Permission requiredPermission) {
        if (SecurityUtils.hasPermission(requiredPermission)) {
            return;
        }
        if (SecurityUtils.hasRole(RoleType.CUSTOMER.name())) {
            String currentUsername = SecurityUtils.getCurrentUsername()
                    .orElseThrow(() -> new AppException(ErrorCode.UNAUTHENTICATED));

            if (customer.getAccount() == null || !currentUsername.equals(customer.getAccount().getUsername())) {
                log.warn("Customer [{}] attempted to {} customer [{}] without permission", LogMask.identity(currentUsername), action, customerId);
                throw new AppException(ErrorCode.ACCESS_DENIED);
            }
            return;
        }
        throw new AppException(ErrorCode.ACCESS_DENIED);
    }
}
