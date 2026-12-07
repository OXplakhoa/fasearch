package com.springboot.fasearch.modules.publish;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.math.BigDecimal;
import java.nio.file.Path;
import java.util.List;
import java.util.Set;
import java.util.UUID;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.support.TransactionTemplate;

import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.inventory.dto.request.ImportReceiptCreateReq;
import com.springboot.fasearch.modules.inventory.dto.request.ImportReceiptItemReq;
import com.springboot.fasearch.modules.inventory.service.interfaces.InventoryService;
import com.springboot.fasearch.modules.product.dto.request.VariantCreateReq;
import com.springboot.fasearch.modules.product.dto.request.VariantUpdateReq;
import com.springboot.fasearch.modules.product.service.interfaces.ProductService;
import com.springboot.fasearch.modules.product.service.interfaces.ProductVariantService;
import com.springboot.fasearch.modules.publish.client.FashionAiPublishClient;
import com.springboot.fasearch.modules.publish.dto.request.AdminDraftCreateReq;
import com.springboot.fasearch.modules.publish.dto.request.AdminDraftUpdateReq;
import com.springboot.fasearch.modules.publish.dto.request.AdminDraftVariantReq;
import com.springboot.fasearch.modules.publish.service.impl.AiSyncIndexMaintenanceService;
import com.springboot.fasearch.modules.publish.service.interfaces.PublishService;
import com.springboot.fasearch.modules.trash.service.interfaces.TrashService;
import com.springboot.fasearch.security.SecurityUtils;
import com.springboot.fasearch.security.TestAuthorities;

@SpringBootTest
@AutoConfigureMockMvc
class AiSyncOutboxPostgresIntegrationTest {

    private static final String IMAGE = "/api/v1/products/images/ai-sync-fixture.jpg";

    @TempDir static Path images;

    @DynamicPropertySource
    static void imageDirectory(DynamicPropertyRegistry properties) {
        properties.add("product.image.upload-dir", () -> images.toString());
    }

    @Autowired JdbcTemplate db;
    @Autowired PublishService publishService;
    @Autowired ProductService productService;
    @Autowired ProductVariantService variantService;
    @Autowired InventoryService inventoryService;
    @Autowired TrashService trashService;
    @Autowired AiSyncIndexMaintenanceService maintenanceService;
    @Autowired TransactionTemplate transactions;
    @Autowired MockMvc mvc;
    @MockitoBean FashionAiPublishClient aiPublishClient;

    private String key;
    private long categoryId;

    @BeforeEach
    void setUp() {
        reset(aiPublishClient);
        when(aiPublishClient.upsertProduct(any(), any(), any(), any(), any(), any(), any()))
                .thenReturn(new FashionAiPublishClient.IndexedPoint("1"));
        key = UUID.randomUUID().toString().substring(0, 8);
        categoryId = db.queryForObject(
                "insert into danh_muc(ten_danh_muc) values (?) returning ma_danh_muc",
                Long.class, "AiSync " + key);
    }

