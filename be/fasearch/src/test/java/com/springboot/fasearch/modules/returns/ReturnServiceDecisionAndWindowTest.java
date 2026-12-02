package com.springboot.fasearch.modules.returns;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.util.ReflectionTestUtils;

import com.springboot.fasearch.common.enums.OrderStatus;
import com.springboot.fasearch.common.enums.PaymentStatus;
import com.springboot.fasearch.common.enums.RoleType;
import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.auth.entity.Account;
import com.springboot.fasearch.modules.inventory.service.impl.InventoryServiceImpl;
import com.springboot.fasearch.modules.loyalty.service.impl.LoyaltyServiceImpl;
import com.springboot.fasearch.modules.order.entity.Order;
import com.springboot.fasearch.modules.order.repository.OrderRepository;
import com.springboot.fasearch.modules.payment.client.StripeCheckoutService;
import com.springboot.fasearch.modules.payment.entity.Invoice;
import com.springboot.fasearch.modules.payment.repository.InvoiceRepository;
import com.springboot.fasearch.modules.returns.ReturnRequests.Decision;
import com.springboot.fasearch.modules.user.entity.Customer;
import com.springboot.fasearch.security.Permission;

class ReturnServiceDecisionAndWindowTest {

    @AfterEach
    void clearAuth() {
        SecurityContextHolder.clearContext();
    }

    private ReturnService newService(JdbcTemplate db, OrderRepository orders, InvoiceRepository invoices) {
        ReturnService service = new ReturnService(
                db, orders, invoices,
                mock(InventoryServiceImpl.class),
                mock(LoyaltyServiceImpl.class),
                mock(StripeCheckoutService.class),
                mock(ApplicationEventPublisher.class), mock(RefundIntentStore.class));
        ReflectionTestUtils.setField(service, "windowDays", 7);
        return service;
    }

    private void stubOrderAndDetail(JdbcTemplate db, OrderRepository orders, InvoiceRepository invoices, String cancelledBy) {
        var account = Account.builder().username("buyer").build();
        var customer = Customer.builder().firstName("An").lastName("Nguyễn").account(account).build();
        var order = Order.builder().id(12L).orderCode("DH12").status(OrderStatus.COMPLETED).customer(customer).details(List.of()).build();
        var invoice = Invoice.builder().status(PaymentStatus.PAID).totalActualPaid(BigDecimal.TEN).build();
        when(orders.findByIdForUpdate(12L)).thenReturn(Optional.of(order));
        when(orders.findById(12L)).thenReturn(Optional.of(order));
        when(invoices.findByOrderId(12L)).thenReturn(Optional.of(invoice));
        when(db.queryForList("select * from order_return where id=?", 7L)).thenReturn(List.of(Map.ofEntries(
                Map.entry("order_id", 12L),
                Map.entry("status", "CANCELLED"),
                Map.entry("cancelled_by", cancelledBy),
                Map.entry("reason", "WRONG_SIZE"),
                Map.entry("created_at", "2026-11-28T12:00:00"),
                Map.entry("refund_amount", BigDecimal.TEN))));
    }

    @Test
    void staffCancelOnCustomerWithdrawnRequestThrows409Conflict() {
        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated("staff", null,
                        List.of(new SimpleGrantedAuthority("ROLE_STAFF"))));
        var db = mock(JdbcTemplate.class);
        var orders = mock(OrderRepository.class);
        var invoices = mock(InvoiceRepository.class);
        stubOrderAndDetail(db, orders, invoices, RoleType.CUSTOMER.name());
        var service = newService(db, orders, invoices);

        assertThatThrownBy(() -> service.decide(7L, new Decision("CANCEL", "Nhân viên hủy")))
                .isInstanceOf(AppException.class)
                .satisfies(ex -> assertThat(((AppException) ex).getErrorCode()).isEqualTo(ErrorCode.DATA_CONFLICT))
                .hasMessageContaining("khách hàng hủy");
        verify(db, never()).update(anyString(), any(Object[].class));
    }

    @Test
    void staffCancelOnStaffCancelledRequestRemainsIdempotent() {
        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated("staff", null,
                        List.of(new SimpleGrantedAuthority("ROLE_STAFF"))));
        var db = mock(JdbcTemplate.class);
        var orders = mock(OrderRepository.class);
        var invoices = mock(InvoiceRepository.class);
        stubOrderAndDetail(db, orders, invoices, RoleType.STAFF.name());
        var service = newService(db, orders, invoices);

        var detail = service.decide(7L, new Decision("CANCEL", "retry"));
        assertThat(detail).containsEntry("status", "CANCELLED").containsEntry("cancelledBy", "STAFF");
        verify(db, never()).update(anyString(), any(Object[].class));
    }

    @Test
    void returnWindowAllows5MinuteUpperSkewAndKeeps7DayLowerBoundStrict() {
        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated("buyer", null,
                        List.of(new SimpleGrantedAuthority("ROLE_CUSTOMER"))));
        var db = mock(JdbcTemplate.class);
        var orders = mock(OrderRepository.class);
        var invoices = mock(InvoiceRepository.class);
        var account = Account.builder().username("buyer").build();
        var customer = Customer.builder().account(account).build();
        var order = Order.builder().id(12L).status(OrderStatus.COMPLETED).customer(customer).details(List.of()).build();
        var invoice = Invoice.builder().status(PaymentStatus.PAID).totalActualPaid(BigDecimal.TEN).build();
        when(orders.findById(12L)).thenReturn(Optional.of(order));
        when(invoices.findByOrderId(12L)).thenReturn(Optional.of(invoice));
        when(db.queryForObject(any(), eq(Boolean.class), anyInt(), eq(12L))).thenReturn(Boolean.TRUE);
        when(db.queryForObject(any(), eq(BigDecimal.class), eq(12L))).thenReturn(BigDecimal.ZERO);

        var service = newService(db, orders, invoices);
        service.customerOrder(12L);

        ArgumentCaptor<String> sql = ArgumentCaptor.forClass(String.class);
        verify(db).queryForObject(sql.capture(), eq(Boolean.class), eq(7), eq(12L));
        assertThat(sql.getValue())
                .contains("completed_at <= localtimestamp + interval '5 minutes'")
                .contains("completed_at >= localtimestamp - make_interval(days => ?)");
    }

    @Test
    void reviewModerateDescriptionCoversReplies() {
        assertThat(Permission.REVIEW_MODERATE.label()).contains("phản hồi");
    }
}
