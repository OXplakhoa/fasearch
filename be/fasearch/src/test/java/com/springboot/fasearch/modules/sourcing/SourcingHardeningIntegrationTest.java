package com.springboot.fasearch.modules.sourcing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;

import javax.imageio.ImageIO;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

import com.springboot.fasearch.client.BrevoMailClient;
import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.payment.client.StripeCheckoutService;
import com.springboot.fasearch.modules.payment.dto.PaymentEventCommand;
import com.springboot.fasearch.modules.payment.dto.response.PaymentAttemptRes;
import com.springboot.fasearch.modules.payment.entity.PaymentAttemptStatus;
import com.springboot.fasearch.modules.payment.entity.PaymentProvider;
import com.springboot.fasearch.modules.payment.entity.ProviderEventOutcome;
import com.springboot.fasearch.modules.payment.service.IdempotencyKeys;
import com.springboot.fasearch.modules.payment.service.interfaces.PaymentAttemptService;
import com.springboot.fasearch.modules.search.client.FashionAiClient;
import com.springboot.fasearch.modules.sourcing.dto.SourcingDepositAcceptReq;
import com.springboot.fasearch.modules.sourcing.dto.SourcingQuoteDraftReq;
import com.springboot.fasearch.modules.sourcing.dto.SourcingRequestCreateReq;
import com.springboot.fasearch.modules.sourcing.dto.SourcingResponses.SourcingQuoteRes;
import com.springboot.fasearch.modules.sourcing.entity.SourcingQuoteStatus;
import com.springboot.fasearch.modules.sourcing.entity.SourcingRequestStatus;
import com.springboot.fasearch.modules.sourcing.service.SourcingDepositRefundService;
import com.springboot.fasearch.modules.sourcing.service.SourcingImageService;
import com.springboot.fasearch.modules.sourcing.service.SourcingService;
import com.springboot.fasearch.security.Permission;
import com.springboot.fasearch.security.TestAuthorities;

/** Review hardening: deposit/expiry/supersede races, refund path, key scoping, approve revision, price bounds. */
@SpringBootTest(properties = {"notifications.worker-enabled=false"})
class SourcingHardeningIntegrationTest {

    @Autowired JdbcTemplate db;
    @Autowired SourcingService sourcingService;
    @Autowired SourcingImageService sourcingImageService;
    @Autowired SourcingDepositRefundService refundService;
    @Autowired PaymentAttemptService paymentAttemptService;

    @MockitoBean FashionAiClient fashionAiClient;
    @MockitoBean StripeCheckoutService stripeCheckoutService;
    @MockitoBean BrevoMailClient brevoMailClient;

    @AfterEach
    void cleanup() {
        SecurityContextHolder.clearContext();
        reset(stripeCheckoutService, brevoMailClient, fashionAiClient);
    }

