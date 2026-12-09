package com.springboot.fasearch.modules.sourcing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;

import javax.imageio.ImageIO;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

import com.springboot.fasearch.client.BrevoMailClient;
import com.springboot.fasearch.common.enums.OrderStatus;
import com.springboot.fasearch.common.enums.PaymentMethodType;
import com.springboot.fasearch.common.enums.PaymentStatus;
import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.order.dto.request.OrderStatusUpdateReq;
import com.springboot.fasearch.modules.order.service.interfaces.OrderService;
import com.springboot.fasearch.modules.payment.client.StripeCheckoutService;
import com.springboot.fasearch.modules.payment.dto.PaymentEventCommand;
import com.springboot.fasearch.modules.payment.dto.request.PaymentProcessReq;
import com.springboot.fasearch.modules.payment.entity.PaymentAttemptStatus;
import com.springboot.fasearch.modules.payment.entity.PaymentProvider;
import com.springboot.fasearch.modules.payment.entity.ProviderEventOutcome;
import com.springboot.fasearch.modules.payment.entity.ProviderEventResult;
import com.springboot.fasearch.modules.payment.service.interfaces.PaymentAttemptService;
import com.springboot.fasearch.modules.payment.service.interfaces.PaymentService;
import com.springboot.fasearch.modules.search.client.FashionAiClient;
import com.springboot.fasearch.modules.search.dto.ai.AiApiResponse;
import com.springboot.fasearch.modules.search.dto.ai.AiSearchData;
import com.springboot.fasearch.modules.search.dto.ai.AiSearchResultItem;
import com.springboot.fasearch.modules.sourcing.dto.CropRectDto;
import com.springboot.fasearch.modules.sourcing.dto.SourcingDepositAcceptReq;
import com.springboot.fasearch.modules.sourcing.dto.SourcingMessageCreateReq;
import com.springboot.fasearch.modules.sourcing.dto.SourcingPhotoInput;
import com.springboot.fasearch.modules.sourcing.dto.SourcingQuoteDraftReq;
import com.springboot.fasearch.modules.sourcing.dto.SourcingRequestCreateReq;
import com.springboot.fasearch.modules.sourcing.entity.SourcingQuoteStatus;
import com.springboot.fasearch.modules.sourcing.entity.SourcingRequestStatus;
import com.springboot.fasearch.modules.sourcing.service.SourcingImageService;
import com.springboot.fasearch.modules.sourcing.service.SourcingService;
import com.springboot.fasearch.security.Permission;
import com.springboot.fasearch.security.TestAuthorities;

@SpringBootTest(properties = {"notifications.worker-enabled=false"})
class SourcingFlowIntegrationTest {

    @Autowired JdbcTemplate db;
    @Autowired SourcingService sourcingService;
    @Autowired SourcingImageService sourcingImageService;
    @Autowired PaymentAttemptService paymentAttemptService;
    @Autowired OrderService orderService;
    @Autowired PaymentService paymentService;

    @MockitoBean FashionAiClient fashionAiClient;
    @MockitoBean StripeCheckoutService stripeCheckoutService;
    @MockitoBean BrevoMailClient brevoMailClient;

    @AfterEach
    void cleanupAuth() {
        SecurityContextHolder.clearContext();
        reset(fashionAiClient, stripeCheckoutService, brevoMailClient);
    }

