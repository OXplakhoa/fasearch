package com.springboot.fasearch.modules.notification;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

import java.math.BigDecimal;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.data.domain.PageRequest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.PlatformTransactionManager;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.springboot.fasearch.client.BrevoMailClient;
import com.springboot.fasearch.common.enums.BackInStockAlertStatus;
import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.auth.service.impl.InMemoryRateLimiter;
import com.springboot.fasearch.modules.inventory.dto.request.ImportReceiptCreateReq;
import com.springboot.fasearch.modules.inventory.dto.request.ImportReceiptItemReq;
import com.springboot.fasearch.modules.inventory.dto.request.StocktakeCreateReq;
import com.springboot.fasearch.modules.inventory.dto.request.StocktakeDecisionReq;
import com.springboot.fasearch.modules.inventory.dto.request.StocktakeItemReq;
import com.springboot.fasearch.modules.inventory.service.impl.InventoryServiceImpl;
import com.springboot.fasearch.modules.order.dto.request.OrderCancelReq;
import com.springboot.fasearch.modules.order.service.interfaces.OrderService;
import com.springboot.fasearch.modules.product.service.interfaces.ProductService;
import com.springboot.fasearch.modules.publish.client.FashionAiPublishClient;
import com.springboot.fasearch.security.JwtProvider;
import com.springboot.fasearch.security.Permission;
import com.springboot.fasearch.security.TestAuthorities;

@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"notifications.worker-enabled=false", "notifications.dry-run=false"})
class BackInStockAlertIntegrationTest {

    private static final Pattern TOKEN_IN_URL = Pattern.compile("token=([A-Za-z0-9_-]+)");

    @LocalServerPort
    private int port;

    @Autowired private JdbcTemplate db;
    @Autowired private BackInStockAlertService alertService;
    @Autowired private BackInStockAlertRepository alertRepository;
    @Autowired private NotificationWorker worker;
    @Autowired private PlatformTransactionManager txManager;
    @Autowired private InventoryServiceImpl inventoryService;
    @Autowired private OrderService orderService;
    @Autowired private ProductService productService;
    @Autowired private InMemoryRateLimiter rateLimiter;
    @Autowired private JwtProvider jwtProvider;

    @MockitoBean private BrevoMailClient mailClient;
    @MockitoBean private FashionAiPublishClient aiPublishClient;

    private final ObjectMapper mapper = new ObjectMapper();
    private final HttpClient http = HttpClient.newHttpClient();

    record Fixture(long accountId, long customerId, long productId, long skuId, String username, String email) {}

    private long id(String sql, Object... args) {
        return db.queryForObject(sql, Long.class, args);
    }

    @BeforeEach
    void setUp() {
        db.update("delete from notification_mail");
        db.update("delete from notification_signal");
        db.update("delete from back_in_stock_alert");
        rateLimiter.reset();
        alertService.setClock(Clock.systemUTC());
        alertService.setMailExecutor(Runnable::run);
        clearInvocations(mailClient);
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
        alertService.setClock(Clock.systemUTC());
    }

    private Fixture createFixture(int availableStock) {
        String key = UUID.randomUUID().toString().substring(0, 12);
        String username = "bis_" + key;
        String email = username + "@example.test";
        long accountId = id("""
                insert into tai_khoan(ten_dang_nhap, mat_khau, email, trang_thai, ma_vai_tro)
                values (?, 'test', ?, 'ACTIVE', (select ma_vai_tro from vai_tro where ten_vai_tro = 'CUSTOMER'))
                returning ma_tk
                """, username, email);
        long customerId = id("insert into khach_hang(ten_kh, ma_tk) values ('BIS Customer', ?) returning ma_kh", accountId);
        long catId = id("insert into danh_muc(ten_danh_muc, da_xoa) values (?, false) returning ma_danh_muc", "Cat-" + key);
        long productId = id("""
                insert into san_pham(ten_sp, gia_ban, ma_danh_muc, trang_thai, publication_status, da_xoa)
                values (?, 299000, ?, 'ACTIVE', 'PUBLISHED', false) returning ma_sp
                """, "Áo " + key, catId);
        long skuId = id("""
                insert into bien_the_sp(ma_sp, mau_sac, kich_co, ma_vach, da_xoa)
                values (?, 'Đen', 'M', ?, false) returning ma_sku
                """, productId, "BIS-" + key);
        db.update("""
                insert into ton_kho(ma_sku, so_luong_vat_ly, so_luong_tam_giu, so_luong_kha_dung, nguong_toi_thieu)
                values (?, ?, 0, ?, 2)
                """, skuId, availableStock, availableStock);
        // Clear any STOCK_AVAILABLE signal created during fixture insertion if stock > 0
        db.update("delete from notification_signal");
        return new Fixture(accountId, customerId, productId, skuId, username, email);
    }

