package com.springboot.fasearch.modules.order;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

import com.springboot.fasearch.common.enums.OrderStatus;
import com.springboot.fasearch.common.enums.PaymentMethodType;
import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.modules.order.dto.request.OrderCancelReq;
import com.springboot.fasearch.modules.order.dto.request.OrderStatusUpdateReq;
import com.springboot.fasearch.modules.order.entity.FulfillmentStop;
import com.springboot.fasearch.modules.order.service.interfaces.OrderService;
import com.springboot.fasearch.modules.payment.client.StripeCheckoutService;
import com.springboot.fasearch.modules.payment.dto.PaymentEventCommand;
import com.springboot.fasearch.modules.payment.dto.request.PaymentAttemptCreateReq;
import com.springboot.fasearch.modules.payment.dto.request.PaymentProcessReq;
import com.springboot.fasearch.modules.payment.dto.request.PaymentReconcileReq;
import com.springboot.fasearch.modules.payment.entity.PaymentProvider;
import com.springboot.fasearch.modules.payment.entity.ProviderEventOutcome;
import com.springboot.fasearch.modules.payment.service.interfaces.PaymentAttemptService;
import com.springboot.fasearch.modules.payment.service.interfaces.PaymentService;
import com.springboot.fasearch.modules.returns.ReturnRequests.Refund;
import com.springboot.fasearch.modules.returns.ReturnService;
import com.springboot.fasearch.security.TestAuthorities;

@SpringBootTest
class OrderSettlementIntegrationTest {

    @Autowired JdbcTemplate db;
    @Autowired OrderService orders;
    @Autowired PaymentService payments;
    @Autowired PaymentAttemptService attempts;
    @Autowired ReturnService returns;
    @MockitoBean StripeCheckoutService stripe;

    record Fixture(long order, long sku, long product, long customer, String username) {}

    @AfterEach
    void clearAuthentication() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void completionRequiresSettlementEvenWithoutBenefitsAndWritesReservedStockOnce() {
        var order = fixture("SHIPPING", "COD", 100000);
        admin();
        assertThatThrownBy(() -> status(order, OrderStatus.COMPLETED)).isInstanceOf(AppException.class);
        stock(order, 10, 2, 8);
        payments.processPayment(cash(order, PaymentProcessReq.Intent.ONLINE_COD, 100000));
        status(order, OrderStatus.COMPLETED);
        stock(order, 8, 0, 8);
        assertThatThrownBy(() -> status(order, OrderStatus.COMPLETED)).isInstanceOf(AppException.class);
        stock(order, 8, 0, 8);
    }

    @Test
    void zeroDueNeedsAnExplicitInvoiceWithoutAPaymentRow() {
        var order = fixture("SHIPPING", "COD", 0);
        admin();
        assertThatThrownBy(() -> status(order, OrderStatus.COMPLETED)).isInstanceOf(AppException.class);
        assertThatThrownBy(() -> payments.processPayment(cash(order, PaymentProcessReq.Intent.ONLINE_COD, 1)))
                .isInstanceOf(AppException.class);
        payments.processPayment(cash(order, PaymentProcessReq.Intent.ONLINE_COD, 0));
        status(order, OrderStatus.COMPLETED);
        assertThat(number("select count(*) from thanh_toan t join hoa_don i on i.ma_hoa_don=t.ma_hoa_don where i.ma_don_hang=?", order.order())).isZero();
    }

    @Test
    void cashPolicyRejectsStageChannelCallerAndPrepaidMode() {
        var pending = fixture("PENDING", "COD", 100000);
        var prepaid = fixture("SHIPPING", "STRIPE", 100000);
        var cod = fixture("SHIPPING", "COD", 100000);
        admin();
        assertThatThrownBy(() -> payments.processPayment(cash(pending, PaymentProcessReq.Intent.ONLINE_COD, 100000)))
                .isInstanceOf(AppException.class);
        assertThatThrownBy(() -> payments.processPayment(cash(prepaid, PaymentProcessReq.Intent.ONLINE_COD, 100000)))
                .isInstanceOf(AppException.class);
        assertThatThrownBy(() -> payments.processPayment(cash(cod, PaymentProcessReq.Intent.POS, 100000)))
                .isInstanceOf(AppException.class);
        authenticate(cod.username(), "CUSTOMER");
        assertThatThrownBy(() -> payments.processPayment(cash(cod, PaymentProcessReq.Intent.ONLINE_COD, 100000)))
                .isInstanceOf(AppException.class);
        assertThat(number("select count(*) from hoa_don where ma_don_hang in (?,?,?)", pending.order(), prepaid.order(), cod.order())).isZero();
    }