    @Test
    void editPriceAndStockSkipSyncWhileIndexEditsCoalesceDeleteAndRestore() {
        // 1. Publish new product -> UPSERT synced
        var createdDraft = createNewDraft("Ao Goc " + key, "200000", "Den", key + "-B1", 5);
        long productId = publishService.publishDraft(createdDraft.getDraftId(), createdDraft.getVersion()).getProductId();
        long skuId = skuId(productId, key + "-B1");

        verify(aiPublishClient, times(1)).upsertProduct(eq(productId), eq("Ao Goc " + key), any(), any(), any(), any(), any());
        assertSyncRow(productId, "UPSERT", "READY");
        clearInvocations(aiPublishClient);

        // 2. Price-only edit via linked draft + stock import -> NO AI sync job enqueued or sent
        var priceDraftReq = new AdminDraftCreateReq();
        priceDraftReq.setProductId(productId);
        var priceDraft = publishService.createDraft(priceDraftReq);
        var priceUpdate = new AdminDraftUpdateReq();
        priceUpdate.setExpectedVersion(priceDraft.getVersion());
        priceUpdate.setPrice(new BigDecimal("299000"));
        var savedPriceDraft = publishService.updateDraft(priceDraft.getDraftId(), priceUpdate);
        publishService.publishDraft(savedPriceDraft.getDraftId(), savedPriceDraft.getVersion());

        inventoryService.createImportReceipt(ImportReceiptCreateReq.builder()
                .supplierName("NCC")
                .items(List.of(ImportReceiptItemReq.builder().skuId(skuId).quantity(4).importPrice(BigDecimal.TEN).build()))
                .build(), null);

        verify(aiPublishClient, never()).upsertProduct(any(), any(), any(), any(), any(), any(), any());
        verify(aiPublishClient, never()).deleteProduct(any());
        assertSyncRow(productId, "UPSERT", "READY");

        // 3. Coalesce 10 rapid index edits into a single product_ai_sync row with newest version
        doThrow(new AppException(ErrorCode.AI_SERVICE_UNAVAILABLE, "outage"))
                .when(aiPublishClient).upsertProduct(eq(productId), any(), any(), any(), any(), any(), any());
        long latestVersion = transactions.execute(status -> {
            variantService.updateVariant(skuId, VariantUpdateReq.builder().color("Do").build());
            for (int i = 0; i < 9; i++) {
                variantService.updateVariant(skuId, VariantUpdateReq.builder().color("Mau" + i).build());
            }
            return db.queryForObject("select publication_version from san_pham where ma_sp = ?", Long.class, productId);
        });
        assertThat(db.queryForObject("select count(*) from product_ai_sync where ma_sp = ?", Integer.class, productId))
                .isEqualTo(1);
        assertThat(db.queryForObject("select phien_ban from product_ai_sync where ma_sp = ?", Long.class, productId))
                .isEqualTo(latestVersion);
        assertSyncRow(productId, "UPSERT", "FAILED");

        // Recover AI and retry -> READY
        reset(aiPublishClient);
        when(aiPublishClient.upsertProduct(any(), any(), any(), any(), any(), any(), any()))
                .thenReturn(new FashionAiPublishClient.IndexedPoint(String.valueOf(productId)));
        publishService.retryAiSync(productId);
        assertSyncRow(productId, "UPSERT", "READY");
        clearInvocations(aiPublishClient);

        // 4. Deleting the last active variant -> DELETE job -> Qdrant delete called
        db.update("update ton_kho set so_luong_vat_ly = 0, so_luong_kha_dung = 0 where ma_sku = ?", skuId);
        db.update("delete from ct_phieu_nhap where ma_sku = ?", skuId);
        variantService.deleteVariant(skuId, "Het mau");
        verify(aiPublishClient).deleteProduct(productId);
        assertSyncRow(productId, "DELETE", "READY");
        clearInvocations(aiPublishClient);

        // 5. Restoring variant on published product -> UPSERT job -> Qdrant upsert called
        trashService.restoreVariant(skuId);
        verify(aiPublishClient).upsertProduct(eq(productId), any(), any(), any(), any(), any(), any());
        assertSyncRow(productId, "UPSERT", "READY");
        clearInvocations(aiPublishClient);

        // 6. Unpublish + soft-delete (trash) -> DELETE survives soft delete
        publishService.unpublishProduct(productId, "Ngung ban");
        verify(aiPublishClient, times(1)).deleteProduct(productId);
        clearInvocations(aiPublishClient);

        productService.deleteProduct(productId, "Don thung rac");
        verify(aiPublishClient, times(1)).deleteProduct(productId);
        assertSyncRow(productId, "DELETE", "READY");
    }

