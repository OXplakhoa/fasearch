package com.springboot.fasearch.modules.order;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.lang.reflect.Method;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.springboot.fasearch.common.enums.OrderStatus;
import com.springboot.fasearch.modules.auth.service.impl.InMemoryRateLimiter;
import com.springboot.fasearch.modules.inventory.repository.InventoryRepository;
import com.springboot.fasearch.modules.khuyenmai.service.interfaces.CheckoutBenefitService;
import com.springboot.fasearch.modules.loyalty.service.interfaces.LoyaltyService;
import com.springboot.fasearch.modules.order.dto.response.OrderDetailRes;
import com.springboot.fasearch.modules.order.dto.response.OrderRes;
import com.springboot.fasearch.modules.order.entity.CheckoutPaymentMode;
import com.springboot.fasearch.modules.order.entity.Order;
import com.springboot.fasearch.modules.order.entity.OrderDetail;
import com.springboot.fasearch.modules.order.entity.OrderDetailId;
import com.springboot.fasearch.modules.order.repository.CartItemRepository;
import com.springboot.fasearch.modules.order.repository.CartRepository;
import com.springboot.fasearch.modules.order.repository.CheckoutIdempotencyRepository;
import com.springboot.fasearch.modules.order.repository.OrderRepository;
import com.springboot.fasearch.modules.order.service.impl.OrderServiceImpl;
import com.springboot.fasearch.modules.order.service.interfaces.ShippingService;
import com.springboot.fasearch.modules.payment.repository.InvoiceRepository;
import com.springboot.fasearch.modules.product.entity.Product;
import com.springboot.fasearch.modules.product.entity.ProductVariant;
import com.springboot.fasearch.modules.product.repository.ProductVariantRepository;
import com.springboot.fasearch.modules.user.entity.Customer;
import com.springboot.fasearch.modules.user.repository.EmployeeRepository;
import com.springboot.fasearch.modules.user.repository.UserRepository;
import com.springboot.fasearch.shared.PageResponse;

/** The locked checkout payment mode is exposed so the order page can show the real method and the only accepted repay channel. */
class OrderCheckoutPaymentModeTest {

    private OrderServiceImpl service(OrderRepository orders, InvoiceRepository invoices, UserRepository users) {
        return new OrderServiceImpl(orders, invoices, mock(CartRepository.class),
                mock(CartItemRepository.class), users, mock(EmployeeRepository.class),
                mock(InventoryRepository.class), mock(ProductVariantRepository.class),
                mock(CheckoutBenefitService.class), mock(ShippingService.class), mock(LoyaltyService.class),
                mock(CheckoutIdempotencyRepository.class), mock(com.springboot.fasearch.modules.payment.service.impl.CancelledOrderStripeExpiry.class),
                mock(com.springboot.fasearch.modules.order.service.impl.OrderItemHistoryBuilder.class),
                mock(org.springframework.context.ApplicationEventPublisher.class),
                mock(com.springboot.fasearch.modules.sale.service.SalePricingService.class),
                mock(com.springboot.fasearch.modules.payment.repository.PaymentAttemptRepository.class),
                mock(com.springboot.fasearch.modules.returns.ReturnService.class),
                mock(com.springboot.fasearch.modules.order.service.impl.OrderStatusHistory.class), new InMemoryRateLimiter());
    }

    private void as(String username, String role) {
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(username, "x",
                com.springboot.fasearch.security.TestAuthorities.forRole(role)));
    }

    @AfterEach void clearAuth() { SecurityContextHolder.clearContext(); }

    private Order order(Long id, CheckoutPaymentMode mode) {
        Order o = Order.builder().id(id).orderCode("DH-" + id).status(OrderStatus.PENDING)
                .shippingFee(new BigDecimal("30000")).discountAmount(BigDecimal.ZERO)
                .pointsDiscount(BigDecimal.ZERO).redeemedPoints(0).totalAmount(new BigDecimal("129000"))
                .checkoutPaymentMode(mode).build();
        Product product = Product.builder().id(5L).productName("Áo").price(new BigDecimal("99000")).build();
        OrderDetail line = OrderDetail.builder().id(new OrderDetailId(null, 5L))
                .variant(ProductVariant.builder().id(5L).product(product).build())
                .quantity(1).unitPrice(new BigDecimal("99000"))
                .discountAmount(BigDecimal.ZERO).pointsDiscountAmount(BigDecimal.ZERO).build();
        line.setOrder(o);
        o.setDetails(new ArrayList<>(List.of(line)));
        return o;
    }

    @ParameterizedTest
    @EnumSource(CheckoutPaymentMode.class)
    void customerDetailExposesLockedMode(CheckoutPaymentMode mode) throws Exception {
        OrderRepository orders = mock(OrderRepository.class);
        InvoiceRepository invoices = mock(InvoiceRepository.class);
        UserRepository users = mock(UserRepository.class);
        Customer customer = Customer.builder().id(61L).firstName("Tran").lastName("Test").phoneNumber("0911000000").build();
        Order o = order(70L, mode);
        o.setCustomer(customer);
        when(orders.findById(70L)).thenReturn(Optional.of(o));
        when(users.findByAccount_Username("cust")).thenReturn(Optional.of(customer));
        when(invoices.findByOrderId(70L)).thenReturn(Optional.empty());
        as("cust", "CUSTOMER");

        OrderDetailRes res = service(orders, invoices, users).getOrderById(70L);

        assertThat(res.getCheckoutPaymentMode()).isEqualTo(mode);
        assertThat(res.getPaymentStatus()).isNull();
        assertThat(new ObjectMapper().findAndRegisterModules().writeValueAsString(res))
                .contains("\"checkoutPaymentMode\":\"" + mode.name() + "\"");
    }

    @Test
    void legacyOrderWithoutModeStaysNull() throws Exception {
        Method mapToDetail = OrderServiceImpl.class.getDeclaredMethod("mapToOrderDetailRes", Order.class);
        mapToDetail.setAccessible(true);
        OrderDetailRes res = (OrderDetailRes) mapToDetail.invoke(
                service(mock(OrderRepository.class), mock(InvoiceRepository.class), mock(UserRepository.class)), order(71L, null));
        assertThat(res.getCheckoutPaymentMode()).isNull();
    }

    @Test
    void checkoutResponseAndListExposeMode() throws Exception {
        Method toOrderRes = OrderServiceImpl.class.getDeclaredMethod("toOrderRes", Order.class, boolean.class);
        toOrderRes.setAccessible(true);
        OrderRes created = (OrderRes) toOrderRes.invoke(
                service(mock(OrderRepository.class), mock(InvoiceRepository.class), mock(UserRepository.class)),
                order(72L, CheckoutPaymentMode.STRIPE), false);
        assertThat(created.getCheckoutPaymentMode()).isEqualTo(CheckoutPaymentMode.STRIPE);

        OrderRepository orders = mock(OrderRepository.class);
        when(orders.findAll(any(Specification.class), any(org.springframework.data.domain.Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(order(73L, CheckoutPaymentMode.VNPAY), order(74L, null)), PageRequest.of(0, 10), 2));
        as("admin", "ADMIN");
        PageResponse<OrderRes> page = service(orders, mock(InvoiceRepository.class), mock(UserRepository.class))
                .getOrders(PageRequest.of(0, 10), null, null, null, null, null, null);
        assertThat(page.getContent()).extracting(OrderRes::getCheckoutPaymentMode)
                .containsExactly(CheckoutPaymentMode.VNPAY, null);
    }
}
