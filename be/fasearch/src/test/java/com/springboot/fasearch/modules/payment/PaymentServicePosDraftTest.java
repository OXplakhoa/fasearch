package com.springboot.fasearch.modules.payment;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

import com.springboot.fasearch.common.enums.OrderStatus;
import com.springboot.fasearch.common.enums.PaymentMethodType;
import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.inventory.service.impl.StockMutationService;
import com.springboot.fasearch.modules.khuyenmai.service.interfaces.CheckoutBenefitService;
import com.springboot.fasearch.modules.loyalty.service.interfaces.LoyaltyService;
import com.springboot.fasearch.modules.order.entity.Order;
import com.springboot.fasearch.modules.order.entity.OrderDetail;
import com.springboot.fasearch.modules.order.entity.OrderDetailId;
import com.springboot.fasearch.modules.order.repository.OrderRepository;
import com.springboot.fasearch.modules.order.service.impl.OrderStatusHistory;
import com.springboot.fasearch.modules.payment.dto.request.PaymentCalculateReq;
import com.springboot.fasearch.modules.payment.dto.request.PaymentProcessReq;
import com.springboot.fasearch.modules.payment.dto.response.PaymentCalculationRes;
import com.springboot.fasearch.modules.payment.entity.PaymentMethod;
import com.springboot.fasearch.modules.payment.repository.InvoiceRepository;
import com.springboot.fasearch.modules.payment.repository.PaymentAttemptRepository;
import com.springboot.fasearch.modules.payment.repository.PaymentMethodRepository;
import com.springboot.fasearch.modules.payment.repository.PaymentRepository;
import com.springboot.fasearch.modules.payment.service.impl.PaymentServiceImpl;
import com.springboot.fasearch.modules.product.entity.Product;
import com.springboot.fasearch.modules.product.entity.ProductVariant;
import com.springboot.fasearch.modules.sale.service.SalePricingService;
import com.springboot.fasearch.modules.user.repository.EmployeeRepository;
import com.springboot.fasearch.modules.user.repository.UserRepository;

@ExtendWith(MockitoExtension.class)
class PaymentServicePosDraftTest {

    private static final String FINGERPRINT = "a".repeat(64);

    @Mock private OrderRepository orderRepository;
    @Mock private UserRepository userRepository;
    @Mock private EmployeeRepository employeeRepository;
    @Mock private PaymentMethodRepository paymentMethodRepository;
    @Mock private InvoiceRepository invoiceRepository;
    @Mock private PaymentRepository paymentRepository;
    @Mock private StockMutationService stockMutationService;
    @Mock private PaymentAttemptRepository attemptRepository;
    @Mock private CheckoutBenefitService checkoutBenefitService;
    @Mock private LoyaltyService loyaltyService;
    @Mock private SalePricingService salePricing;
    @Mock private OrderStatusHistory statusHistory;

    private PaymentServiceImpl service;

    @BeforeEach
    void setUp() {
        service = new PaymentServiceImpl(orderRepository, userRepository, employeeRepository,
                paymentMethodRepository, invoiceRepository, paymentRepository, stockMutationService,
                attemptRepository, checkoutBenefitService, loyaltyService, salePricing, statusHistory);
        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated("cashier", null, List.of(
                        new SimpleGrantedAuthority("ROLE_STAFF"),
                        new SimpleGrantedAuthority("PERM_POS_USE"))));
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    private static Order openPosDraft() {
        Product product = Product.builder().id(1L).price(new BigDecimal("100000.00")).build();
        ProductVariant variant = ProductVariant.builder().id(10L).product(product).build();
        Order order = Order.builder()
                .id(55L)
                .orderCode("POS-20261130-001")
                .status(OrderStatus.DRAFT)
                .orderDate(LocalDateTime.now())
                .totalAmount(new BigDecimal("70000.00"))
                .build();
        OrderDetail detail = OrderDetail.builder()
                .id(new OrderDetailId(55L, 10L))
                .order(order)
                .variant(variant)
                .quantity(1)
                .unitPrice(new BigDecimal("70000.00"))
                .saleItemId(99L)
                .build();
        order.setDetails(List.of(detail));
        return order;
    }

