package com.springboot.fasearch.modules.returns;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

import com.springboot.fasearch.common.enums.PaymentStatus;
import com.springboot.fasearch.modules.inventory.service.impl.InventoryServiceImpl;
import com.springboot.fasearch.modules.loyalty.service.impl.LoyaltyServiceImpl;
import com.springboot.fasearch.modules.order.entity.Order;
import com.springboot.fasearch.modules.order.repository.OrderRepository;
import com.springboot.fasearch.modules.payment.client.StripeCheckoutService;
import com.springboot.fasearch.modules.payment.entity.Invoice;
import com.springboot.fasearch.modules.payment.repository.InvoiceRepository;
import com.springboot.fasearch.modules.user.entity.Customer;
import com.springboot.fasearch.security.SecurityUtils;

class ReturnDemoDetailTest {

    @AfterEach
    void clearSecurityContext() {
        SecurityContextHolder.clearContext();
    }

    @ParameterizedTest
    @ValueSource(booleans = {true, false})
    void detailProjectsPrivateFieldsOnlyForOperationalAccounts(boolean demo) {
        var authorities = demo ? List.of(new SimpleGrantedAuthority("ROLE_STAFF"),
                new SimpleGrantedAuthority(SecurityUtils.DEMO_AUTHORITY))
                : List.of(new SimpleGrantedAuthority("ROLE_STAFF"));
        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated("operator", null, authorities));

        var db = mock(JdbcTemplate.class);
        var orders = mock(OrderRepository.class);
        var invoices = mock(InvoiceRepository.class);
        var service = new ReturnService(db, orders, invoices, mock(InventoryServiceImpl.class),
                mock(LoyaltyServiceImpl.class), mock(StripeCheckoutService.class),
                mock(ApplicationEventPublisher.class), mock(RefundIntentStore.class));
        var customer = Customer.builder().firstName("Sample").lastName("Customer").phoneNumber("0901234567").build();
        var order = Order.builder().id(12L).orderCode("DH12").customer(customer).build();
        var invoice = Invoice.builder().status(PaymentStatus.PAID).totalActualPaid(BigDecimal.TEN).build();
        when(orders.findById(12L)).thenReturn(Optional.of(order));
        when(invoices.findByOrderId(12L)).thenReturn(Optional.of(invoice));
        when(db.queryForList(eq("select * from order_return where id=?"), eq(7L))).thenReturn(List.of(Map.ofEntries(
                Map.entry("order_id", 12L), Map.entry("status", "REFUNDED"), Map.entry("reason", "OTHER"),
                Map.entry("created_at", "2026-11-28T12:00:00"), Map.entry("refund_amount", BigDecimal.TEN),
                Map.entry("note", "Private customer note"), Map.entry("rejection_reason", "Private rejection"),
                Map.entry("cancel_reason", "Private cancellation"), Map.entry("refund_id", "Private reference"),
                Map.entry("refund_actor", "private_operator"), Map.entry("refund_note", "Private refund note"),
                Map.entry("points_shortfall", 12))));

        Map<String, Object> safeHistory = new LinkedHashMap<>();
        safeHistory.put("status", "REFUNDED");
        safeHistory.put("occurredAt", "2026-11-28T12:01:00");
        safeHistory.put("note", null);
        Map<String, Object> privateHistory = Map.of("status", "REFUNDED", "occurredAt", "2026-11-28T12:01:00",
                "actor", "private_operator", "note", "Private history note");
        String historySuffix = "to_char(occurred_at,'YYYY-MM-DD\"T\"HH24:MI:SS') as \"occurredAt\""
                + " from order_return_history where return_id=? order by id";
        when(db.queryForList(eq("select status,null as note," + historySuffix), eq(7L)))
                .thenReturn(List.of(safeHistory));
        when(db.queryForList(eq("select status,actor,note," + historySuffix), eq(7L)))
                .thenReturn(List.of(privateHistory));
        String photosSql = "select position from order_return_photo where return_id=? order by position";
        when(db.queryForList(eq(photosSql), eq(7L))).thenReturn(List.of(Map.of("position", 0)));

        var result = service.detail(7L, false);

        assertThat(result).containsEntry("status", "REFUNDED").containsEntry("refundAmount", BigDecimal.TEN);
        if (demo) {
            assertThat(result).containsEntry("customerName", "S*** C***").containsEntry("customerPhone", "090****567");
            for (String key : List.of("note", "cancelReason", "rejectionReason", "refundId", "pointsShortfall")) {
                assertThat(result).containsEntry(key, null);
            }
            assertThat(result).doesNotContainKeys("refundActor", "refundNote", "refundAttempts");
            assertThat(result).containsEntry("history", List.of(safeHistory)).containsEntry("photos", List.of());
            verify(db, never()).queryForList(eq(photosSql), eq(7L));
        } else {
            assertThat(result).containsEntry("customerName", "Sample Customer")
                    .containsEntry("note", "Private customer note").containsEntry("refundActor", "private_operator")
                    .containsEntry("refundId", "Private reference").containsEntry("refundNote", "Private refund note")
                    .containsEntry("pointsShortfall", 12)
                    .containsEntry("history", List.of(privateHistory)).containsEntry("photos", List.of(0L));
        }
    }
}