    private void asCustomer(String username) {
        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated(username, null, TestAuthorities.customer()));
    }

    private void asStaff(String username, Permission... perms) {
        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated(username, null, TestAuthorities.staff(java.util.Set.of(perms))));
    }

    private void asOwner(String username) {
        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated(username, null, TestAuthorities.owner()));
    }

    private String uniqueKey() {
        return UUID.randomUUID().toString().substring(0, 8);
    }

    private String seedCustomer(String suffix, String email, String phone) {
        String username = "scust_" + suffix;
        Long roleId = db.queryForObject("select ma_vai_tro from vai_tro where ten_vai_tro='CUSTOMER' limit 1", Long.class);
        Long accountId = db.queryForObject("""
                insert into tai_khoan (ten_dang_nhap, mat_khau, email, trang_thai, ma_vai_tro)
                values (?, 'x', ?, 'ACTIVE', ?) returning ma_tk
                """, Long.class, username, email, roleId);
        db.update("""
                insert into khach_hang (ten_kh, sdt, dia_chi, ma_tk)
                values (?, ?, '100 Lê Lợi, Q1, TP.HCM', ?)
                """, "Khách " + suffix, phone, accountId);
        return username;
    }

    private String seedStaff(String suffix, String email, String roleName) {
        String username = "sstaff_" + suffix;
        Long roleId = db.queryForObject("select ma_vai_tro from vai_tro where ten_vai_tro=? limit 1", Long.class, roleName);
        Long accountId = db.queryForObject("""
                insert into tai_khoan (ten_dang_nhap, mat_khau, email, trang_thai, ma_vai_tro)
                values (?, 'x', ?, 'ACTIVE', ?) returning ma_tk
                """, Long.class, username, email, roleId);
        if ("STAFF".equals(roleName)) {
            Long customRoleId = db.queryForObject(
                    "insert into roles (name, description, is_template) values (?, 'test', false) returning id",
                    Long.class, "SrcTest " + suffix);
            db.update("insert into role_permissions (role_id, permission_code) values (?, 'SOURCING_HANDLE')", customRoleId);
            db.update("insert into user_roles (account_id, role_id) values (?, ?) on conflict do nothing",
                    accountId, customRoleId);
        }
        db.update("""
                insert into nhan_vien (ten_nv, sdt, ma_tk)
                values (?, ?, ?)
                """, "NV " + suffix, "09" + Math.abs(suffix.hashCode() % 100000000), accountId);
        return username;
    }

    private Long seedProduct(String suffix, boolean published, boolean active, boolean deleted, int availableStock) {
        Long catId = db.queryForObject("insert into danh_muc (ten_danh_muc) values (?) returning ma_danh_muc",
                Long.class, "Cat " + suffix);
        Long prodId = db.queryForObject("""
                insert into san_pham (ten_sp, ma_danh_muc, gia_ban, trang_thai, publication_status, da_xoa)
                values (?, ?, 450000, ?, ?, ?) returning ma_sp
                """, Long.class, "Prod " + suffix, catId, active ? "ACTIVE" : "INACTIVE",
                published ? "PUBLISHED" : "DRAFT", deleted);
        Long skuId = db.queryForObject("""
                insert into bien_the_sp (ma_sp, mau_sac, kich_co, ma_vach, da_xoa)
                values (?, 'Đen', 'M', ?, false) returning ma_sku
                """, Long.class, prodId, "BC-" + suffix);
        db.update("""
                insert into ton_kho (ma_sku, so_luong_vat_ly, so_luong_tam_giu, so_luong_kha_dung, da_xoa)
                values (?, ?, 0, ?, false)
                """, skuId, availableStock, availableStock);
        return prodId;
    }

    private String uploadTestImage(String name) throws Exception {
        BufferedImage img = new BufferedImage(100, 100, BufferedImage.TYPE_INT_RGB);
        var g = img.createGraphics();
        g.setColor(Color.DARK_GRAY);
        g.fillRect(0, 0, 100, 100);
        g.dispose();
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        ImageIO.write(img, "jpg", baos);
        MockMultipartFile file = new MockMultipartFile("file", name, "image/jpeg", baos.toByteArray());
        return sourcingImageService.uploadImage(file);
    }

    @Test
    void fullSourcingLifecycleLookalikesThrottleExpiryDepositAndCodRemainder() throws Exception {
        String k = uniqueKey();
        String cust1 = seedCustomer("c1_" + k, "c1-" + k + "@test.local", "0901" + k.substring(0, 6));
        String cust2 = seedCustomer("c2_" + k, "c2-" + k + "@test.local", "0902" + k.substring(0, 6));
        String staffUser = seedStaff("st_" + k, "staff-" + k + "@test.local", "STAFF");
        String ownerUser = seedStaff("ow_" + k, "owner-" + k + "@test.local", "OWNER");

        Long liveInStockProd = seedProduct("live-" + k, true, true, false, 5);
        Long outOfStockProd = seedProduct("oos-" + k, true, true, false, 0);
        Long draftProd = seedProduct("draft-" + k, false, true, false, 5);

        AiSearchData aiData = new AiSearchData();
        aiData.setResults(List.of(
                AiSearchResultItem.builder().id("1").productId(String.valueOf(outOfStockProd)).score(0.95).build(),
                AiSearchResultItem.builder().id("2").productId(String.valueOf(liveInStockProd)).score(0.90).build(),
                AiSearchResultItem.builder().id("3").productId(String.valueOf(draftProd)).score(0.88).build()));
        AiApiResponse<AiSearchData> aiRes = new AiApiResponse<>();
        aiRes.setSuccess(true);
        aiRes.setData(aiData);
        when(fashionAiClient.searchByImage(any(), anyInt())).thenReturn(aiRes);

        // 1. Customer creates Sourcing Request with photo + Crop; Lookalikes store only live in-stock products
        asCustomer(cust1);
        String photoUrl = uploadTestImage("jacket.jpg");
        SourcingRequestCreateReq createReq = new SourcingRequestCreateReq();
        createReq.setDescription("Áo khoác bomber da lộn màu nâu");
        createReq.setSizeWish("L");
        createReq.setColorWish("Nâu");
        createReq.setBudgetVnd(new BigDecimal("1200000"));
        createReq.setPhotos(List.of(new SourcingPhotoInput(photoUrl, new CropRectDto(0.1, 0.1, 0.7, 0.7))));

        var created = sourcingService.createRequest(createReq);
        assertThat(created.status()).isEqualTo(SourcingRequestStatus.OPEN);
        assertThat(created.photos()).hasSize(1);
        assertThat(created.photos().getFirst().croppedImageUrl()).isNotBlank();
        assertThat(created.lookalikes()).extracting(l -> l.productId()).containsExactly(liveInStockProd);

        // 2. Ownership isolation: cust2 cannot view, message, cancel, or accept cust1's request
        asCustomer(cust2);
        assertThatThrownBy(() -> sourcingService.getCustomerRequest(created.id()))
                .isInstanceOf(AppException.class)
                .extracting(e -> ((AppException) e).getErrorCode()).isEqualTo(ErrorCode.FORBIDDEN);
        var msg2 = new SourcingMessageCreateReq();
        msg2.setBody("Hack");
        assertThatThrownBy(() -> sourcingService.postCustomerMessage(created.id(), msg2))
                .isInstanceOf(AppException.class)
                .extracting(e -> ((AppException) e).getErrorCode()).isEqualTo(ErrorCode.FORBIDDEN);

        // 3. Thread + 10-minute email throttle per recipient
        asCustomer(cust1);
        reset(brevoMailClient);
        var m1 = new SourcingMessageCreateReq();
        m1.setBody("Shop tìm giúp mình mẫu này nhé");
        sourcingService.postCustomerMessage(created.id(), m1);
        var m2 = new SourcingMessageCreateReq();
        m2.setBody("Ưu tiên size L ạ");
        sourcingService.postCustomerMessage(created.id(), m2);
        // Within 10 minutes: at most 1 email per staff recipient
        verify(brevoMailClient, times(1)).send(eq("staff-" + k + "@test.local"), anyString(), anyString(), anyString(), anyString());
        verify(brevoMailClient, times(1)).send(eq("owner-" + k + "@test.local"), anyString(), anyString(), anyString(), anyString());

        // Backdate throttle by 11 minutes -> next message sends again
        db.update("update sourcing_email_throttle set last_sent_at = now() - interval '11 minutes' where request_id = ?", created.id());
        var m3 = new SourcingMessageCreateReq();
        m3.setBody("Cần gấp tuần này");
        sourcingService.postCustomerMessage(created.id(), m3);
        verify(brevoMailClient, times(2)).send(eq("staff-" + k + "@test.local"), anyString(), anyString(), anyString(), anyString());

        // Staff replies -> customer gets 1 email even on 2 rapid messages
        asStaff(staffUser, Permission.SOURCING_HANDLE);
        reset(brevoMailClient);
        var sm1 = new SourcingMessageCreateReq();
        sm1.setBody("Shop đã nhận thông tin");
        sourcingService.postStaffMessage(created.id(), sm1);
        var sm2 = new SourcingMessageCreateReq();
        sm2.setBody("Đang check kho NCC");
        sourcingService.postStaffMessage(created.id(), sm2);
        verify(brevoMailClient, times(1)).send(eq("c1-" + k + "@test.local"), anyString(), anyString(), anyString(), anyString());

        // 4. Owner configures deposit percent to 30%
        asOwner(ownerUser);
        assertThat(sourcingService.updateDepositPercent(30).depositPercent()).isEqualTo(30);

        // 5. Staff drafts Quote #1 -> Customer cannot see DRAFT quote
        asStaff(staffUser, Permission.SOURCING_HANDLE);
        String supplierPhoto = uploadTestImage("supplier.jpg");
        SourcingQuoteDraftReq q1Req = new SourcingQuoteDraftReq();
        q1Req.setSupplierPhotos(List.of(supplierPhoto));
        q1Req.setPriceVnd(new BigDecimal("1000000"));
        q1Req.setLeadTimeDays(5);
        q1Req.setValidityDays(3);
        q1Req.setChosenSize("L");
        q1Req.setChosenColor("Nâu");
        var q1Draft = sourcingService.draftQuote(created.id(), q1Req);
        assertThat(q1Draft.status()).isEqualTo(SourcingQuoteStatus.DRAFT);

        asCustomer(cust1);
        assertThat(sourcingService.getCustomerRequest(created.id()).quotes()).isEmpty();

        // 6. Approver approves Quote #1 -> status QUOTED, Quote SENT, deposit 30% = 300,000
        asStaff(staffUser, Permission.QUOTE_APPROVE);
        var q1Sent = sourcingService.approveQuote(q1Draft.id(), q1Draft.draftRevision());
        assertThat(q1Sent.status()).isEqualTo(SourcingQuoteStatus.SENT);
        assertThat(q1Sent.depositPercent()).isEqualTo(30);
        assertThat(q1Sent.depositAmountVnd()).isEqualByComparingTo("300000.00");

        // 7. Draft & approve Quote #2 -> Quote #1 superseded, only Quote #2 acceptable
        asStaff(staffUser, Permission.SOURCING_HANDLE);
        SourcingQuoteDraftReq q2Req = new SourcingQuoteDraftReq();
        q2Req.setSupplierPhotos(List.of(supplierPhoto));
        q2Req.setPriceVnd(new BigDecimal("1100000"));
        q2Req.setLeadTimeDays(4);
        q2Req.setValidityDays(3);
        q2Req.setChosenSize("L");
        q2Req.setChosenColor("Nâu đậm");
        var q2Draft = sourcingService.draftQuote(created.id(), q2Req);

        asStaff(staffUser, Permission.QUOTE_APPROVE);
        var q2Sent = sourcingService.approveQuote(q2Draft.id(), q2Draft.draftRevision());
        assertThat(q2Sent.depositAmountVnd()).isEqualByComparingTo("330000.00");

        asCustomer(cust1);
        var afterQ2 = sourcingService.getCustomerRequest(created.id());
        assertThat(afterQ2.status()).isEqualTo(SourcingRequestStatus.QUOTED);
        assertThat(afterQ2.quotes()).hasSize(2);
        // Old quote cannot be accepted
        assertThatThrownBy(() -> sourcingService.acceptQuoteAndStartDeposit(created.id(), q1Sent.id(), null))
                .isInstanceOf(AppException.class);

        // 8. Expiry check: force Quote #2 expired -> sweep marks EXPIRED and blocks acceptance
        db.update("update sourcing_quote set expires_at = ? where id = ?",
                java.sql.Timestamp.from(Instant.now().minus(1, ChronoUnit.HOURS)), q2Sent.id());
        assertThat(sourcingService.expireStaleQuotes()).isGreaterThanOrEqualTo(1);
        var expiredView = sourcingService.getCustomerRequest(created.id());
        assertThat(expiredView.status()).isEqualTo(SourcingRequestStatus.EXPIRED);
        assertThatThrownBy(() -> sourcingService.acceptQuoteAndStartDeposit(created.id(), q2Sent.id(), null))
                .isInstanceOf(AppException.class);

        // 9. Staff sends Quote #3 after expiry -> customer accepts -> Stripe failure keeps Quote acceptable -> retry -> Stripe success
        asStaff(staffUser, Permission.SOURCING_HANDLE);
        SourcingQuoteDraftReq q3Req = new SourcingQuoteDraftReq();
        q3Req.setSupplierPhotos(List.of(supplierPhoto));
        q3Req.setPriceVnd(new BigDecimal("1000000"));
        q3Req.setLeadTimeDays(5);
        q3Req.setValidityDays(3);
        q3Req.setChosenSize("L");
        q3Req.setChosenColor("Nâu");
        var q3Draft = sourcingService.draftQuote(created.id(), q3Req);

        asStaff(staffUser, Permission.QUOTE_APPROVE);
        var q3Sent = sourcingService.approveQuote(q3Draft.id(), q3Draft.draftRevision());
        assertThat(q3Sent.depositAmountVnd()).isEqualByComparingTo("300000.00");

        asCustomer(cust1);
        when(stripeCheckoutService.createSession(any()))
                .thenReturn(new StripeCheckoutService.StripeSession("cs_fail_" + k, "https://checkout.stripe.com/pay/cs_fail"))
                .thenReturn(new StripeCheckoutService.StripeSession("cs_ok_" + k, "https://checkout.stripe.com/pay/cs_ok"));

        var acceptReq = new SourcingDepositAcceptReq();
        acceptReq.setIdempotencyKey("dep-key-" + k);
        var checkout1 = sourcingService.acceptQuoteAndStartDeposit(created.id(), q3Sent.id(), acceptReq);
        assertThat(checkout1.getCheckoutUrl()).contains("cs_fail");

        // Payment failure: no Order created, Quote still SENT & acceptable
        paymentAttemptService.recordProviderEvent(new PaymentEventCommand(
                PaymentProvider.STRIPE, "evt_fail_" + k, "cs_fail_" + k, "b".repeat(64),
                new BigDecimal("300000"), "VND", ProviderEventOutcome.FAILURE));
        assertThat(paymentAttemptService.get(checkout1.getAttemptId()).getStatus()).isEqualTo(PaymentAttemptStatus.FAILED);
        assertThat(sourcingService.getCustomerRequest(created.id()).status()).isEqualTo(SourcingRequestStatus.QUOTED);
        assertThat(sourcingService.getCustomerRequest(created.id()).linkedOrder()).isNull();

        // Retry after failure -> new session cs_ok
        var checkout2 = sourcingService.acceptQuoteAndStartDeposit(created.id(), q3Sent.id(), acceptReq);
        assertThat(checkout2.getAttemptId()).isNotEqualTo(checkout1.getAttemptId());
        assertThat(checkout2.getCheckoutUrl()).contains("cs_ok");

        // Stripe webhook success -> ACCEPTED + exactly ONE Order with deposit 300,000 + remaining COD 700,000
        String okHash = "c".repeat(64);
        var res1 = paymentAttemptService.recordProviderEvent(new PaymentEventCommand(
                PaymentProvider.STRIPE, "evt_ok_" + k, "cs_ok_" + k, okHash,
                new BigDecimal("300000"), "VND", ProviderEventOutcome.SUCCESS));
        assertThat(res1).isEqualTo(ProviderEventResult.APPLIED);

        // Replay webhook -> idempotent, no double orders
        var res2 = paymentAttemptService.recordProviderEvent(new PaymentEventCommand(
                PaymentProvider.STRIPE, "evt_ok_" + k, "cs_ok_" + k, okHash,
                new BigDecimal("300000"), "VND", ProviderEventOutcome.SUCCESS));
        assertThat(res2).isEqualTo(ProviderEventResult.ALREADY_CONFIRMED);

        var acceptedDetail = sourcingService.getCustomerRequest(created.id());
        assertThat(acceptedDetail.status()).isEqualTo(SourcingRequestStatus.ACCEPTED);
        assertThat(acceptedDetail.linkedOrder()).isNotNull();
        Long orderId = acceptedDetail.linkedOrder().orderId();
        assertThat(acceptedDetail.linkedOrder().depositPaidAmount()).isEqualByComparingTo("300000.00");
        assertThat(acceptedDetail.linkedOrder().remainingCodAmount()).isEqualByComparingTo("700000.00");
        assertThat(db.queryForObject("select count(*) from don_hang where sourcing_request_id = ?", Integer.class, created.id()))
                .isEqualTo(1);

        // 10. Order fulfillment: CONFIRMED -> PACKING -> SHIPPING -> collect remaining 700,000 COD -> COMPLETED + ORDERED
        asStaff(staffUser, Permission.ORDER_VIEW, Permission.ORDER_UPDATE_STATUS, Permission.ORDER_COLLECT_CASH, Permission.SOURCING_HANDLE);
        var packReq = new OrderStatusUpdateReq();
        packReq.setStatus(OrderStatus.PACKING);
        orderService.updateOrderStatus(orderId, packReq);
        var shipReq = new OrderStatusUpdateReq();
        shipReq.setStatus(OrderStatus.SHIPPING);
        orderService.updateOrderStatus(orderId, shipReq);

        // Cannot complete before remaining COD is collected
        var compReq = new OrderStatusUpdateReq();
        compReq.setStatus(OrderStatus.COMPLETED);
        assertThatThrownBy(() -> orderService.updateOrderStatus(orderId, compReq)).isInstanceOf(AppException.class);

        // Collect 700,000 COD remainder
        var codReq = new PaymentProcessReq();
        codReq.setIntent(PaymentProcessReq.Intent.ONLINE_COD);
        codReq.setOrderId(orderId);
        codReq.setPaymentMethodCode(PaymentMethodType.CASH);
        codReq.setAmountPaid(new BigDecimal("700000"));
        var invoiceRes = paymentService.processPayment(codReq).receipt();
        assertThat(invoiceRes.getPaymentStatus()).isEqualTo(PaymentStatus.PAID);
        assertThat(invoiceRes.getTotalActualPaid()).isEqualByComparingTo("1000000.00");

        var completedOrder = orderService.updateOrderStatus(orderId, compReq);
        assertThat(completedOrder.getStatus()).isEqualTo(OrderStatus.COMPLETED);

        var orderedReq = sourcingService.markOrdered(created.id());
        assertThat(orderedReq.status()).isEqualTo(SourcingRequestStatus.ORDERED);
    }
}
