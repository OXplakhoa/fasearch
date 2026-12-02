package com.springboot.fasearch.modules.publish;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.support.TransactionTemplate;

import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.publish.PublishEventListener;
import com.springboot.fasearch.modules.publish.dto.request.AdminDraftCreateReq;
import com.springboot.fasearch.modules.publish.dto.request.AdminDraftUpdateReq;
import com.springboot.fasearch.modules.publish.dto.request.AdminDraftVariantReq;
import com.springboot.fasearch.modules.publish.dto.response.AdminDraftRes;
import com.springboot.fasearch.modules.publish.dto.response.AdminDraftVariantRes;
import com.springboot.fasearch.modules.publish.service.interfaces.PublishService;

@SpringBootTest
class LinkedDraftPublishIntegrationTest {

    @Autowired JdbcTemplate db;
    @Autowired PublishService publish;
    @Autowired TransactionTemplate tx;
    @MockitoBean PublishEventListener aiSyncListener;

    private String key;
    private long product;

    @BeforeEach
    void createProduct() {
        key = UUID.randomUUID().toString().substring(0, 8);
        long category = db.queryForObject("insert into danh_muc(ten_danh_muc) values (?) returning ma_danh_muc",
                Long.class, "Publish " + key);
        product = db.queryForObject("""
                insert into san_pham(ten_sp, ma_danh_muc, gia_ban, trang_thai, hinh_anh_sp)
                values (?, ?, 100, 'ACTIVE', '/api/v1/products/images/fixture.jpg') returning ma_sp
                """, Long.class, "Publish " + key, category);
    }

    @Test
    void hidesOnlyOmittedSnapshotSkusAndKeepsStockAndOrderHistory() {
        long removed = insertSku("Omit", barcode("OMIT"), 9);
        long retained = insertSku("Keep", null, 4);
        long ordered = insertSku("Sold", barcode("SOLD"), 8);
        long reserved = insertSku("Hold", barcode("HOLD"), 7);
        db.update("""
                update ton_kho set so_luong_tam_giu = 2, so_luong_kha_dung = 5 where ma_sku = ?
                """, reserved);
        long originalStockId = stockId(removed);
        long receipt = db.queryForObject(
                "insert into phieu_nhap_kho(ma_phieu) values (?) returning ma_phieu_nhap", Long.class, key);
        db.update("""
                insert into ct_phieu_nhap(ma_phieu_nhap, ma_sku, so_luong, gia_nhap, thanh_tien)
                values (?, ?, 9, 10, 90)
                """, receipt, removed);
        AdminDraftRes draft = openDraft();
        long addedLater = insertSku("Later", barcode("LATER"), 11);
        orderLine(order(), ordered);
        AdminDraftRes reviewed = save(draft, List.of(
                fromSnapshot(retained), newRow("New", barcode("NEW"), 25)));
        assertThat(publish.getDraft(draft.getDraftId()).getVariantSnapshot())
                .extracting(AdminDraftVariantRes::getSkuId)
                .containsExactlyInAnyOrder(removed, retained, ordered, reserved);
        assertThat(reviewed.getVariantSnapshot().stream().filter(row -> !row.getCanHide()))
                .extracting(AdminDraftVariantRes::getSkuId).containsExactlyInAnyOrder(ordered, reserved);

        publish.publishDraft(reviewed.getDraftId(), reviewed.getVersion());

        assertThat(hidden(removed)).isTrue();
        assertThat(stockId(removed)).isEqualTo(originalStockId);
        assertThat(db.queryForObject("select ma_sku from ct_phieu_nhap where ma_phieu_nhap = ?",
                Long.class, receipt)).isEqualTo(removed);
        assertThat(stock(removed)).containsExactly(9, 0, 9, false);
        assertThat(hidden(retained)).isFalse();
        assertThat(stock(retained)).containsExactly(4, 0, 4, false);
        assertThat(db.queryForObject("select ma_vach from bien_the_sp where ma_sku = ?", String.class, retained)).isNull();
        assertThat(hidden(ordered)).isFalse();
        assertThat(stock(ordered)).containsExactly(8, 0, 8, false);
        assertThat(hidden(reserved)).isFalse();
        assertThat(stock(reserved)).containsExactly(7, 2, 5, false);
        assertThat(hidden(addedLater)).isFalse();
        assertThat(stock(addedLater)).containsExactly(11, 0, 11, false);
        assertThat(db.queryForObject("select count(*) from ct_don_hang where ma_sku = ?", Long.class, ordered)).isEqualTo(1);
        long created = db.queryForObject("select ma_sku from bien_the_sp where ma_vach = ?", Long.class, barcode("NEW"));
        assertThat(stock(created)).containsExactly(0, 0, 0, false);
    }

