package com.springboot.fasearch.modules.inventory;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.support.TransactionTemplate;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.springboot.fasearch.common.enums.AccountStatus;
import com.springboot.fasearch.common.enums.RoleType;
import com.springboot.fasearch.modules.auth.entity.Account;
import com.springboot.fasearch.modules.auth.repository.AccountRepository;
import com.springboot.fasearch.modules.auth.repository.RoleRepository;
import com.springboot.fasearch.modules.inventory.entity.Inventory;
import com.springboot.fasearch.modules.inventory.repository.InventoryRepository;
import com.springboot.fasearch.modules.order.entity.Cart;
import com.springboot.fasearch.modules.order.entity.CartItem;
import com.springboot.fasearch.modules.order.repository.CartItemRepository;
import com.springboot.fasearch.modules.order.repository.CartRepository;
import com.springboot.fasearch.modules.product.entity.Category;
import com.springboot.fasearch.modules.product.entity.Product;
import com.springboot.fasearch.modules.product.entity.ProductVariant;
import com.springboot.fasearch.modules.product.repository.CategoryRepository;
import com.springboot.fasearch.modules.product.repository.ProductRepository;
import com.springboot.fasearch.modules.product.repository.ProductVariantRepository;
import com.springboot.fasearch.modules.user.entity.Customer;
import com.springboot.fasearch.modules.user.repository.UserRepository;
import com.springboot.fasearch.security.JwtProvider;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class StockPostingIntegrationTest {

    private static final String INVENTORY = "/api/v1/inventory";
    private static final String IMPORTS = INVENTORY + "/import-receipts";
    private static final String EXPORTS = INVENTORY + "/export-receipts";
    private final HttpClient http = HttpClient.newHttpClient();
    private final ObjectMapper json = new ObjectMapper();

    @DynamicPropertySource
    static void datasource(DynamicPropertyRegistry properties) {
        String database = System.getenv("DEMO_TEST_DB_NAME");
        String dbPort = System.getenv("DEMO_TEST_DB_PORT");
        if (database == null || database.isBlank() || dbPort == null || dbPort.isBlank()
                || "55442".equals(dbPort)) {
            throw new IllegalStateException("Configure DEMO_TEST_DB_NAME and DEMO_TEST_DB_PORT for isolated PostgreSQL");
        }
        properties.add("spring.datasource.url", () -> "jdbc:postgresql://"
                + System.getenv().getOrDefault("DEMO_TEST_DB_HOST", "127.0.0.1") + ":" + dbPort + "/" + database);
        properties.add("spring.datasource.username", () -> System.getenv().getOrDefault("DEMO_TEST_DB_USER", "postgres"));
        properties.add("spring.datasource.password", () -> System.getenv().getOrDefault("DEMO_TEST_DB_PASSWORD", ""));
    }

    @LocalServerPort private int port;
    @Autowired private JwtProvider jwt;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private TransactionTemplate transactions;
    @Autowired private AccountRepository accounts;
    @Autowired private RoleRepository roles;
    @Autowired private UserRepository customers;
    @Autowired private CartRepository carts;
    @Autowired private CartItemRepository cartItems;
    @Autowired private CategoryRepository categories;
    @Autowired private ProductRepository products;
    @Autowired private ProductVariantRepository variants;
    @Autowired private InventoryRepository inventory;

    private String adminToken;
    private String suffix;
    private String barcodeToken;
    private ProductVariant stocked;
    private ProductVariant unstocked;

    @BeforeEach
    void createSkus() {
        suffix = Long.toString(System.nanoTime(), 36);
        // Letters only: the sku filter also matches barcode substrings, so a digit run must never equal a variant id.
        barcodeToken = suffix.chars().mapToObj(c -> String.valueOf((char) ('a' + Character.digit(c, 36) % 26)))
                .collect(java.util.stream.Collectors.joining());
        Account admin = accounts.findByUsername("owner").orElseThrow();
        adminToken = jwt.generateToken(admin.getUsername(), "OWNER", admin.getId());
        Category category = categories.save(Category.builder().categoryName("Stock posting " + suffix).build());
        Product product = products.save(Product.builder().productName("Stock posting " + suffix)
                .category(category).price(new BigDecimal("100000")).build());
        stocked = variants.save(ProductVariant.builder().product(product).color("Black").size("M")
                .barcode("POST-A-" + barcodeToken).build());
        unstocked = variants.save(ProductVariant.builder().product(product).color("White").size("L")
                .barcode("POST-B-" + barcodeToken).build());
        inventory.save(Inventory.builder().variant(stocked).physicalStock(5).availableStock(5).build());
    }

    @Test
    void getForUnstockedSkuReturnsZeroWithoutCreatingAStockRow() throws Exception {
        var response = send("GET", INVENTORY + "/stock/" + unstocked.getId(), adminToken, null, null)
                .get(15, TimeUnit.SECONDS);
        assertThat(response.statusCode()).isEqualTo(200);
        JsonNode stock = result(response);
        assertThat(stock.path("skuId").asLong()).isEqualTo(unstocked.getId());
        assertQuantities(stock, 0, 0, 0);
        assertThat(inventory.findByVariantId(unstocked.getId())).isEmpty();
    }

    @Test
    void importWaitsForCheckoutAndPreservesItsCommittedReservation() throws Exception {
        String buyerToken = buyerWithCart();
        var requests = transactions.execute(status -> {
            holdStockRow();
            var checkout = post("/api/v1/orders/checkout", buyerToken, null, """
                    {"deliveryAddress":"12 Hàng Bài, Phường Hoàn Kiếm, Thành phố Hà Nội","province":"Thành phố Hà Nội","ward":"Phường Hoàn Kiếm","paymentMethod":"COD","shippingFee":30000}
                    """);
            awaitStockWaiters(1);
            var receipt = post(IMPORTS, adminToken, null, importBody(stocked, 3));
            awaitStockWaiters(2);
            return new PendingRequests(checkout, receipt);
        });

        assertThat(requests.first().get(15, TimeUnit.SECONDS).statusCode()).isEqualTo(201);
        assertThat(requests.second().get(15, TimeUnit.SECONDS).statusCode()).isEqualTo(201);
        assertQuantities(stock(stocked), 8, 2, 6);
    }

    @Test
    void concurrentExportsUseAggregateQuantitiesAndCannotOversell() throws Exception {
        String body = """
                {"exportType":"OTHER","note":"%s","items":[{"skuId":%d,"quantity":2},{"skuId":%d,"quantity":2}]}
                """.formatted(suffix, stocked.getId(), stocked.getId());
        var requests = transactions.execute(status -> {
            holdStockRow();
            var first = post(EXPORTS, adminToken, null, body);
            awaitStockWaiters(1);
            var second = post(EXPORTS, adminToken, null, body);
            awaitStockWaiters(2);
            return new PendingRequests(first, second);
        });

        assertThat(requests.first().get(15, TimeUnit.SECONDS).statusCode()).isEqualTo(201);
        assertThat(requests.second().get(15, TimeUnit.SECONDS).statusCode()).isEqualTo(400);
        assertQuantities(stock(stocked), 1, 0, 1);
    }

    @Test
    void concurrentImportReplayReturnsOneReceiptAndChangedPayloadConflicts() throws Exception {
        String key = UUID.randomUUID().toString();
        String body = importBody(unstocked, 3);
        var first = post(IMPORTS, adminToken, key, body);
        var retry = post(IMPORTS, adminToken, key, body);
        assertThat(result(first.get(15, TimeUnit.SECONDS)).path("receiptId").asLong())
                .isPositive()
                .isEqualTo(result(retry.get(15, TimeUnit.SECONDS)).path("receiptId").asLong());
        assertThat(post(IMPORTS, adminToken, key, importBody(unstocked, 4))
                .get(15, TimeUnit.SECONDS).statusCode()).isEqualTo(409);
        assertQuantities(stock(unstocked), 3, 0, 3);
    }

    @Test
    void exportReplaySucceedsEvenAfterTheFirstReceiptUsesAllAvailableStock() throws Exception {
        String key = UUID.randomUUID().toString();
        String body = """
                {"exportType":"OTHER","items":[{"skuId":%d,"quantity":5}]}
                """.formatted(stocked.getId());
        var first = post(EXPORTS, adminToken, key, body).get(15, TimeUnit.SECONDS);
        var replay = post(EXPORTS, adminToken, key, body).get(15, TimeUnit.SECONDS);
        assertThat(first.statusCode()).isEqualTo(201);
        assertThat(replay.statusCode()).isEqualTo(201);
        assertThat(result(replay).path("receiptId").asLong()).isEqualTo(result(first).path("receiptId").asLong());
        assertQuantities(stock(stocked), 0, 0, 0);
    }

    @Test
    void simultaneousReceiptsOnDisjointSkusGetDistinctNumbers() throws Exception {
        var first = post(IMPORTS, adminToken, null, importBody(stocked, 1));
        var second = post(IMPORTS, adminToken, null, importBody(unstocked, 1));
        var a = result(first.get(15, TimeUnit.SECONDS)).path("receiptCode").asText();
        var b = result(second.get(15, TimeUnit.SECONDS)).path("receiptCode").asText();
        assertThat(a).matches("NK-[0-9]{8}-[0-9]{3,}");
        assertThat(b).matches("NK-[0-9]{8}-[0-9]{3,}").isNotEqualTo(a);
    }

    @Test
    void concurrentFirstImportsInitializeOneStockRowAndKeepBothReceipts() throws Exception {
        var first = post(IMPORTS, adminToken, null, importBody(unstocked, 2));
        var second = post(IMPORTS, adminToken, null, importBody(unstocked, 3));
        assertThat(first.get(15, TimeUnit.SECONDS).statusCode()).isEqualTo(201);
        assertThat(second.get(15, TimeUnit.SECONDS).statusCode()).isEqualTo(201);
        assertQuantities(stock(unstocked), 5, 0, 5);
    }

    @Test
    void stocktakeCreationRecordsCountsWithoutPostingAnAdjustment() throws Exception {
        String body = """
                {"records":[{"skuId":%d,"actualCount":2},{"skuId":%d,"actualCount":4}]}
                """.formatted(stocked.getId(), unstocked.getId());
        var response = post(INVENTORY + "/stocktakes", adminToken, null, body).get(15, TimeUnit.SECONDS);
        assertThat(response.statusCode()).isEqualTo(201);
        JsonNode stocktake = result(response);
        assertThat(stocktake.path("status").asText()).isEqualTo("PENDING_APPROVAL");
        assertThat(stocktake.path("stocktakeCode").asText()).matches("KK-[0-9]{8}-[0-9]{3,}");
        assertThat(stocktake.get("discrepancies")).hasSize(2);
        assertQuantities(stock(stocked), 5, 0, 5);
        assertThat(inventory.findByVariantId(unstocked.getId())).isEmpty();
    }

    @Test
    void concurrentApprovalsPostOneAdjustmentAndRejectTheSecondVersion() throws Exception {
        JsonNode saved = createStocktake(3);
        String path = INVENTORY + "/stocktakes/" + saved.path("stocktakeId").asLong() + "/decision";
        String approval = """
                {"decision":"APPROVE","version":0}
                """;
        var requests = transactions.execute(status -> {
            holdStockRow();
            var first = post(path, adminToken, null, approval);
            awaitStockWaiters(1);
            var second = post(path, adminToken, null, approval);
            awaitWaiters("phieu_kiem_ke", 1);
            return new PendingRequests(first, second);
        });

        JsonNode posted = result(requests.first().get(15, TimeUnit.SECONDS));
        assertThat(posted.path("status").asText()).isEqualTo("RECONCILED");
        assertThat(posted.path("version").asLong()).isEqualTo(1);
        assertThat(requests.second().get(15, TimeUnit.SECONDS).statusCode()).isEqualTo(409);
        assertQuantities(stock(stocked), 3, 0, 3);
    }

    @Test
    void approvalRequiresCurrentDocumentAndBalanceVersionsEvenAfterAnEqualCounterMovement() throws Exception {
        JsonNode saved = createStocktake(4);
        long id = saved.path("stocktakeId").asLong();
        String path = INVENTORY + "/stocktakes/" + id;
        assertThat(decide(path, """
                {"decision":"APPROVE","version":1}
                """).statusCode()).isEqualTo(409);
        JsonNode imported = result(post(IMPORTS, adminToken, null, importBody(stocked, 2)).get(15, TimeUnit.SECONDS));
        result(post(IMPORTS + "/" + imported.path("receiptId").asLong() + "/reversal", adminToken, null,
                """
                {"reason":"Incorrect entry"}
                """).get(15, TimeUnit.SECONDS));

        assertThat(decide(path, """
                {"decision":"APPROVE","version":0}
                """).statusCode()).isEqualTo(409);
        assertQuantities(stock(stocked), 5, 0, 5);
        assertThat(read(path).path("status").asText()).isEqualTo("PENDING_APPROVAL");
        assertThat(result(decide(path, """
                {"decision":"REJECT","version":0,"reason":"Count again"}
                """)).path("status").asText()).isEqualTo("CANCELLED");
        assertQuantities(stock(stocked), 5, 0, 5);
    }

    @Test
    void approvalInitializesMissingStockAndProtectsReservationsOnEveryLine() throws Exception {
        jdbc.update("""
                UPDATE ton_kho SET so_luong_tam_giu = 2, so_luong_kha_dung = 3 WHERE ma_sku = ?
                """, stocked.getId());
        String counts = """
                {"records":[{"skuId":%d,"actualCount":1},{"skuId":%d,"actualCount":4}]}
                """.formatted(stocked.getId(), unstocked.getId());
        String path = stocktakePath(result(post(INVENTORY + "/stocktakes", adminToken, null, counts).get(15, TimeUnit.SECONDS)));
        String approval = """
                {"decision":"APPROVE","version":0}
                """;
        assertThat(decide(path, approval).statusCode()).isEqualTo(409);
        assertThat(inventory.findByVariantId(unstocked.getId())).isEmpty();
        assertQuantities(stock(stocked), 5, 2, 3);

        counts = """
                {"records":[{"skuId":%d,"actualCount":3},{"skuId":%d,"actualCount":4}]}
                """.formatted(stocked.getId(), unstocked.getId());
        path = stocktakePath(result(post(INVENTORY + "/stocktakes", adminToken, null, counts).get(15, TimeUnit.SECONDS)));
        assertThat(decide(path, approval).statusCode()).isEqualTo(200);
        assertQuantities(stock(stocked), 3, 2, 1);
        assertQuantities(stock(unstocked), 4, 0, 4);
    }

    @Test
    void reversalReplaysOneCounterReceiptAndBothDocumentsLinkToEachOther() throws Exception {
        JsonNode source = result(post(EXPORTS, adminToken, null, """
                {"exportType":"TRANSFER","items":[{"skuId":%d,"quantity":2}]}
                """.formatted(stocked.getId())).get(15, TimeUnit.SECONDS));
        long sourceId = source.path("receiptId").asLong();
        assertQuantities(stock(stocked), 3, 0, 3);

        String path = EXPORTS + "/" + sourceId + "/reversal";
        String body = """
                {"reason":"Wrong quantity"}
                """;
        var first = post(path, adminToken, null, body);
        var retry = post(path, adminToken, null, body);
        JsonNode counter = result(first.get(15, TimeUnit.SECONDS));
        long counterId = counter.path("receiptId").asLong();
        assertThat(counterId).isPositive().isEqualTo(result(retry.get(15, TimeUnit.SECONDS)).path("receiptId").asLong());
        assertThat(counter.path("reversesExportId").asLong()).isEqualTo(sourceId);
        assertThat(counter.path("totalAmount").asLong()).isZero();
        assertThat(counter.path("reversible").asBoolean()).isFalse();
        assertThat(counter.path("note").asText()).isEqualTo("Wrong quantity");

        JsonNode original = read(EXPORTS + "/" + sourceId);
        assertThat(original.path("reversalReceiptId").asLong()).isEqualTo(counterId);
        assertThat(original.path("status").asText()).isEqualTo("COMPLETED");
        assertThat(original.path("totalQuantity").asInt()).isEqualTo(2);
        assertThat(original.path("exportType").asText()).isEqualTo("TRANSFER");
        assertThat(post(IMPORTS + "/" + counterId + "/reversal", adminToken, null, body)
                .get(15, TimeUnit.SECONDS).statusCode()).isEqualTo(409);
        assertQuantities(stock(stocked), 5, 0, 5);

        Integer createAuditCount = jdbc.queryForObject("""
                SELECT count(*) FROM activity_log
                WHERE object_type = 'IMPORT_RECEIPT' AND object_id = ? AND action = 'CREATE'
                """, Integer.class, String.valueOf(counterId));
        assertThat(createAuditCount).isEqualTo(1);
        Long auditedSourceId = jdbc.queryForObject("""
                SELECT (changes->'reverses_export_id'->>'after')::bigint FROM activity_log
                WHERE object_type = 'IMPORT_RECEIPT' AND object_id = ? AND action = 'CREATE'
                """, Long.class, String.valueOf(counterId));
        assertThat(auditedSourceId).isEqualTo(sourceId);

        jdbc.update("UPDATE phieu_nhap_kho SET da_xoa = true WHERE ma_phieu_nhap = ?", counterId);
        assertThat(post(path, adminToken, null, body).get(15, TimeUnit.SECONDS).statusCode()).isEqualTo(409);
        JsonNode afterSoftDelete = read(EXPORTS + "/" + sourceId);
        assertThat(afterSoftDelete.path("reversible").asBoolean()).isFalse();
        assertThat(afterSoftDelete.hasNonNull("reversalReceiptId")).isFalse();
    }

    @Test
    void reversingAnImportCannotTakeReservedUnitsAndHasNoPartialEffect() throws Exception {
        JsonNode source = result(post(IMPORTS, adminToken, null, importBody(stocked, 3)).get(15, TimeUnit.SECONDS));
        long sourceId = source.path("receiptId").asLong();
        String path = IMPORTS + "/" + sourceId;
        jdbc.update("""
                UPDATE ton_kho SET so_luong_tam_giu = 6, so_luong_kha_dung = 2 WHERE ma_sku = ?
                """, stocked.getId());
        String body = """
                {"reason":"Wrong delivery"}
                """;
        assertThat(post(path + "/reversal", adminToken, null, body).get(15, TimeUnit.SECONDS).statusCode())
                .isEqualTo(400);
        assertThat(read(path).hasNonNull("reversalReceiptId")).isFalse();
        assertQuantities(stock(stocked), 8, 6, 2);
        jdbc.update("""
                UPDATE ton_kho SET so_luong_tam_giu = 2, so_luong_kha_dung = 6 WHERE ma_sku = ?
                """, stocked.getId());
        JsonNode counter = result(post(path + "/reversal", adminToken, null, body).get(15, TimeUnit.SECONDS));
        long counterId = counter.path("receiptId").asLong();
        assertThat(counter.path("reversesImportId").asLong()).isEqualTo(sourceId);
        assertThat(read(path).path("reversalReceiptId").asLong()).isEqualTo(counterId);
        assertQuantities(stock(stocked), 5, 2, 3);

        Integer createAuditCount = jdbc.queryForObject("""
                SELECT count(*) FROM activity_log
                WHERE object_type = 'EXPORT_RECEIPT' AND object_id = ? AND action = 'CREATE'
                """, Integer.class, String.valueOf(counterId));
        assertThat(createAuditCount).isEqualTo(1);
        Long auditedSourceId = jdbc.queryForObject("""
                SELECT (changes->'reverses_import_id'->>'after')::bigint FROM activity_log
                WHERE object_type = 'EXPORT_RECEIPT' AND object_id = ? AND action = 'CREATE'
                """, Long.class, String.valueOf(counterId));
        assertThat(auditedSourceId).isEqualTo(sourceId);

        jdbc.update("UPDATE phieu_xuat_kho SET da_xoa = true WHERE ma_phieu_xuat = ?", counterId);
        assertThat(post(path + "/reversal", adminToken, null, body).get(15, TimeUnit.SECONDS).statusCode()).isEqualTo(409);
        JsonNode afterSoftDelete = read(path);
        assertThat(afterSoftDelete.path("reversible").asBoolean()).isFalse();
        assertThat(afterSoftDelete.hasNonNull("reversalReceiptId")).isFalse();
    }

    @Test
    void thresholdChangeIsAuditedAndMovesTheSkuOutOfTheMatchingListAndCsv() throws Exception {
        String filter = "?sku=" + stocked.getBarcode() + "&status=LOW_STOCK";
        String stockPath = INVENTORY + "/stock";
        String csvPath = "/api/v1/admin/csv/stock";
        assertThat(read(stockPath + filter).path("totalElements").asInt()).isEqualTo(1);
        assertThat(send("GET", csvPath + filter, adminToken, null, null)
                .get(15, TimeUnit.SECONDS).body()).contains(stocked.getBarcode());
        String thresholdPath = stockPath + "/" + stocked.getId() + "/threshold";
        JsonNode updated = result(post(thresholdPath, adminToken, null,
                """
                {"minThreshold":4,"expectedThreshold":10}
                """).get(15, TimeUnit.SECONDS));
        assertThat(updated.path("minThreshold").asInt()).isEqualTo(4);
        assertThat(read(stockPath + filter).path("totalElements").asInt()).isZero();
        assertThat(send("GET", csvPath + filter, adminToken, null, null)
                .get(15, TimeUnit.SECONDS).body()).doesNotContain(stocked.getBarcode());
        assertThat(post(thresholdPath, adminToken, null, """
                {"minThreshold":8,"expectedThreshold":10}
                """).get(15, TimeUnit.SECONDS).statusCode()).isEqualTo(409);
        Integer auditedThreshold = jdbc.queryForObject("""
                SELECT (changes->'nguong_toi_thieu'->>'after')::integer FROM activity_log
                WHERE object_type = 'STOCK' AND object_id = ? AND action = 'UPDATE'
                ORDER BY id DESC LIMIT 1
                """, Integer.class, stocked.getId().toString());
        assertThat(auditedThreshold).isEqualTo(4);
        assertQuantities(stock(stocked), 5, 0, 5);
    }

    private JsonNode createStocktake(int actualCount) throws Exception {
        return result(post(INVENTORY + "/stocktakes", adminToken, null, """
                {"records":[{"skuId":%d,"actualCount":%d}]}
                """.formatted(stocked.getId(), actualCount)).get(15, TimeUnit.SECONDS));
    }

    private static String stocktakePath(JsonNode stocktake) {
        return INVENTORY + "/stocktakes/" + stocktake.path("stocktakeId").asLong();
    }

    private HttpResponse<String> decide(String path, String body) throws Exception {
        return post(path + "/decision", adminToken, null, body).get(15, TimeUnit.SECONDS);
    }

    private JsonNode read(String path) throws Exception {
        return result(send("GET", path, adminToken, null, null).get(15, TimeUnit.SECONDS));
    }

    private record PendingRequests(CompletableFuture<HttpResponse<String>> first,
            CompletableFuture<HttpResponse<String>> second) {}

    private void holdStockRow() {
        jdbc.queryForObject("SELECT ma_sku FROM ton_kho WHERE ma_sku = ? FOR UPDATE", Long.class, stocked.getId());
    }

    private void awaitStockWaiters(int count) {
        awaitWaiters("ton_kho", count);
    }

    private void awaitWaiters(String table, int count) {
        long deadline = System.nanoTime() + Duration.ofSeconds(8).toNanos();
        while (System.nanoTime() < deadline) {
            jdbc.execute("SELECT pg_stat_clear_snapshot()");
            int blocked = jdbc.queryForObject("""
                    SELECT count(*) FROM pg_stat_activity
                    WHERE datname = current_database() AND wait_event_type = 'Lock' AND query ILIKE ?
                    """, Integer.class, "%" + table + "%");
            if (blocked >= count) {
                return;
            }
            try {
                Thread.sleep(25);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new AssertionError(e);
            }
        }
        throw new AssertionError("Timed out waiting for " + count + " stock queries to block");
    }

    private String buyerWithCart() {
        Account buyer = accounts.save(Account.builder()
                .username("stockpost-" + suffix).password("unused-test-password")
                .email("stockpost-" + suffix + "@example.invalid")
                .role(roles.findByName(RoleType.CUSTOMER).orElseThrow()).status(AccountStatus.ACTIVE).build());
        Customer customer = customers.save(Customer.builder().firstName("Stock").lastName("Buyer")
                .phoneNumber("09" + String.format("%08d", Math.floorMod(System.nanoTime(), 100_000_000L)))
                .address("123 Nguyen Trai, HCM").account(buyer).build());
        Cart cart = carts.save(Cart.builder().customer(customer).totalItems(2).build());
        cartItems.save(CartItem.builder().cart(cart).variant(stocked).quantity(2).build());
        return jwt.generateToken(buyer.getUsername(), "CUSTOMER", buyer.getId());
    }

    private String importBody(ProductVariant variant, int quantity) {
        return """
                {"supplierName":"Stock posting %s","items":[{"skuId":%d,"quantity":%d,"importPrice":10000}]}
                """.formatted(suffix, variant.getId(), quantity);
    }

    private JsonNode stock(ProductVariant variant) throws Exception {
        return result(send("GET", INVENTORY + "/stock/" + variant.getId(), adminToken, null, null)
                .get(15, TimeUnit.SECONDS));
    }

    private static void assertQuantities(JsonNode stock, int physical, int reserved, int available) {
        assertThat(stock.get("physicalStock").intValue()).isEqualTo(physical);
        assertThat(stock.get("reservedStock").intValue()).isEqualTo(reserved);
        assertThat(stock.get("availableStock").intValue()).isEqualTo(available);
    }

    private CompletableFuture<HttpResponse<String>> post(String path, String token, String key, String body) {
        return send("POST", path, token, key, body);
    }

    private CompletableFuture<HttpResponse<String>> send(String method, String path, String token, String key, String body) {
        HttpRequest.Builder request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .timeout(Duration.ofSeconds(20)).header("Authorization", "Bearer " + token);
        if (key != null) {
            request.header("Idempotency-Key", key);
        }
        if (body != null) {
            request.header("Content-Type", "application/json");
        }
        return http.sendAsync(request.method(method, body == null ? HttpRequest.BodyPublishers.noBody()
                : HttpRequest.BodyPublishers.ofString(body)).build(), HttpResponse.BodyHandlers.ofString());
    }

    private JsonNode result(HttpResponse<String> response) throws Exception {
        assertThat(response.statusCode()).isBetween(200, 299);
        return json.readTree(response.body()).get("result");
    }
}