    @Test
    void nightlyReconcileAndFullReindexHandleDiffsAndPermissions() throws Exception {
        // One published product (missing in Qdrant), one draft product, one soft-deleted product (orphan in Qdrant)
        var pubDraft = createNewDraft("Pub " + key, "150000", "Den", key + "-P1", 0);
        long publishedId = publishService.publishDraft(pubDraft.getDraftId(), pubDraft.getVersion()).getProductId();

        var unpubDraft = createNewDraft("Unpub " + key, "150000", "Trang", key + "-U1", 0);
        long unpublishedId = publishService.publishDraft(unpubDraft.getDraftId(), unpubDraft.getVersion()).getProductId();
        publishService.unpublishProduct(unpublishedId, "off");
        productService.deleteProduct(unpublishedId, "trashed");

        long draftProductId = db.queryForObject("""
                insert into san_pham(ten_sp, ma_danh_muc, gia_ban, trang_thai, publication_status, publication_version)
                values (?, ?, 100000, 'ACTIVE', 'DRAFT', 0) returning ma_sp
                """, Long.class, "DraftOnly " + key, categoryId);

        long phantomOrphanId = 999_888_777L;
        db.update("delete from product_ai_sync where ma_sp in (?, ?, ?, ?)",
                publishedId, unpublishedId, draftProductId, phantomOrphanId);
        reset(aiPublishClient);
        when(aiPublishClient.listIndexedProductIds()).thenReturn(Set.of(unpublishedId, phantomOrphanId));

        var reconcile = maintenanceService.reconcileIndex();
        assertThat(reconcile.isSkippedAlreadyRunning()).isFalse();
        assertThat(reconcile.getMissingEnqueued()).isGreaterThanOrEqualTo(1);
        assertThat(reconcile.getOrphanEnqueued()).isEqualTo(2L);
        assertSyncRow(publishedId, "UPSERT", "PENDING");
        assertSyncRow(unpublishedId, "DELETE", "PENDING");
        assertSyncRow(phantomOrphanId, "DELETE", "PENDING");
        assertThat(db.queryForObject("select count(*) from product_ai_sync where ma_sp = ?",
                Integer.class, draftProductId)).isZero();

        // Drain via reconciler -> executes UPSERT for publishedId and DELETE for orphans (even phantom ID without san_pham row)
        // Drain these specific jobs (the shared test DB may hold other older PENDING rows).
        publishService.reconcilePending(publishedId);
        publishService.reconcilePending(unpublishedId);
        publishService.reconcilePending(phantomOrphanId);
        verify(aiPublishClient).upsertProduct(eq(publishedId), eq("Pub " + key), any(), any(), any(), any(), any());
        verify(aiPublishClient).deleteProduct(unpublishedId);
        verify(aiPublishClient).deleteProduct(phantomOrphanId);
        assertSyncRow(publishedId, "UPSERT", "READY");
        assertSyncRow(unpublishedId, "DELETE", "READY");
        assertSyncRow(phantomOrphanId, "DELETE", "READY");

        // Full reindex endpoint RBAC & queue behavior
        mvc.perform(post("/api/v1/admin/products/ai-sync/reindex")
                .with(user("cust").authorities(TestAuthorities.forRole("CUSTOMER"))))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/v1/admin/products/ai-sync/reindex")
                .with(user("staff_no_pub").authorities(TestAuthorities.staffAllExcept(
                        com.springboot.fasearch.security.Permission.PRODUCT_PUBLISH))))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/v1/admin/products/ai-sync/reindex")
                .with(user("demo").authorities(
                        new SimpleGrantedAuthority("PERM_PRODUCT_PUBLISH"),
                        new SimpleGrantedAuthority(SecurityUtils.DEMO_AUTHORITY))))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.errorCode").value("DEMO_READ_ONLY"));

        mvc.perform(post("/api/v1/admin/products/ai-sync/reindex")
                .with(user("admin").authorities(TestAuthorities.admin())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.result.enqueuedCount").isNumber());

        assertSyncRow(publishedId, "UPSERT", "PENDING");
        assertThat(db.queryForObject("select count(*) from product_ai_sync where ma_sp = ?",
                Integer.class, draftProductId)).isZero();
        assertSyncRow(unpublishedId, "DELETE", "READY");

        db.update("delete from product_ai_sync where ma_sp = ?", phantomOrphanId);
    }

    private com.springboot.fasearch.modules.publish.dto.response.AdminDraftRes createNewDraft(
            String name, String price, String color, String barcode, int stock) {
        var req = new AdminDraftCreateReq();
        req.setProductName(name);
        req.setCategoryId(categoryId);
        req.setPrice(new BigDecimal(price));
        req.setImageUrl(IMAGE);
        var v = new AdminDraftVariantReq();
        v.setColor(color);
        v.setSize("M");
        v.setBarcode(barcode);
        v.setStock(stock);
        req.setVariants(List.of(v));
        return publishService.createDraft(req);
    }

    private long skuId(long productId, String barcode) {
        return db.queryForObject("select ma_sku from bien_the_sp where ma_sp = ? and ma_vach = ?",
                Long.class, productId, barcode.toUpperCase(java.util.Locale.ROOT));
    }

    private void assertSyncRow(long productId, String operation, String status) {
        var row = db.queryForMap(
                "select operation, trang_thai from product_ai_sync where ma_sp = ?", productId);
        assertThat(row.get("operation")).isEqualTo(operation);
        assertThat(row.get("trang_thai")).isEqualTo(status);
    }
}