    private void as(String username, Object authorities) {
        @SuppressWarnings("unchecked")
        var granted = (java.util.Collection<? extends org.springframework.security.core.GrantedAuthority>) authorities;
        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated(username, null, granted));
    }

    private void asCustomer(String username) { as(username, TestAuthorities.customer()); }

    private void asStaff(String username, Permission... perms) {
        as(username, TestAuthorities.staff(java.util.Set.of(perms)));
    }

    private void asOwner(String username) { as(username, TestAuthorities.owner()); }

    private String k() { return UUID.randomUUID().toString().substring(0, 8); }

    private String seedCustomer(String suffix) {
        String username = "hcust_" + suffix;
        Long roleId = db.queryForObject("select ma_vai_tro from vai_tro where ten_vai_tro='CUSTOMER' limit 1", Long.class);
        Long accountId = db.queryForObject("""
                insert into tai_khoan (ten_dang_nhap, mat_khau, email, trang_thai, ma_vai_tro)
                values (?, 'x', ?, 'ACTIVE', ?) returning ma_tk
                """, Long.class, username, "h-" + suffix + "@test.local", roleId);
        db.update("insert into khach_hang (ten_kh, sdt, dia_chi, ma_tk) values (?, ?, '1 Lê Lợi', ?)",
                "Khách " + suffix, "0903" + suffix.substring(0, 6), accountId);
        return username;
    }

    private String photo() throws Exception {
        BufferedImage img = new BufferedImage(60, 60, BufferedImage.TYPE_INT_RGB);
        var g = img.createGraphics();
        g.setColor(Color.GRAY);
        g.fillRect(0, 0, 60, 60);
        g.dispose();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(img, "jpg", out);
        return sourcingImageService.uploadImage(new MockMultipartFile("file", "p.jpg", "image/jpeg", out.toByteArray()));
    }

    private Long newRequest(String customer) {
        asCustomer(customer);
        SourcingRequestCreateReq req = new SourcingRequestCreateReq();
        req.setDescription("Áo khoác " + UUID.randomUUID());
        return sourcingService.createRequest(req).id();
    }

    private SourcingQuoteRes draft(Long requestId, String price) throws Exception {
        asStaff("hstaff", Permission.SOURCING_HANDLE);
        SourcingQuoteDraftReq req = new SourcingQuoteDraftReq();
        req.setSupplierPhotos(List.of(photo()));
        req.setPriceVnd(new BigDecimal(price));
        req.setLeadTimeDays(5);
        req.setValidityDays(3);
        return sourcingService.draftQuote(requestId, req);
    }

    private SourcingQuoteRes sent(Long requestId, String price) throws Exception {
        var d = draft(requestId, price);
        asStaff("hstaff", Permission.QUOTE_APPROVE);
        return sourcingService.approveQuote(d.id(), d.draftRevision());
    }

    private PaymentEventCommand success(String session, String eventId, BigDecimal amount) {
        return new PaymentEventCommand(PaymentProvider.STRIPE, eventId, session, "d".repeat(64),
                amount, "VND", ProviderEventOutcome.SUCCESS);
    }

    @Test
    void sessionHasBoundedExpiryAndNearExpiryQuoteCannotBePaid() throws Exception {
        String key = k();
        String cust = seedCustomer(key);
        Long requestId = newRequest(cust);
        var quote = sent(requestId, "600000");
        ArgumentCaptor<PaymentAttemptRes> captor = ArgumentCaptor.forClass(PaymentAttemptRes.class);
        when(stripeCheckoutService.createSession(captor.capture()))
                .thenReturn(new StripeCheckoutService.StripeSession("cs_e_" + key, "https://stripe.test/e"));
        asCustomer(cust);
        sourcingService.acceptQuoteAndStartDeposit(requestId, quote.id(), null);
        LocalDateTime exp = captor.getValue().getExpiresAt();
        assertThat(exp).isNotNull();
        assertThat(exp).isAfter(LocalDateTime.now().plusMinutes(30));
        assertThat(exp).isBeforeOrEqualTo(LocalDateTime.now().plusHours(24).plusMinutes(1));

        // Another quote with only 10 minutes left must be refused (Stripe minimum is 30 min)
        Long request2 = newRequest(cust);
        var q2 = sent(request2, "600000");
        db.update("update sourcing_quote set expires_at = ? where id = ?",
                java.sql.Timestamp.from(Instant.now().plus(10, ChronoUnit.MINUTES)), q2.id());
        asCustomer(cust);
        assertThatThrownBy(() -> sourcingService.acceptQuoteAndStartDeposit(request2, q2.id(), null))
                .isInstanceOf(AppException.class);
    }

    @Test
    void depositPaidBeforeExpiryStillSettlesWhenWebhookArrivesAfterQuoteExpired() throws Exception {
        String key = k();
        String cust = seedCustomer(key);
        Long requestId = newRequest(cust);
        var quote = sent(requestId, "800000");
        when(stripeCheckoutService.createSession(any()))
                .thenReturn(new StripeCheckoutService.StripeSession("cs_x_" + key, "https://stripe.test/x"));
        asCustomer(cust);
        var checkout = sourcingService.acceptQuoteAndStartDeposit(requestId, quote.id(), null);

        // The session was already paid, so Stripe refuses to expire it; the quote then lapses before the webhook.
        doThrow(new AppException(ErrorCode.PAYMENT_PROVIDER_REJECTED, "paid"))
                .when(stripeCheckoutService).expireSession(anyString());
        db.update("update payment_attempt set created_at = created_at - interval '2 hours' where ma_payment_attempt = ?",
                checkout.getAttemptId());
        db.update("update sourcing_quote set expires_at = ? where id = ?",
                java.sql.Timestamp.from(Instant.now().minus(1, ChronoUnit.HOURS)), quote.id());
        assertThat(sourcingService.expireStaleQuotes()).isGreaterThanOrEqualTo(1);
        assertThat(paymentAttemptService.get(checkout.getAttemptId()).getStatus()).isEqualTo(PaymentAttemptStatus.CREATED);

        paymentAttemptService.recordProviderEvent(success("cs_x_" + key, "evt_x_" + key, quote.depositAmountVnd()));
        asCustomer(cust);
        var detail = sourcingService.getCustomerRequest(requestId);
        assertThat(detail.status()).isEqualTo(SourcingRequestStatus.ACCEPTED);
        assertThat(db.queryForObject("select count(*) from don_hang where sourcing_request_id = ?", Integer.class, requestId))
                .isEqualTo(1);
    }

    @Test
    void supersededQuotePaidGoesToReviewThenRefundIsIdempotentAndRequestStaysUsable() throws Exception {
        String key = k();
        String cust = seedCustomer(key);
        Long requestId = newRequest(cust);
        var v1 = sent(requestId, "500000");
        when(stripeCheckoutService.createSession(any()))
                .thenReturn(new StripeCheckoutService.StripeSession("cs_v1_" + key, "https://stripe.test/v1"))
                .thenReturn(new StripeCheckoutService.StripeSession("cs_v2_" + key, "https://stripe.test/v2"));
        asCustomer(cust);
        var checkout1 = sourcingService.acceptQuoteAndStartDeposit(requestId, v1.id(), null);

        // Staff supersedes v1 while the customer is on the Stripe page and already paying.
        doThrow(new AppException(ErrorCode.PAYMENT_PROVIDER_REJECTED, "paid"))
                .when(stripeCheckoutService).expireSession("cs_v1_" + key);
        var v2 = sent(requestId, "550000");
        verify(stripeCheckoutService).expireSession("cs_v1_" + key);

        paymentAttemptService.recordProviderEvent(success("cs_v1_" + key, "evt_v1_" + key, v1.depositAmountVnd()));
        assertThat(db.queryForObject("select status from payment_attempt where ma_payment_attempt = ?", String.class,
                checkout1.getAttemptId())).isEqualTo("REVIEW_REQUIRED");
        assertThat(db.queryForObject("select count(*) from don_hang where sourcing_request_id = ?", Integer.class, requestId))
                .isZero();

        // v2 is still acceptable: a stuck attempt on v1 does not block the request any more
        asCustomer(cust);
        var checkout2 = sourcingService.acceptQuoteAndStartDeposit(requestId, v2.id(), null);
        assertThat(checkout2.getCheckoutUrl()).contains("v2");

        // Refund path: needs QUOTE_APPROVE; idempotent
        when(stripeCheckoutService.refundSession(eq("cs_v1_" + key), any(), any(), anyString())).thenReturn("re_" + key);
        asStaff("hstaff", Permission.QUOTE_APPROVE);
        var list = refundService.listForRequest(requestId);
        assertThat(list).extracting(a -> a.attemptId()).contains(checkout1.getAttemptId());
        var r1 = refundService.refund(checkout1.getAttemptId(), "Báo giá đã bị thay thế");
        assertThat(r1.status()).isEqualTo(PaymentAttemptStatus.REFUNDED);
        var r2 = refundService.refund(checkout1.getAttemptId(), null);
        assertThat(r2.status()).isEqualTo(PaymentAttemptStatus.REFUNDED);
        verify(stripeCheckoutService, times(1)).refundSession(eq("cs_v1_" + key), any(), any(), anyString());
        assertThat(db.queryForObject("select count(*) from sourcing_deposit_refund where attempt_id = ? and status = 'REFUNDED'",
                Integer.class, checkout1.getAttemptId())).isEqualTo(1);

        // An open (non paid-review) attempt cannot be refunded
        assertThatThrownBy(() -> refundService.refund(checkout2.getAttemptId(), null)).isInstanceOf(AppException.class);
    }

    @Test
    void customerKeyCannotBePreClaimedByAnotherCustomer() throws Exception {
        String key = k();
        String custA = seedCustomer("a" + key.substring(1));
        String custB = seedCustomer("b" + key.substring(1));
        Long reqA = newRequest(custA);
        Long reqB = newRequest(custB);
        var qA = sent(reqA, "400000");
        var qB = sent(reqB, "400000");
        when(stripeCheckoutService.createSession(any()))
                .thenReturn(new StripeCheckoutService.StripeSession("cs_b_" + key, "https://stripe.test/b"))
                .thenReturn(new StripeCheckoutService.StripeSession("cs_a_" + key, "https://stripe.test/a"));
        var accept = new SourcingDepositAcceptReq();
        accept.setIdempotencyKey("shared-key-" + key);

        asCustomer(custB);
        var b = sourcingService.acceptQuoteAndStartDeposit(reqB, qB.id(), accept);
        asCustomer(custA);
        var a = sourcingService.acceptQuoteAndStartDeposit(reqA, qA.id(), accept);
        assertThat(a.getAttemptId()).isNotEqualTo(b.getAttemptId());
        assertThat(a.getCheckoutUrl()).contains("stripe.test/a");
        // the same customer replaying the key still gets their own attempt back
        asCustomer(custA);
        assertThat(sourcingService.acceptQuoteAndStartDeposit(reqA, qA.id(), accept).getAttemptId())
                .isEqualTo(a.getAttemptId());
    }

    @Test
    void idempotencyKeyScopeIsPerCustomerAndPurposeAndBounded() {
        assertThat(IdempotencyKeys.scope(1L, "ORDER", "k")).isEqualTo("1:ORDER:k");
        assertThat(IdempotencyKeys.scope(2L, "ORDER", "k")).isNotEqualTo(IdempotencyKeys.scope(1L, "ORDER", "k"));
        assertThat(IdempotencyKeys.scope(1L, "SOURCING_DEPOSIT", "k")).isNotEqualTo(IdempotencyKeys.scope(1L, "ORDER", "k"));
        String longKey = "x".repeat(100);
        assertThat(IdempotencyKeys.scope(1L, "ORDER", longKey).length()).isLessThanOrEqualTo(90);
        assertThat(IdempotencyKeys.scope(1L, "ORDER", longKey)).isEqualTo(IdempotencyKeys.scope(1L, "ORDER", longKey));
    }

    @Test
    void approveRequiresTheRevisionTheApproverSaw() throws Exception {
        String key = k();
        String cust = seedCustomer(key);
        Long requestId = newRequest(cust);
        var d = draft(requestId, "700000");
        // A drafter edits the draft after the approver loaded revision d.draftRevision()
        asStaff("hstaff", Permission.SOURCING_HANDLE);
        SourcingQuoteDraftReq edit = new SourcingQuoteDraftReq();
        edit.setSupplierPhotos(List.of(photo()));
        edit.setPriceVnd(new BigDecimal("690000"));
        edit.setLeadTimeDays(5);
        edit.setValidityDays(3);
        var edited = sourcingService.updateDraftQuote(d.id(), edit);
        assertThat(edited.draftRevision()).isGreaterThan(d.draftRevision());

        asStaff("hstaff", Permission.QUOTE_APPROVE);
        assertThatThrownBy(() -> sourcingService.approveQuote(d.id(), d.draftRevision()))
                .isInstanceOf(AppException.class)
                .extracting(e -> ((AppException) e).getErrorCode()).isEqualTo(ErrorCode.DATA_CONFLICT);
        assertThatThrownBy(() -> sourcingService.approveQuote(d.id(), null)).isInstanceOf(AppException.class);
        var ok = sourcingService.approveQuote(d.id(), edited.draftRevision());
        assertThat(ok.status()).isEqualTo(SourcingQuoteStatus.SENT);
    }

    @Test
    void priceBoundsAndMinimumDeposit() throws Exception {
        String key = k();
        String cust = seedCustomer(key);
        Long requestId = newRequest(cust);
        assertThatThrownBy(() -> draft(requestId, "19999")).isInstanceOf(AppException.class);
        assertThatThrownBy(() -> draft(requestId, "1000000000000")).isInstanceOf(AppException.class);
        var cheap = draft(requestId, "30000");
        assertThat(cheap.depositAmountVnd()).isGreaterThanOrEqualTo(new BigDecimal("20000"));
        assertThat(cheap.depositAmountVnd()).isLessThanOrEqualTo(cheap.priceVnd());
        var max = draft(requestId, "999999999999");
        assertThat(max.priceVnd()).isEqualByComparingTo("999999999999");
    }

    @Test
    void quoteSentEmailBypassesThreadThrottleAndOnlyGoesToAccountEmail() throws Exception {
        String key = k();
        String cust = seedCustomer(key);
        Long requestId = newRequest(cust);
        db.update("update sourcing_request set contact_email = 'unverified-" + key + "@evil.test' where id = ?", requestId);
        // exhaust the chat throttle for the customer recipient
        db.update("insert into sourcing_email_throttle (request_id, recipient_email, last_sent_at) values (?, ?, now())",
                requestId, ("h-" + key + "@test.local"));
        sent(requestId, "450000");
        verify(brevoMailClient, times(1)).send(eq("h-" + key + "@test.local"), anyString(), anyString(), anyString(), anyString());
        verify(brevoMailClient, times(0)).send(eq("unverified-" + key + "@evil.test"), anyString(), anyString(), anyString(), anyString());
    }

    @Test
    void failedSendFreesThrottleSlotAndCustomerNeverSeesNonLiveLookalikes() throws Exception {
        String key = k();
        String cust = seedCustomer(key);
        Long requestId = newRequest(cust);
        org.mockito.Mockito.doThrow(new RuntimeException("smtp down")).when(brevoMailClient)
                .send(anyString(), anyString(), anyString(), anyString(), anyString());
        asStaff("hstaff", Permission.SOURCING_HANDLE);
        var msg = new com.springboot.fasearch.modules.sourcing.dto.SourcingMessageCreateReq();
        msg.setBody("Chào bạn");
        sourcingService.postStaffMessage(requestId, msg);
        assertThat(db.queryForObject("select count(*) from sourcing_email_throttle where request_id = ?", Integer.class, requestId))
                .isZero();

        // A draft/deleted product stored as Lookalike must not reach the customer
        Long catId = db.queryForObject("insert into danh_muc (ten_danh_muc) values (?) returning ma_danh_muc", Long.class, "C" + key);
        Long prodId = db.queryForObject("""
                insert into san_pham (ten_sp, ma_danh_muc, gia_ban, trang_thai, publication_status, da_xoa)
                values (?, ?, 100000, 'ACTIVE', 'DRAFT', false) returning ma_sp
                """, Long.class, "Hidden " + key, catId);
        db.update("insert into sourcing_lookalike (request_id, product_id, score, rank_order) values (?, ?, 0.9, 0)", requestId, prodId);
        asCustomer(cust);
        assertThat(sourcingService.getCustomerRequest(requestId).lookalikes()).isEmpty();
        asStaff("hstaff", Permission.SOURCING_HANDLE);
        assertThat(sourcingService.getAdminRequest(requestId).lookalikes()).hasSize(1);
    }

    @Test
    void uploadRejectsHugePixelCountWithoutDecodingAndWebpIsNoLongerAccepted() throws Exception {
        // 6000 x 6000 = 36 MP of flat grey: tiny on disk, huge when decoded
        BufferedImage big = new BufferedImage(6000, 6000, BufferedImage.TYPE_BYTE_GRAY);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(big, "png", out);
        assertThat(out.size()).isLessThan(5 * 1024 * 1024);
        var file = new MockMultipartFile("file", "big.png", "image/png", out.toByteArray());
        assertThatThrownBy(() -> sourcingImageService.uploadImage(file))
                .isInstanceOf(AppException.class)
                .extracting(e -> ((AppException) e).getErrorCode()).isEqualTo(ErrorCode.INVALID_IMAGE_FILE);

        var webp = new MockMultipartFile("file", "a.webp", "image/webp", new byte[] {1, 2, 3});
        assertThatThrownBy(() -> sourcingImageService.uploadImage(webp)).isInstanceOf(AppException.class);
    }
}