    @Test
    void verifiedProviderSettlementMatchesThePersistedModeAndCanDispatch() {
        var order = fixture("PACKING", "VNPAY", 100000);
        var cod = fixture("PENDING", "COD", 100000);
        admin();
        assertThatThrownBy(() -> status(order, OrderStatus.SHIPPING)).isInstanceOf(AppException.class);
        authenticate(cod.username(), "CUSTOMER");
        assertThatThrownBy(() -> attempts.create(attempt(cod, PaymentProvider.VNPAY))).isInstanceOf(AppException.class);
        authenticate(order.username(), "CUSTOMER");
        assertThatThrownBy(() -> attempts.create(attempt(order, PaymentProvider.STRIPE))).isInstanceOf(AppException.class);
        var attempt = attempts.create(attempt(order, PaymentProvider.VNPAY));
        assertThatThrownBy(() -> attempts.create(attempt(order, PaymentProvider.VNPAY))).isInstanceOf(AppException.class);
        attempts.recordProviderEvent(new PaymentEventCommand(PaymentProvider.VNPAY, "event-" + order.order(),
                attempt.getProviderReference(), "a".repeat(64), BigDecimal.valueOf(100000), "VND", ProviderEventOutcome.SUCCESS));
        admin();
        status(order, OrderStatus.SHIPPING);
        status(order, OrderStatus.COMPLETED);
        assertThat(value("select payment_method_code from hoa_don where ma_don_hang=?", order.order())).isEqualTo("VNPAY_QR");
    }

    @Test
    void historicalCashReconciliationNeedsEvidenceAndDoesNotRepostStockOrPoints() {
        var order = fixture("COMPLETED", null, 100000);
        admin();
        assertThat(orders.getOrderById(order.order()).getAdminActions().reconcileCash()).isTrue();
        var proof = new PaymentReconcileReq(order.order(), BigDecimal.valueOf(100000), "Cash receipt FS-123");
        assertThatThrownBy(() -> payments.reconcileCash(new PaymentReconcileReq(order.order(), BigDecimal.ONE, "Shift receipt")))
                .isInstanceOf(AppException.class);
        assertThat(payments.reconcileCash(proof).getNote()).contains("[RECONCILED_CASH]", "FS-123");
        assertThatThrownBy(() -> payments.reconcileCash(proof)).isInstanceOf(AppException.class);
        stock(order, 8, 0, 8);
        assertThat(number("select count(*) from loyalty_ledger_entry where order_id=?", order.order())).isZero();
    }

    @Test
    void failedDeliveryReleasesUnpaidHoldsAndSaleQuota() {
        var order = fixture("SHIPPING", "COD", 100000);
        long voucher = number("insert into ma_giam_gia(ma_code,so_luong_phat_hanh,so_luong_giu_cho) values (?,10,1) returning ma_voucher", UUID.randomUUID().toString());
        db.update("insert into su_dung_voucher(ma_don_hang,ma_voucher,tien_giam,trang_thai) values (?,?,1000,'HELD')", order.order(), voucher);
        db.update("update khach_hang set diem_giu_cho=4 where ma_kh=?", order.customer());
        db.update("insert into loyalty_order_hold(order_id,customer_id,points,status) values (?,?,4,'HELD')", order.order(), order.customer());
        long sale = reserveSale(order);
        admin();
        assertThatThrownBy(() -> orders.cancelOrder(order.order(), stop(FulfillmentStop.FAILED_DELIVERY, false)))
                .isInstanceOf(AppException.class);
        stock(order, 10, 2, 8);
        var result = orders.cancelOrder(order.order(), stop(FulfillmentStop.FAILED_DELIVERY, true));
        assertThat(result.getFulfillmentStop()).isEqualTo(FulfillmentStop.FAILED_DELIVERY);
        assertThat(result.getFulfillmentRefundId()).isNull();
        stock(order, 10, 0, 10);
        assertThat(value("select trang_thai from su_dung_voucher where ma_don_hang=?", order.order())).isEqualTo("RELEASED");
        assertThat(value("select status from loyalty_order_hold where order_id=?", order.order())).isEqualTo("RELEASED");
        assertThat(number("select diem_giu_cho from khach_hang where ma_kh=?", order.customer())).isZero();
        assertThat(number("select sold from sale_campaign_item where id=?", sale)).isZero();
    }

