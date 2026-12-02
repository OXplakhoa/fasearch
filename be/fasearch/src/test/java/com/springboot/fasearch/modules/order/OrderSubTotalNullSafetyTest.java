package com.springboot.fasearch.modules.order;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

import com.springboot.fasearch.common.enums.OrderStatus;
import com.springboot.fasearch.modules.order.dto.response.OrderRes;
import com.springboot.fasearch.modules.order.entity.Order;
import com.springboot.fasearch.modules.order.repository.OrderRepository;
import com.springboot.fasearch.modules.order.service.impl.OrderServiceImpl;
import com.springboot.fasearch.modules.payment.repository.InvoiceRepository;
import com.springboot.fasearch.shared.PageResponse;

@ExtendWith(MockitoExtension.class)
class OrderSubTotalNullSafetyTest {

    @Mock private OrderRepository orderRepository;
    @Mock private InvoiceRepository invoiceRepository;
    @InjectMocks private OrderServiceImpl orderService;

    @AfterEach
    void clearSecurityContext() {
        SecurityContextHolder.clearContext();
    }

    @Test
    @SuppressWarnings("unchecked")
    void getOrdersHandlesNullTierDiscountWithoutNpe() {
        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated("staff", null, List.of(
                        new SimpleGrantedAuthority("ROLE_STAFF"),
                        new SimpleGrantedAuthority("PERM_ORDER_VIEW"))));

        Order order = Order.builder()
                .id(88L)
                .orderCode("DH-NULL-SUB")
                .orderDate(LocalDateTime.of(2026, 11, 7, 10, 0))
                .status(OrderStatus.PENDING)
                .totalAmount(new BigDecimal("125000.00"))
                .shippingFee(new BigDecimal("25000.00"))
                .discountAmount(BigDecimal.ZERO)
                .pointsDiscount(BigDecimal.ZERO)
                .tierDiscount(null)
                .build();

        when(orderRepository.findAll(any(Specification.class), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(order)));
        when(invoiceRepository.findByOrderIds(any())).thenReturn(List.of());

        PageResponse<OrderRes> page = orderService.getOrders(PageRequest.of(0, 10), null, null, null, null, null, null, null);

        assertEquals(1, page.getContent().size());
        assertEquals(0, new BigDecimal("100000.00").compareTo(page.getContent().getFirst().getSubTotal()));
    }
}