    @Test
    void rejectsNewSkuCollisionWithoutChangingLaterSkuOrHidingOmittedSku() {
        long original = insertSku("Original", barcode("ORIGINAL"), 5);
        AdminDraftRes draft = openDraft();
        long later = insertSku("Later", barcode("LATER"), 7);
        AdminDraftRes reviewed = save(draft, List.of(newRow("Later", barcode("DRAFT"), 10)));

        assertThat(assertThrows(AppException.class,
                () -> publish.publishDraft(reviewed.getDraftId(), reviewed.getVersion())).getErrorCode())
                .isEqualTo(ErrorCode.DATA_CONFLICT);
        assertThat(hidden(original)).isFalse();
        assertThat(hidden(later)).isFalse();
        assertThat(stock(later)).containsExactly(7, 0, 7, false);
        assertThat(publish.getDraft(draft.getDraftId()).getDraftState()).isEqualTo("DRAFT");
    }

    @Test
    void legacyDraftPreservesUnprovenOmissionsAndStartsAdditionsAtZero() {
        long original = insertSku("Original", barcode("ORIGINAL"), 5);
        long draftId = db.queryForObject("""
                insert into product_draft(ma_sp, ten_sp, ma_danh_muc, gia_ban, hinh_anh_sp)
                select ma_sp, ten_sp, ma_danh_muc, gia_ban, hinh_anh_sp from san_pham where ma_sp = ?
                returning ma_ban_nhap
                """, Long.class, product);
        AdminDraftRes draft = save(publish.getDraft(draftId), List.of(newRow("Legacy addition", barcode("LEGACY"), 50)));

        publish.publishDraft(draftId, draft.getVersion());

        assertThat(hidden(original)).isFalse();
        assertThat(stock(original)).containsExactly(5, 0, 5, false);
        long created = db.queryForObject("select ma_sku from bien_the_sp where ma_vach = ?", Long.class, barcode("LEGACY"));
        assertThat(stock(created)).containsExactly(0, 0, 0, false);
    }

    @Test
    void rejectsSkuIdsOutsideSnapshot() {
        AdminDraftRes draft = openDraft();
        long later = insertSku("Later", barcode("LATER"), 5);

        assertThat(assertThrows(AppException.class, () -> save(draft, List.of(fromSnapshot(later)))).getErrorCode())
                .isEqualTo(ErrorCode.INVALID_REQUEST);
        assertThat(publish.getDraft(draft.getDraftId()).getVersion()).isEqualTo(draft.getVersion());
    }