    @Test
    void paidCancellationQueuesOneFullRefundAndLeavesStockAvailable() {
        var order = fixture("PACKING", "STRIPE", 100000);
        db.update("update don_hang set earned_points=8, redeemed_points=4, phi_van_chuyen=20000 where ma_don_hang=?", order.order());
        db.update("insert into hoa_don(ma_don_hang,tong_tien_thuc_tra,trang_thai,payment_method_code) values (?,100000,'PAID','STRIPE')", order.order());
        db.update("""
                insert into payment_attempt(ma_don_hang,provider,provider_session_id,amount,currency,status,idempotency_key,created_at,updated_at)
                values (?,'STRIPE','cs_fixture',100000,'VND','SETTLED',?,now(),now())
                """, order.order(), "stripe-" + order.order());
        long sale = reserveSale(order);
        admin();
        var cancelled = orders.cancelOrder(order.order(), stop(FulfillmentStop.PAID_CANCELLATION, false));
        assertThat(cancelled.getStatus()).isEqualTo(OrderStatus.CANCELLED);
        stock(order, 10, 0, 10);
        long refund = cancelled.getFulfillmentRefundId();
        assertThat(number("select sold from sale_campaign_item where id=?", sale)).isZero();
        assertThat(returns.detail(refund, false).get("refundAmount")).isEqualTo(new BigDecimal("100000.00"));
        var pending = new AppException(com.springboot.fasearch.exception.ErrorCode.PAYMENT_PROVIDER_REJECTED, "Pending");
        when(stripe.refundSession(eq("cs_fixture"), eq(new BigDecimal("100000.00")), eq(new BigDecimal("100000.00")), any(), any()))
                .thenThrow(pending).thenReturn("re_fixture");
        assertThatThrownBy(() -> returns.refund(refund, new Refund(null))).isInstanceOf(AppException.class);
        assertThat(value("select status from order_return where id=?", refund)).isEqualTo("RECEIVED");
        assertThat(value("select trang_thai from don_hang where ma_don_hang=?", order.order())).isEqualTo("CANCELLED");
        var refunded = returns.refund(refund, new Refund(null));
        assertThat(returns.refund(refund, new Refund(null)).get("refundId")).isEqualTo(refunded.get("refundId"));
        verify(stripe, org.mockito.Mockito.times(2)).refundSession(eq("cs_fixture"), eq(new BigDecimal("100000.00")),
                eq(new BigDecimal("100000.00")), any(), any());
        assertThat(value("select trang_thai from hoa_don where ma_don_hang=?", order.order())).isEqualTo("REFUNDED");
        assertThat(value("select trang_thai from don_hang where ma_don_hang=?", order.order())).isEqualTo("CANCELLED");
        assertThat(number("select diem_tich_luy from khach_hang where ma_kh=?", order.customer())).isEqualTo(16);
        stock(order, 10, 0, 10);
    }

    @Test
    void voidAndCashCollectionRaceCannotLeaveAPaidCancellationWithoutARefundTask() throws Exception {
        var order = fixture("SHIPPING", "COD", 100000);
        var start = new CountDownLatch(1);
        try (var workers = Executors.newFixedThreadPool(2)) {
            var collect = workers.submit(() -> {
                admin();
                try {
                    start.await();
                    payments.processPayment(cash(order, PaymentProcessReq.Intent.ONLINE_COD, 100000));
                    return true;
                } catch (AppException rejected) {
                    return false;
                } finally {
                    clearAuthentication();
                }
            });
            var stop = workers.submit(() -> {
                admin();
                try {
                    start.await();
                    return orders.cancelOrder(order.order(), stop(FulfillmentStop.FAILED_DELIVERY, true));
                } finally {
                    clearAuthentication();
                }
            });
            start.countDown();
            boolean paid = collect.get(10, TimeUnit.SECONDS);
            assertThat(stop.get(10, TimeUnit.SECONDS).getFulfillmentRefundId() != null).isEqualTo(paid);
            stock(order, 10, 0, 10);
        }
    }

