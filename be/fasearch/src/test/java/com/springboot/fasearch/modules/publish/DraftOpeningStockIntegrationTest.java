package com.springboot.fasearch.modules.publish;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import javax.imageio.ImageIO;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.data.domain.PageRequest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.support.TransactionTemplate;

import com.springboot.fasearch.common.enums.ReceiptStatus;
import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.analytics.repository.AnalyticsReadRepository;
import com.springboot.fasearch.modules.csv.CsvProductImportValidator;
import com.springboot.fasearch.modules.csv.service.interfaces.CsvProductImportService;
import com.springboot.fasearch.modules.inventory.dto.response.ImportReceiptItemRes;
import com.springboot.fasearch.modules.inventory.dto.response.ImportReceiptRes;
import com.springboot.fasearch.modules.inventory.service.interfaces.InventoryService;
import com.springboot.fasearch.modules.publish.dto.request.AdminDraftCreateReq;
import com.springboot.fasearch.modules.publish.dto.request.AdminDraftUpdateReq;
import com.springboot.fasearch.modules.publish.dto.request.AdminDraftVariantReq;
import com.springboot.fasearch.modules.publish.dto.response.AdminDraftRes;
import com.springboot.fasearch.modules.publish.service.interfaces.PublishService;
import com.springboot.fasearch.security.SecurityUtils;

@SpringBootTest
@AutoConfigureMockMvc
class DraftOpeningStockIntegrationTest {

    private static final String IMAGE = "/api/v1/products/images/opening-stock-fixture.jpg";

    @TempDir static Path images;

    @DynamicPropertySource
    static void imageDirectory(DynamicPropertyRegistry properties) {
        properties.add("product.image.upload-dir", () -> images.toString());
    }

    @Autowired JdbcTemplate db;
    @Autowired PublishService publish;
    @Autowired InventoryService inventory;
    @Autowired AnalyticsReadRepository analytics;
    @Autowired CsvProductImportService csvImport;
    @Autowired MockMvc mvc;
    @Autowired TransactionTemplate transactions;
    @MockitoBean PublishEventListener aiSyncListener;

    private String name;
    private long categoryId;

    @BeforeEach
    void createCategory() {
        name = "Opening stock " + UUID.randomUUID().toString().substring(0, 8);
        categoryId = db.queryForObject("insert into danh_muc(ten_danh_muc) values (?) returning ma_danh_muc",
                Long.class, name);
    }

    @Test
    void concurrentPublishAndRetryPostOneReceiptAndExposeItsStockInReports() throws Exception {
        var draft = newDraft(row("Black", 6), row("White", 0), row("Blue", 3));
        long productId;
        try (var executor = Executors.newFixedThreadPool(2)) {
            var first = executor.submit(() -> publish.publishDraft(draft.getDraftId(), draft.getVersion()));
            var retry = executor.submit(() -> publish.publishDraft(draft.getDraftId(), draft.getVersion()));
            productId = first.get(15, TimeUnit.SECONDS).getProductId();
            assertThat(retry.get(15, TimeUnit.SECONDS).getProductId()).isEqualTo(productId);
        }

        assertThat(visibleProductCount()).isEqualTo(1);
        assertThat(receiptCount(draft)).isEqualTo(1);
        assertThat(db.queryForObject("select created_product_id from product_draft where ma_ban_nhap = ?",
                Long.class, draft.getDraftId())).isEqualTo(productId);
        long receiptId = openingReceiptId(draft);
        var receipt = inventory.getImportReceiptById(receiptId);
        assertThat(receipt.getStatus()).isEqualTo(ReceiptStatus.COMPLETED);
        assertThat(receipt.getTotalQuantity()).isEqualTo(9);
        assertThat(receipt.getTotalAmount()).isEqualByComparingTo(BigDecimal.ZERO);
        assertThat(receipt.getNote()).contains("Tồn đầu kỳ", "Sản phẩm #" + productId, "Bản nháp #" + draft.getDraftId());
        assertThat(inventory.getImportReceipts(PageRequest.of(0, 10), receipt.getReceiptCode(), "Tồn đầu kỳ")
                .getContent()).extracting(ImportReceiptRes::getReceiptId).containsExactly(receiptId);

        long black = sku(productId, "Black");
        long white = sku(productId, "White");
        long blue = sku(productId, "Blue");
        assertThat(receipt.getItems()).extracting(ImportReceiptItemRes::getSkuId)
                .containsExactlyInAnyOrder(black, blue);
        assertThat(receipt.getItems()).allSatisfy(line -> assertThat(line.getImportPrice()).isZero());
        assertStock(black, 6);
        assertStock(white, 0);
        assertStock(blue, 3);
        assertThat(analytics.importedUnitsInRange(List.of(black, white, blue), "2000-01-01", "2100-01-01"))
                .extracting(line -> List.of(((Number) line[0]).longValue(), ((Number) line[1]).longValue()))
                .containsExactlyInAnyOrder(List.of(black, 6L), List.of(blue, 3L));
        assertThat(publish.publishDraft(draft.getDraftId(), draft.getVersion()).getProductId()).isEqualTo(productId);
        assertThat(receiptCount(draft)).isEqualTo(1);
        assertThat(assertThrows(AppException.class,
                () -> publish.publishDraft(draft.getDraftId(), draft.getVersion() + 1)).getErrorCode())
                .isEqualTo(ErrorCode.DATA_CONFLICT);
    }