    @Test
    void orderLineWaitingOnPublishCannotUseTheNewlyHiddenSku() throws Exception {
        long removed = insertSku("Remove", barcode("REMOVE"), 5);
        AdminDraftRes reviewed = save(openDraft(), List.of());
        long order = order();
        var checkoutPid = new CompletableFuture<Integer>();
        try (var executor = Executors.newSingleThreadExecutor()) {
            var checkout = tx.execute(status -> {
                publish.publishDraft(reviewed.getDraftId(), reviewed.getVersion());
                var future = executor.submit(() ->
                        assertThatThrownBy(() -> tx.executeWithoutResult(checkoutStatus -> {
                            checkoutPid.complete(db.queryForObject("select pg_backend_pid()", Integer.class));
                            orderLine(order, removed);
                        })).isInstanceOf(DataIntegrityViolationException.class)
                                .hasMessageContaining("no longer active"));
                awaitBlockedCheckout(checkoutPid);
                return future;
            });
            checkout.get(10, TimeUnit.SECONDS);
        }
        assertThat(hidden(removed)).isTrue();
        assertThat(stock(removed)).containsExactly(5, 0, 5, false);
    }

    private void awaitBlockedCheckout(CompletableFuture<Integer> checkoutPid) {
        try {
            int pid = checkoutPid.get(5, TimeUnit.SECONDS);
            long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
            while (System.nanoTime() < deadline) {
                if (Boolean.TRUE.equals(db.queryForObject(
                        "select exists(select 1 from pg_locks where pid = ? and not granted)", Boolean.class, pid))) {
                    return;
                }
                Thread.sleep(20);
            }
            throw new AssertionError("Order insert did not wait for the publish transaction");
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            throw new AssertionError(exception);
        } catch (java.util.concurrent.ExecutionException | java.util.concurrent.TimeoutException exception) {
            throw new AssertionError(exception);
        }
    }

    private AdminDraftRes openDraft() {
        var request = new AdminDraftCreateReq();
        request.setProductId(product);
        return publish.createDraft(request);
    }

    private AdminDraftRes save(AdminDraftRes draft, List<AdminDraftVariantReq> variants) {
        var request = new AdminDraftUpdateReq();
        request.setExpectedVersion(draft.getVersion());
        request.setVariants(variants);
        return publish.updateDraft(draft.getDraftId(), request);
    }

    private AdminDraftVariantReq fromSnapshot(long skuId) {
        AdminDraftVariantReq row = newRow("Keep", null, 0);
        row.setSkuId(skuId);
        return row;
    }

    private AdminDraftVariantReq newRow(String color, String barcode, int stock) {
        var row = new AdminDraftVariantReq();
        row.setColor(color);
        row.setSize("M");
        row.setBarcode(barcode);
        row.setStock(stock);
        return row;
    }

    private String barcode(String label) {
        return key.toUpperCase(Locale.ROOT) + "-" + label;
    }

    private long insertSku(String color, String barcode, int stock) {
        long sku = db.queryForObject("""
                insert into bien_the_sp(ma_sp, mau_sac, kich_co, ma_vach) values (?, ?, 'M', ?) returning ma_sku
                """, Long.class, product, color, barcode);
        db.update("insert into ton_kho(ma_sku, so_luong_vat_ly, so_luong_kha_dung) values (?, ?, ?)", sku, stock, stock);
        return sku;
    }

    private long order() {
        return db.queryForObject("insert into don_hang(trang_thai) values ('COMPLETED') returning ma_don_hang", Long.class);
    }

    private void orderLine(long order, long sku) {
        db.update("insert into ct_don_hang(ma_don_hang, ma_sku, so_luong, don_gia) values (?, ?, 1, 100)", order, sku);
    }

    private boolean hidden(long sku) {
        return db.queryForObject("select da_xoa from bien_the_sp where ma_sku = ?", Boolean.class, sku);
    }

    private long stockId(long sku) {
        return db.queryForObject("select ma_ton_kho from ton_kho where ma_sku = ?", Long.class, sku);
    }

    private List<Object> stock(long sku) {
        return db.queryForObject("""
                select so_luong_vat_ly, so_luong_tam_giu, so_luong_kha_dung, da_xoa from ton_kho where ma_sku = ?
                """, (rs, row) -> List.of(rs.getInt(1), rs.getInt(2), rs.getInt(3), rs.getBoolean(4)), sku);
    }
}
