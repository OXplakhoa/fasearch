package com.springboot.fasearch.modules.order;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.auth.service.impl.InMemoryRateLimiter;
import com.springboot.fasearch.modules.inventory.repository.InventoryRepository;
import com.springboot.fasearch.modules.khuyenmai.service.interfaces.CheckoutBenefitService;
import com.springboot.fasearch.modules.loyalty.dto.response.LoyaltyBalanceResponse;
import com.springboot.fasearch.modules.loyalty.service.interfaces.LoyaltyService;
import com.springboot.fasearch.modules.order.dto.response.PosCustomerRes;
import com.springboot.fasearch.modules.order.repository.CartItemRepository;
import com.springboot.fasearch.modules.order.repository.CartRepository;
import com.springboot.fasearch.modules.order.repository.CheckoutIdempotencyRepository;
import com.springboot.fasearch.modules.order.repository.OrderRepository;
import com.springboot.fasearch.modules.order.service.impl.OrderItemHistoryBuilder;
import com.springboot.fasearch.modules.order.service.impl.OrderServiceImpl;
import com.springboot.fasearch.modules.order.service.impl.OrderStatusHistory;
import com.springboot.fasearch.modules.order.service.interfaces.ShippingService;
import com.springboot.fasearch.modules.payment.repository.InvoiceRepository;
import com.springboot.fasearch.modules.payment.repository.PaymentAttemptRepository;
import com.springboot.fasearch.modules.payment.service.impl.CancelledOrderStripeExpiry;
import com.springboot.fasearch.modules.product.repository.ProductVariantRepository;
import com.springboot.fasearch.modules.returns.ReturnService;
import com.springboot.fasearch.modules.sale.service.SalePricingService;
import com.springboot.fasearch.modules.user.entity.Customer;
import com.springboot.fasearch.modules.user.repository.EmployeeRepository;
import com.springboot.fasearch.modules.user.repository.UserRepository;
import com.springboot.fasearch.security.SecurityUtils;

class PosCustomerRateLimitTest {

    private UserRepository userRepository;
    private LoyaltyService loyaltyService;
    private OrderServiceImpl service;

    @BeforeEach
    void setUp() {
        userRepository = mock(UserRepository.class);
        loyaltyService = mock(LoyaltyService.class);
        service = new OrderServiceImpl(
                mock(OrderRepository.class),
                mock(InvoiceRepository.class),
                mock(CartRepository.class),
                mock(CartItemRepository.class),
                userRepository,
                mock(EmployeeRepository.class),
                mock(InventoryRepository.class),
                mock(ProductVariantRepository.class),
                mock(CheckoutBenefitService.class),
                mock(ShippingService.class),
                loyaltyService,
                mock(CheckoutIdempotencyRepository.class),
                mock(CancelledOrderStripeExpiry.class),
                mock(OrderItemHistoryBuilder.class),
                mock(ApplicationEventPublisher.class),
                mock(SalePricingService.class),
                mock(PaymentAttemptRepository.class),
                mock(ReturnService.class),
                mock(OrderStatusHistory.class),
                new InMemoryRateLimiter());

        Customer customer = Customer.builder().id(5L).firstName("Nguyễn").lastName("An").phoneNumber("0901234567").build();
        when(userRepository.findByPhoneNumber("0901234567")).thenReturn(Optional.of(customer));
        when(userRepository.findByPhoneNumber("0909999999")).thenReturn(Optional.empty());
        when(loyaltyService.customerBalance(5L)).thenReturn(
                LoyaltyBalanceResponse.builder().availablePoints(42).salesTierName("Vàng").build());
    }

    @AfterEach
    void clearAuth() {
        SecurityContextHolder.clearContext();
    }

    private static void loginStaff(String username) {
        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated(username, null,
                        List.of(new SimpleGrantedAuthority("ROLE_STAFF"),
                                new SimpleGrantedAuthority("PERM_POS_USE"))));
    }

    @Test
    void enforcesPerUserRateLimitOf120LookupsPerHourWith429() {
        loginStaff("cashier_a");
        for (int i = 0; i < 60; i++) {
            PosCustomerRes res = service.findPosCustomer("0901234567");
            assertEquals(5L, res.customerId());
            AppException notFound = assertThrows(AppException.class, () -> service.findPosCustomer("0909999999"));
            assertEquals(ErrorCode.CUSTOMER_NOT_FOUND, notFound.getErrorCode());
        }

        AppException limited = assertThrows(AppException.class, () -> service.findPosCustomer("0901234567"));
        assertEquals(ErrorCode.TOO_MANY_REQUESTS, limited.getErrorCode());
        assertEquals(HttpStatus.TOO_MANY_REQUESTS, limited.getErrorCode().getHttpStatus());
        assertEquals(429, limited.getErrorCode().getCode());

        // Another cashier keeps their own bucket.
        loginStaff("cashier_b");
        assertEquals(42, service.findPosCustomer("0901234567").availablePoints());
    }

    @Test
    void looksUpTheExactInternationalPhone() {
        loginStaff("cashier_84");
        String phone = "+84901234567";
        when(userRepository.findByPhoneNumber(phone)).thenReturn(Optional.of(
                Customer.builder().id(5L).firstName("Nguyễn").lastName("An").phoneNumber(phone).build()));
        assertEquals(5L, service.findPosCustomer(phone).customerId());
    }

    @Test
    void rejectsDemoAndInvalidPhoneBeforeRateLimitBucket() {
        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated("demo_manager", null,
                        List.of(new SimpleGrantedAuthority("ROLE_STAFF"),
                                new SimpleGrantedAuthority(SecurityUtils.DEMO_AUTHORITY))));
        AppException demoEx = assertThrows(AppException.class, () -> service.findPosCustomer("0901234567"));
        assertEquals(ErrorCode.DEMO_READ_ONLY, demoEx.getErrorCode());

        loginStaff("cashier_c");
        AppException invalidEx = assertThrows(AppException.class, () -> service.findPosCustomer("abc"));
        assertEquals(ErrorCode.INVALID_REQUEST, invalidEx.getErrorCode());
        AppException nullEx = assertThrows(AppException.class, () -> service.findPosCustomer(null));
        assertEquals(ErrorCode.INVALID_REQUEST, nullEx.getErrorCode());
    }
}