    @Test
    void allZeroOrBlankStockCreatesZeroBalancesAndNoReceipt() {
        var draft = newDraft(row("Zero", 0), row("Blank", null));
        long productId = publish.publishDraft(draft.getDraftId(), draft.getVersion()).getProductId();

        assertThat(publish.publishDraft(draft.getDraftId(), draft.getVersion()).getProductId()).isEqualTo(productId);
        assertThat(openingReceiptId(draft)).isNull();
        assertThat(receiptCount(draft)).isZero();
        assertStock(sku(productId, "Zero"), 0);
        assertStock(sku(productId, "Blank"), 0);
    }

    @Test
    void linkedDraftKeepsExistingStockAndStartsNewSkuAtZero() {
        var original = newDraft(row("Original", 4));
        long productId = publish.publishDraft(original.getDraftId(), original.getVersion()).getProductId();
        long originalSku = sku(productId, "Original");
        var request = new AdminDraftCreateReq();
        request.setProductId(productId);
        var linked = publish.createDraft(request);
        var retained = row("Original", 91);
        retained.setSkuId(originalSku);
        var reviewed = update(linked, retained, row("Added", 77));

        assertThat(publish.publishDraft(reviewed.getDraftId(), reviewed.getVersion()).getProductId()).isEqualTo(productId);
        assertThat(openingReceiptId(linked)).isNull();
        assertThat(receiptCount(linked)).isZero();
        assertStock(originalSku, 4);
        assertStock(sku(productId, "Added"), 0);
    }

    @Test
    void csvDraftPostsStockEnteredAfterImport() {
        String content = String.join(",", CsvProductImportValidator.HEADERS) + "\r\n"
                + String.join(",", name, name, "", "", "Cotton", "Regular", "100000", "Csv", "M", "", "0") + "\r\n";
        var file = new MockMultipartFile("file", "products.csv", "text/csv",
                content.getBytes(StandardCharsets.UTF_8));
        var dryRun = csvImport.dryRun(file);
        assertThat(dryRun.errorCount()).isZero();
        var imported = csvImport.apply(file, dryRun.checksum()).drafts().getFirst();
        var draft = publish.getDraft(imported.draftId());
        assertThat(draft.getVariants().getFirst().getStock()).isNull();
        var reviewed = update(draft, row("Csv", 5));

        long productId = publish.publishDraft(reviewed.getDraftId(), reviewed.getVersion()).getProductId();

        assertThat(receiptCount(draft)).isEqualTo(1);
        assertStock(sku(productId, "Csv"), 5);
    }

    @Test
    void invalidReceiptRollsBackProductSkusAndDraft() {
        var draft = newDraft(row("Full", Integer.MAX_VALUE), row("Overflow", 1));

        assertThat(assertThrows(AppException.class,
                () -> publish.publishDraft(draft.getDraftId(), draft.getVersion())).getErrorCode())
                .isEqualTo(ErrorCode.INVALID_RECEIPT_ITEM);

        assertThat(visibleProductCount()).isZero();
        assertThat(openingReceiptId(draft)).isNull();
        assertThat(receiptCount(draft)).isZero();
        var open = publish.getDraft(draft.getDraftId());
        assertThat(open.getDraftState()).isEqualTo("DRAFT");
        assertThat(open.getVersion()).isEqualTo(draft.getVersion());
    }