    @Test
    void posDraftRejectsMissingOrBlankQuoteFingerprintWithoutBenefits() {
        Order draft = openPosDraft();
        when(orderRepository.findByIdForUpdate(55L)).thenReturn(Optional.of(draft));
        when(invoiceRepository.findByOrderId(55L)).thenReturn(Optional.empty());

        for (String fp : new String[] { null, "   " }) {
            PaymentProcessReq req = PaymentProcessReq.builder()
                    .intent(PaymentProcessReq.Intent.POS)
                    .orderId(55L)
                    .paymentMethodCode(PaymentMethodType.CASH)
                    .amountPaid(new BigDecimal("70000.00"))
                    .quoteFingerprint(fp)
                    .build();

            AppException error = assertThrows(AppException.class, () -> service.processPayment(req));
            assertEquals(ErrorCode.INVALID_REQUEST, error.getErrorCode());
            assertTrue(error.getMessage().contains("báo giá"));
        }

        verifyNoInteractions(stockMutationService, salePricing, checkoutBenefitService, loyaltyService);
        verify(invoiceRepository, never()).save(any());
        verify(paymentRepository, never()).save(any());
        verify(orderRepository, never()).save(any());
    }

    @Test
    void posDraftQuotaClaimFailureAfterRepriceAbortsBeforeInvoiceAndCompletion() {
        Order draft = openPosDraft();
        when(orderRepository.findByIdForUpdate(55L)).thenReturn(Optional.of(draft));
        when(invoiceRepository.findByOrderId(55L)).thenReturn(Optional.empty());
        when(employeeRepository.findByAccount_Username("cashier")).thenReturn(Optional.empty());
        when(paymentMethodRepository.findByTypeAndStatus(PaymentMethodType.CASH, "ACTIVE"))
                .thenReturn(Optional.of(PaymentMethod.builder().id(1L).type(PaymentMethodType.CASH).status("ACTIVE").build()));

        LoyaltyService.QuoteSnapshot loyaltySnapshot = new LoyaltyService.QuoteSnapshot(
                0, BigDecimal.ZERO.setScale(2), Map.of(), 0, null, "DISABLED", null, null, null, null, null);
        CheckoutBenefitService.Application application = new CheckoutBenefitService.Application(
                null, null, Map.of(), BigDecimal.ZERO.setScale(2), FINGERPRINT, loyaltySnapshot);
        when(checkoutBenefitService.preparePosPayment(draft.getDetails(), null, null, 0, FINGERPRINT))
                .thenReturn(application);
        doThrow(new AppException(ErrorCode.QUOTE_CHANGED)).when(salePricing).claimPricedLines(draft.getDetails());

        PaymentProcessReq req = PaymentProcessReq.builder()
                .intent(PaymentProcessReq.Intent.POS)
                .orderId(55L)
                .paymentMethodCode(PaymentMethodType.CASH)
                .amountPaid(new BigDecimal("70000.00"))
                .quoteFingerprint(FINGERPRINT)
                .build();

        AppException error = assertThrows(AppException.class, () -> service.processPayment(req));
        assertEquals(ErrorCode.QUOTE_CHANGED, error.getErrorCode());
        assertEquals(OrderStatus.DRAFT, draft.getStatus());

        InOrder order = inOrder(salePricing, stockMutationService);
        order.verify(salePricing).repriceLines(draft.getDetails());
        order.verify(stockMutationService).applyPhysicalChanges(Map.of(10L, -1L), false);
        order.verify(salePricing).claimPricedLines(draft.getDetails());

        verify(orderRepository, never()).save(any());
        verify(invoiceRepository, never()).save(any());
        verify(paymentRepository, never()).save(any());
        verify(statusHistory, never()).record(any(), any(), any(), any());
    }

    @Test
    void calculatePaymentHandlesNullTierDiscountWithoutNpe() {
        Order order = openPosDraft();
        order.setStatus(OrderStatus.PENDING);
        order.setTierDiscount(null);
        order.setShippingFee(new BigDecimal("25000.00"));
        when(orderRepository.findById(55L)).thenReturn(Optional.of(order));

        PaymentCalculateReq req = PaymentCalculateReq.builder()
                .orderId(55L)
                .build();
        PaymentCalculationRes res = service.calculatePayment(req);

        assertEquals(0, BigDecimal.ZERO.compareTo(res.getTierDiscount()));
        assertEquals(0, new BigDecimal("95000.00").compareTo(res.getFinalAmount()));
    }
}