    private String customerToken(Fixture f) {
        return jwtProvider.generateToken(f.username(), "CUSTOMER", f.accountId());
    }

    private HttpResponse<String> postJson(String path, String json, String token, String ip) throws Exception {
        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
                .header("Content-Type", "application/json");
        if (token != null) {
            builder.header("Authorization", "Bearer " + token);
        }
        if (ip != null) {
            builder.header("CF-Connecting-IP", ip);
        }
        return http.send(builder.POST(HttpRequest.BodyPublishers.ofString(json)).build(), HttpResponse.BodyHandlers.ofString());
    }

    private HttpResponse<String> get(String path, String token) throws Exception {
        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path));
        if (token != null) {
            builder.header("Authorization", "Bearer " + token);
        }
        return http.send(builder.GET().build(), HttpResponse.BodyHandlers.ofString());
    }

    private HttpResponse<String> delete(String path, String token) throws Exception {
        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path));
        if (token != null) {
            builder.header("Authorization", "Bearer " + token);
        }
        return http.send(builder.DELETE().build(), HttpResponse.BodyHandlers.ofString());
    }

    private static String extractToken(String text, String pathHint) {
        int idx = text.indexOf(pathHint);
        assertThat(idx).as("Expected link containing %s in: %s", pathHint, text).isGreaterThanOrEqualTo(0);
        Matcher m = TOKEN_IN_URL.matcher(text.substring(idx));
        assertThat(m.find()).isTrue();
        return m.group(1);
    }

    @Test
    void loggedInCustomer_subscribesOneClick_dedupes_listsAndCancels() throws Exception {
        Fixture f = createFixture(0);
        String token = customerToken(f);

        var res1 = postJson("/api/v1/back-in-stock-alerts", "{\"skuId\":" + f.skuId() + "}", token, null);
        assertThat(res1.statusCode()).isEqualTo(200);
        JsonNode body1 = mapper.readTree(res1.body()).get("result");
        long alertId = body1.get("id").asLong();
        assertThat(body1.get("status").asText()).isEqualTo("ACTIVE");
        assertThat(body1.get("email").asText()).isEqualTo(f.email());
        verifyNoInteractions(mailClient);

        // Dedupe: subscribing a second time returns the same single alert
        var res2 = postJson("/api/v1/back-in-stock-alerts", "{\"skuId\":" + f.skuId() + "}", token, null);
        assertThat(res2.statusCode()).isEqualTo(200);
        assertThat(mapper.readTree(res2.body()).get("result").get("id").asLong()).isEqualTo(alertId);
        assertThat(id("select count(*) from back_in_stock_alert where sku_id = ?", f.skuId())).isEqualTo(1L);

        // List in account
        var listResp = get("/api/v1/back-in-stock-alerts?productId=" + f.productId(), token);
        assertThat(listResp.statusCode()).isEqualTo(200);
        assertThat(mapper.readTree(listResp.body()).get("result")).hasSize(1);

        // Cancel in account
        var delResp = delete("/api/v1/back-in-stock-alerts/" + alertId, token);
        assertThat(delResp.statusCode()).isEqualTo(200);
        assertThat(alertRepository.findById(alertId).orElseThrow().getStatus()).isEqualTo(BackInStockAlertStatus.CANCELLED);

        // Rejects in-stock variant
        Fixture inStock = createFixture(3);
        var badResp = postJson("/api/v1/back-in-stock-alerts", "{\"skuId\":" + inStock.skuId() + "}", token, null);
        assertThat(badResp.statusCode()).isEqualTo(400);
    }

    @Test
    void guestDoubleOptIn_dedupes_enforces10MinConfirmCooldown_and20PerHourIpLimit() throws Exception {
        Fixture f = createFixture(0);
        String guestEmail = "Guest.User+" + UUID.randomUUID().toString().substring(0, 6) + "@example.test";
        String ip = "203.0.113.10";

        Instant t0 = Instant.parse("2026-12-07T10:00:00Z");
        alertService.setClock(Clock.fixed(t0, ZoneOffset.UTC));

        var r1 = postJson("/api/v1/back-in-stock-alerts",
                "{\"skuId\":" + f.skuId() + ",\"email\":\"" + guestEmail + "\"}", null, ip);
        assertThat(r1.statusCode()).isEqualTo(200);
        JsonNode res1 = mapper.readTree(r1.body()).get("result");
        assertThat(res1.get("status").asText()).isEqualTo("PENDING_CONFIRM");
        assertThat(res1.get("confirmationSent").asBoolean()).isTrue();
        long alertId = res1.get("id").asLong();

        ArgumentCaptor<String> textCaptor = ArgumentCaptor.forClass(String.class);
        verify(mailClient, times(1)).send(eq(guestEmail.toLowerCase()), anyString(), anyString(), anyString(), textCaptor.capture());
        String firstConfirmToken = extractToken(textCaptor.getValue(), "/thong-bao-hang-ve/xac-nhan");

        // Second submit within 10 minutes: deduped to 1 row, NO second confirmation email sent
        alertService.setClock(Clock.fixed(t0.plusSeconds(120), ZoneOffset.UTC));
        var r2 = postJson("/api/v1/back-in-stock-alerts",
                "{\"skuId\":" + f.skuId() + ",\"email\":\"" + guestEmail + "\"}", null, ip);
        assertThat(r2.statusCode()).isEqualTo(200);
        JsonNode res2 = mapper.readTree(r2.body()).get("result");
        assertThat(res2.get("id").asLong()).isEqualTo(alertId);
        assertThat(res2.get("confirmationSent").asBoolean()).isFalse();
        assertThat(res2.get("cooldownSecondsRemaining").asInt()).isGreaterThan(0);
        verify(mailClient, times(1)).send(anyString(), anyString(), anyString(), anyString(), anyString());

        // After 10+ minutes: resend confirmation issues a fresh token
        alertService.setClock(Clock.fixed(t0.plusSeconds(660), ZoneOffset.UTC));
        var r3 = postJson("/api/v1/back-in-stock-alerts",
                "{\"skuId\":" + f.skuId() + ",\"email\":\"" + guestEmail + "\"}", null, ip);
        assertThat(r3.statusCode()).isEqualTo(200);
        assertThat(mapper.readTree(r3.body()).get("result").get("confirmationSent").asBoolean()).isTrue();
        verify(mailClient, times(2)).send(anyString(), anyString(), anyString(), anyString(), textCaptor.capture());
        String secondConfirmToken = extractToken(textCaptor.getValue(), "/thong-bao-hang-ve/xac-nhan");

        // Old token is rejected, new token confirms -> ACTIVE
        var badConfirm = postJson("/api/v1/back-in-stock-alerts/confirm", "{\"token\":\"" + firstConfirmToken + "\"}", null, ip);
        assertThat(badConfirm.statusCode()).isEqualTo(400);
        var okConfirm = postJson("/api/v1/back-in-stock-alerts/confirm", "{\"token\":\"" + secondConfirmToken + "\"}", null, ip);
        assertThat(okConfirm.statusCode()).isEqualTo(200);
        assertThat(alertRepository.findById(alertId).orElseThrow().getStatus()).isEqualTo(BackInStockAlertStatus.ACTIVE);

        // 20/hr IP limit: 3 requests already used on ip; 17 more succeed, 21st returns 429
        String spamIp = "203.0.113.99";
        for (int i = 0; i < 20; i++) {
            var ok = postJson("/api/v1/back-in-stock-alerts",
                    "{\"skuId\":" + f.skuId() + ",\"email\":\"u" + i + "@example.test\"}", null, spamIp);
            assertThat(ok.statusCode()).isEqualTo(200);
        }
        var limited = postJson("/api/v1/back-in-stock-alerts",
                "{\"skuId\":" + f.skuId() + ",\"email\":\"u20@example.test\"}", null, spamIp);
        assertThat(limited.statusCode()).isEqualTo(429);
    }

    @Test
    void restockAcrossAllPaths_triggersExactlyOneEmailPerAlert_andMarksNotified() throws Exception {
        // 1) Import receipt restock path
        Fixture fImport = createFixture(0);
        postJson("/api/v1/back-in-stock-alerts", "{\"skuId\":" + fImport.skuId() + "}", customerToken(fImport), null);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken("staff_inv", null,
                        TestAuthorities.staff(Set.of(Permission.INVENTORY_VIEW, Permission.INVENTORY_RECEIPT_CREATE))));
        inventoryService.createImportReceipt(ImportReceiptCreateReq.builder()
                .supplierName("NCC Test")
                .items(List.of(ImportReceiptItemReq.builder().skuId(fImport.skuId()).quantity(3).importPrice(new BigDecimal("100000")).build()))
                .build(), null);
        worker.runBatch();

        ArgumentCaptor<String> htmlCaptor = ArgumentCaptor.forClass(String.class);
        verify(mailClient, times(1)).send(eq(fImport.email()), anyString(), anyString(), htmlCaptor.capture(), anyString(), anyString());
        assertThat(htmlCaptor.getValue())
                .contains("/san-pham/" + fImport.productId() + "?sku=" + fImport.skuId())
                .contains("/thong-bao-hang-ve/huy?token=");
        assertThat(alertRepository.findByAccountIdOrderByCreatedAtDesc(fImport.accountId(), fImport.productId()).getFirst().getStatus())
                .isEqualTo(BackInStockAlertStatus.NOTIFIED);

        // Dropping back to 0 and restocking again must NEVER re-notify the NOTIFIED alert
        db.update("update ton_kho set so_luong_vat_ly=0, so_luong_kha_dung=0 where ma_sku=?", fImport.skuId());
        db.update("update ton_kho set so_luong_vat_ly=2, so_luong_kha_dung=2 where ma_sku=?", fImport.skuId());
        worker.runBatch();
        verify(mailClient, times(1)).send(anyString(), anyString(), anyString(), anyString(), anyString(), anyString());

        // 2) Stocktake reconciliation restock path
        clearInvocations(mailClient);
        Fixture fStocktake = createFixture(0);
        postJson("/api/v1/back-in-stock-alerts", "{\"skuId\":" + fStocktake.skuId() + "}", customerToken(fStocktake), null);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken("staff_st", null,
                        TestAuthorities.staff(Set.of(Permission.INVENTORY_VIEW, Permission.STOCKTAKE_CREATE, Permission.INVENTORY_RECONCILE))));
        var stocktake = inventoryService.createStocktake(StocktakeCreateReq.builder()
                .note("Kiểm kê restock")
                .records(List.of(StocktakeItemReq.builder().skuId(fStocktake.skuId()).balanceVersion(1L).actualCount(4).build()))
                .build());
        inventoryService.decideStocktake(stocktake.getStocktakeId(),
                new StocktakeDecisionReq(StocktakeDecisionReq.Decision.APPROVE, stocktake.getVersion(), "Khớp"));
        worker.runBatch();
        verify(mailClient, times(1)).send(eq(fStocktake.email()), anyString(), anyString(), anyString(), anyString(), anyString());

        // 3) Return restock path
        clearInvocations(mailClient);
        Fixture fReturn = createFixture(0);
        postJson("/api/v1/back-in-stock-alerts", "{\"skuId\":" + fReturn.skuId() + "}", customerToken(fReturn), null);
        inventoryService.receiveReturn(9999L, fReturn.skuId(), 1, 1);
        worker.runBatch();
        verify(mailClient, times(1)).send(eq(fReturn.email()), anyString(), anyString(), anyString(), anyString(), anyString());

        // 4) Order cancellation restock path
        clearInvocations(mailClient);
        Fixture fCancel = createFixture(0);
        db.update("update ton_kho set so_luong_vat_ly=1, so_luong_tam_giu=1, so_luong_kha_dung=0 where ma_sku=?", fCancel.skuId());
        long orderId = id("""
                insert into don_hang(ma_kh, ma_don, trang_thai, tong_tien)
                values (?, ?, 'PENDING', 299000) returning ma_don_hang
                """, fCancel.customerId(), "BIS-ORD-" + UUID.randomUUID().toString().substring(0, 8));
        db.update("insert into ct_don_hang(ma_don_hang, ma_sku, so_luong, don_gia) values (?, ?, 1, 299000)", orderId, fCancel.skuId());
        postJson("/api/v1/back-in-stock-alerts", "{\"skuId\":" + fCancel.skuId() + "}", customerToken(fCancel), null);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(fCancel.username(), null, TestAuthorities.customer()));
        orderService.cancelOrder(orderId, OrderCancelReq.builder().reason("Hủy để kiểm tra restock").build());
        worker.runBatch();
        // The cancellation itself also sends an order mail; count only the back-in-stock one (carries the unsubscribe link).
        verify(mailClient, times(1)).send(eq(fCancel.email()), anyString(), anyString(),
                contains("/thong-bao-hang-ve/huy?token="), anyString(), anyString());

        // 5) Direct/admin edit restock path (ton_kho update)
        clearInvocations(mailClient);
        Fixture fEdit = createFixture(0);
        postJson("/api/v1/back-in-stock-alerts", "{\"skuId\":" + fEdit.skuId() + "}", customerToken(fEdit), null);
        db.update("update ton_kho set so_luong_vat_ly=6, so_luong_kha_dung=6 where ma_sku=?", fEdit.skuId());
        worker.runBatch();
        verify(mailClient, times(1)).send(eq(fEdit.email()), anyString(), anyString(), anyString(), anyString(), anyString());
    }

    @Test
    void noEmailForUnconfirmed_cancelled_orExpiredAlerts_andExpiryJobMarksOverdueExpired() throws Exception {
        Fixture f = createFixture(0);

        // 1) Unconfirmed guest
        postJson("/api/v1/back-in-stock-alerts",
                "{\"skuId\":" + f.skuId() + ",\"email\":\"unconfirmed@example.test\"}", null, "203.0.113.11");
        // 2) Cancelled via unsubscribe token
        postJson("/api/v1/back-in-stock-alerts",
                "{\"skuId\":" + f.skuId() + ",\"email\":\"cancelled@example.test\"}", null, "203.0.113.12");
        ArgumentCaptor<String> confirmText = ArgumentCaptor.forClass(String.class);
        verify(mailClient, times(2)).send(anyString(), anyString(), anyString(), anyString(), confirmText.capture());
        List<String> texts = confirmText.getAllValues();
        String unsubToken = extractToken(texts.get(1), "/thong-bao-hang-ve/huy");
        String confirmToken = extractToken(texts.get(1), "/thong-bao-hang-ve/xac-nhan");
        postJson("/api/v1/back-in-stock-alerts/confirm", "{\"token\":\"" + confirmToken + "\"}", null, "203.0.113.12");
        var unsubResp = postJson("/api/v1/back-in-stock-alerts/unsubscribe", "{\"token\":\"" + unsubToken + "\"}", null, null);
        assertThat(unsubResp.statusCode()).isEqualTo(200);
        assertThat(mapper.readTree(unsubResp.body()).get("result").get("status").asText()).isEqualTo("CANCELLED");

        // Idempotent unsubscribe + invalid token check
        assertThat(postJson("/api/v1/back-in-stock-alerts/unsubscribe", "{\"token\":\"" + unsubToken + "\"}", null, null).statusCode())
                .isEqualTo(200);
        assertThatThrownBy(() -> alertService.unsubscribe("missing-token"))
                .isInstanceOf(AppException.class)
                .extracting(e -> ((AppException) e).getErrorCode())
                .isEqualTo(ErrorCode.EMAIL_TOKEN_INVALID);

        // 3) Expired (past 90 days)
        postJson("/api/v1/back-in-stock-alerts", "{\"skuId\":" + f.skuId() + "}", customerToken(f), null);
        db.update("update back_in_stock_alert set expires_at = now() - interval '1 day' where account_id = ?", f.accountId());
        db.update("update back_in_stock_alert set expires_at = now() - interval '1 day' where lower(email) = 'unconfirmed@example.test'");

        // Restock before expiry job runs -> still no email because expires_at <= now()
        clearInvocations(mailClient);
        db.update("update ton_kho set so_luong_vat_ly=5, so_luong_kha_dung=5 where ma_sku=?", f.skuId());
        worker.runBatch();
        verifyNoInteractions(mailClient);

        // Expiry job transitions overdue ACTIVE/PENDING_CONFIRM to EXPIRED
        int expired = alertService.expireOverdueAlerts();
        assertThat(expired).isEqualTo(2);
        assertThat(alertRepository.findByAccountIdOrderByCreatedAtDesc(f.accountId(), f.productId()).getFirst().getStatus())
                .isEqualTo(BackInStockAlertStatus.EXPIRED);
    }

    @Test
    void dryRunRespectsSettingAndStaffInventoryViewSeesActiveAlertCounts() throws Exception {
        Fixture f = createFixture(0);
        postJson("/api/v1/back-in-stock-alerts", "{\"skuId\":" + f.skuId() + "}", customerToken(f), null);
        // Unconfirmed guest should NOT count toward activeAlertCount
        postJson("/api/v1/back-in-stock-alerts",
                "{\"skuId\":" + f.skuId() + ",\"email\":\"pending@example.test\"}", null, "203.0.113.50");

        // Public product detail must NOT expose activeAlertCount
        SecurityContextHolder.clearContext();
        var publicProduct = productService.getProductById(f.productId());
        assertThat(publicProduct.getVariants().getFirst().getActiveAlertCount()).isNull();

        // Staff with PERM_INVENTORY_VIEW sees activeAlertCount = 1 in both inventory and product views
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken("staff_view", null,
                        TestAuthorities.staff(Set.of(Permission.INVENTORY_VIEW, Permission.PRODUCT_VIEW))));
        var staffProduct = productService.getProductById(f.productId());
        assertThat(staffProduct.getVariants().getFirst().getActiveAlertCount()).isEqualTo(1L);
        var stockRow = inventoryService.getStockBySkuId(f.skuId());
        assertThat(stockRow.getActiveAlertCount()).isEqualTo(1L);
        var stockPage = inventoryService.getStockList(PageRequest.of(0, 10), String.valueOf(f.skuId()), null, null, null);
        assertThat(stockPage.getContent().getFirst().getActiveAlertCount()).isEqualTo(1L);

        // Dry-run worker records DRY_RUN without calling BrevoMailClient
        clearInvocations(mailClient);
        db.update("update ton_kho set so_luong_vat_ly=5, so_luong_kha_dung=5 where ma_sku=?", f.skuId());
        var dryWorker = new NotificationWorker(db, txManager, mailClient, true, "http://127.0.0.1:3211");
        dryWorker.runBatch();
        verifyNoInteractions(mailClient);
        assertThat(db.queryForObject("select status from notification_mail where subscription='BACK_IN_STOCK'", String.class))
                .isEqualTo("DRY_RUN");
    }
}