    @Test
    void rollingBackPublicationRemovesThePostedReceiptAndPromotedImage() throws Exception {
        long draftId = newDraft(row("Rollback", 7)).getDraftId();
        var png = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(1, 1, BufferedImage.TYPE_INT_RGB), "png", png);
        String stagedUrl = publish.uploadDraftImage(draftId,
                new MockMultipartFile("file", "draft.png", "image/png", png.toByteArray()));
        var draft = publish.getDraft(draftId);

        Path promoted = transactions.execute(transaction -> {
            long productId = publish.publishDraft(draftId, draft.getVersion()).getProductId();
            assertThat(receiptCount(draft)).isEqualTo(1);
            assertStock(sku(productId, "Rollback"), 7);
            String imageUrl = db.queryForObject("select hinh_anh_sp from san_pham where ma_sp = ?",
                    String.class, productId);
            Path image = images.resolve(Path.of(imageUrl).getFileName());
            assertThat(image).exists();
            transaction.setRollbackOnly();
            return image;
        });

        assertThat(visibleProductCount()).isZero();
        assertThat(receiptCount(draft)).isZero();
        assertThat(openingReceiptId(draft)).isNull();
        assertThat(publish.getDraft(draftId).getDraftState()).isEqualTo("DRAFT");
        assertThat(promoted).doesNotExist();
        assertThat(images.resolve("drafts").resolve(Path.of(stagedUrl).getFileName())).exists();
    }

    @Test
    void demoCannotPublishEvenWithThePublishPermission() throws Exception {
        var draft = newDraft(row("Demo", 4));

        mvc.perform(post("/api/v1/admin/products/drafts/{draftId}/publish", draft.getDraftId())
                .with(user("demo_manager").authorities(new SimpleGrantedAuthority("PERM_PRODUCT_PUBLISH"),
                        new SimpleGrantedAuthority(SecurityUtils.DEMO_AUTHORITY)))
                .contentType("application/json")
                .content("{\"expectedVersion\":" + draft.getVersion() + "}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.errorCode").value("DEMO_READ_ONLY"));

        assertThat(visibleProductCount()).isZero();
        assertThat(receiptCount(draft)).isZero();
        assertThat(publish.getDraft(draft.getDraftId()).getDraftState()).isEqualTo("DRAFT");
    }

    private AdminDraftRes newDraft(AdminDraftVariantReq... rows) {
        var request = new AdminDraftCreateReq();
        request.setProductName(name);
        request.setCategoryId(categoryId);
        request.setPrice(BigDecimal.valueOf(100_000));
        request.setImageUrl(IMAGE);
        request.setVariants(List.of(rows));
        return publish.createDraft(request);
    }

    private AdminDraftRes update(AdminDraftRes draft, AdminDraftVariantReq... rows) {
        var request = new AdminDraftUpdateReq();
        request.setExpectedVersion(draft.getVersion());
        request.setImageUrl(IMAGE);
        request.setVariants(List.of(rows));
        return publish.updateDraft(draft.getDraftId(), request);
    }

    private static AdminDraftVariantReq row(String color, Integer stock) {
        var row = new AdminDraftVariantReq();
        row.setColor(color);
        row.setSize("M");
        row.setStock(stock);
        return row;
    }

    private Long openingReceiptId(AdminDraftRes draft) {
        return db.queryForObject("select opening_stock_receipt_id from product_draft where ma_ban_nhap = ?",
                Long.class, draft.getDraftId());
    }

    private long receiptCount(AdminDraftRes draft) {
        return db.queryForObject("select count(*) from phieu_nhap_kho where ghi_chu like ?",
                Long.class, "% · Bản nháp #" + draft.getDraftId());
    }

    private long visibleProductCount() {
        return db.queryForObject("select count(*) from san_pham where ten_sp = ? and da_xoa = false", Long.class, name);
    }

    private long sku(long productId, String color) {
        return db.queryForObject("select ma_sku from bien_the_sp where ma_sp = ? and mau_sac = ?",
                Long.class, productId, color);
    }

    private void assertStock(long skuId, int quantity) {
        var stock = inventory.getStockBySkuId(skuId);
        assertThat(stock.getPhysicalStock()).isEqualTo(quantity);
        assertThat(stock.getReservedStock()).isZero();
        assertThat(stock.getAvailableStock()).isEqualTo(quantity);
    }
}