    private long reserveSale(Fixture order) {
        long campaign = number("""
                insert into sale_campaign(slug,name_vi,name_en,starts_at,ends_at)
                values (?,'Sale','Sale',now()-interval '1 hour',now()+interval '1 hour') returning id
                """, "settlement-" + order.order());
        long sale = number("insert into sale_campaign_item(campaign_id,product_id,percent_off,quota,sold) values (?,?,10,10,2) returning id", campaign, order.product());
        db.update("update ct_don_hang set sale_item_id=? where ma_don_hang=?", sale, order.order());
        return sale;
    }

    private Fixture fixture(String status, String mode, long total) {
        String key = UUID.randomUUID().toString().substring(0, 12);
        String user = "settle_" + key;
        long account = number("""
                insert into tai_khoan(ten_dang_nhap,mat_khau,trang_thai,ma_vai_tro)
                values (?,'test','ACTIVE',(select ma_vai_tro from vai_tro where ten_vai_tro='CUSTOMER')) returning ma_tk
                """, user);
        long customer = number("insert into khach_hang(ten_kh,diem_tich_luy,ma_tk) values ('Fixture',20,?) returning ma_kh", account);
        long product = number("insert into san_pham(ten_sp,gia_ban,trang_thai) values ('Settlement fixture',50000,'ACTIVE') returning ma_sp");
        long sku = number("insert into bien_the_sp(ma_sp,mau_sac,kich_co,ma_vach) values (?,'Đen','M',?) returning ma_sku", product, key);
        boolean completed = "COMPLETED".equals(status);
        db.update("insert into ton_kho(ma_sku,so_luong_vat_ly,so_luong_tam_giu,so_luong_kha_dung) values (?,?,?,8)",
                sku, completed ? 8 : 10, completed ? 0 : 2);
        long order = number("""
                insert into don_hang(ma_kh,ma_don,trang_thai,checkout_payment_mode,phi_van_chuyen,tong_tien)
                values (?,?,?,?,0,?) returning ma_don_hang
                """, customer, "DH-SETTLE-" + key, status, mode, total);
        db.update("insert into ct_don_hang(ma_don_hang,ma_sku,so_luong,don_gia) values (?,?,2,?)", order, sku, total / 2);
        return new Fixture(order, sku, product, customer, user);
    }

    private void stock(Fixture f, int physical, int reserved, int available) {
        var quantities = db.queryForMap("select so_luong_vat_ly,so_luong_tam_giu,so_luong_kha_dung from ton_kho where ma_sku=?", f.sku());
        assertThat(quantities.values()).containsExactly(physical, reserved, available);
    }

    private long number(String sql, Object... params) {
        return db.queryForObject(sql, Long.class, params);
    }

    private String value(String sql, Object... params) {
        return db.queryForObject(sql, String.class, params);
    }

    private static PaymentProcessReq cash(Fixture f, PaymentProcessReq.Intent intent, long amount) {
        return PaymentProcessReq.builder().orderId(f.order()).intent(intent)
                .paymentMethodCode(PaymentMethodType.CASH).amountPaid(BigDecimal.valueOf(amount)).build();
    }

    private static PaymentAttemptCreateReq attempt(Fixture f, PaymentProvider provider) {
        var req = new PaymentAttemptCreateReq();
        req.setOrderId(f.order());
        req.setProvider(provider);
        req.setIdempotencyKey(UUID.randomUUID().toString());
        return req;
    }

    private static OrderCancelReq stop(FulfillmentStop outcome, boolean recovered) {
        return OrderCancelReq.builder().reason("Carrier disposition").outcome(outcome).stockRecovered(recovered).build();
    }

    private void status(Fixture f, OrderStatus status) {
        var request = new OrderStatusUpdateReq();
        request.setStatus(status);
        orders.updateOrderStatus(f.order(), request);
    }

    private static void admin() {
        authenticate("settlement-admin", "ADMIN");
    }

    private static void authenticate(String username, String role) {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(username, null, TestAuthorities.forRole(role)));
    }
}
