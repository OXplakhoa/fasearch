package com.springboot.fasearch.modules.sale;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.mockito.Mockito.doAnswer;

import java.math.BigDecimal;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.util.AopTestUtils;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import com.springboot.fasearch.modules.order.client.GoogleMapsClient;
import com.springboot.fasearch.modules.order.service.impl.ShippingServiceImpl;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.springboot.fasearch.common.enums.AccountStatus;
import com.springboot.fasearch.common.enums.RoleType;
import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.auth.entity.Account;
import com.springboot.fasearch.modules.auth.entity.Role;
import com.springboot.fasearch.modules.auth.repository.AccountRepository;
import com.springboot.fasearch.modules.auth.repository.RoleRepository;
import com.springboot.fasearch.modules.inventory.entity.Inventory;
import com.springboot.fasearch.modules.inventory.repository.InventoryRepository;
import com.springboot.fasearch.modules.inventory.service.impl.StockMutationService;
import com.springboot.fasearch.modules.order.entity.Cart;
import com.springboot.fasearch.modules.order.entity.CartItem;
import com.springboot.fasearch.modules.order.entity.OrderDetail;
import com.springboot.fasearch.modules.order.repository.CartItemRepository;
import com.springboot.fasearch.modules.order.repository.CartRepository;
import com.springboot.fasearch.modules.product.entity.Category;
import com.springboot.fasearch.modules.product.entity.Product;
import com.springboot.fasearch.modules.product.entity.ProductVariant;
import com.springboot.fasearch.modules.product.repository.CategoryRepository;
import com.springboot.fasearch.modules.product.repository.ProductRepository;
import com.springboot.fasearch.modules.product.repository.ProductVariantRepository;
import com.springboot.fasearch.modules.sale.repository.SaleCampaignItemRepository;
import com.springboot.fasearch.modules.sale.service.SalePricingService;
import com.springboot.fasearch.modules.user.entity.Customer;
import com.springboot.fasearch.modules.user.entity.Employee;
import com.springboot.fasearch.modules.user.repository.EmployeeRepository;
import com.springboot.fasearch.modules.user.repository.UserRepository;
import com.springboot.fasearch.security.JwtProvider;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class SaleCampaignApiIntegrationTest {
    @DynamicPropertySource
    static void datasource(DynamicPropertyRegistry registry) {
        String database = System.getenv("PROMOTION_TEST_DB_NAME");
        if (database == null || database.isBlank()) {
            throw new IllegalStateException("Set PROMOTION_TEST_DB_NAME to the isolated candidate database before running API tests");
        }
        registry.add("spring.datasource.url", () -> "jdbc:postgresql://"
                + env("PROMOTION_TEST_DB_HOST", "127.0.0.1") + ":"
                + env("PROMOTION_TEST_DB_PORT", "55440") + "/" + database);
        registry.add("spring.datasource.username", () -> env("PROMOTION_TEST_DB_USER", "fasearch"));
        registry.add("spring.datasource.password", () -> env("PROMOTION_TEST_DB_PASSWORD", ""));
    }

    private static String env(String key, String fallback) {
        String value = System.getenv(key);
        return value == null || value.isBlank() ? fallback : value;
    }

    @LocalServerPort private int port;
    private final ObjectMapper mapper = new ObjectMapper();
    private final HttpClient http = HttpClient.newHttpClient();
    @Autowired private JwtProvider jwtProvider;
    @Autowired private AccountRepository accountRepository;
    @Autowired private RoleRepository roleRepository;
    @Autowired private UserRepository customerRepository;
    @Autowired private EmployeeRepository employeeRepository;
    @Autowired private CartRepository cartRepository;
    @Autowired private CartItemRepository cartItemRepository;
    @Autowired private CategoryRepository categoryRepository;
    @Autowired private ProductRepository productRepository;
    @Autowired private SaleCampaignItemRepository saleItems;
    @Autowired private ProductVariantRepository variantRepository;
    @Autowired private InventoryRepository inventoryRepository;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private GoogleMapsClient googleMapsClient;
    @Autowired private SalePricingService salePricing;
    @Autowired private PlatformTransactionManager transactions;
    @MockitoSpyBean private StockMutationService stockMutation;

    private String suffix;
    private String adminToken;
    private String sysAdminToken;
    private String customerToken;
    private Long categoryId;
    private Long productId;
    private Long skuId;
    private Long customerId;
    private Long campaignId;
    private Long itemId;
    private String slug;

    @BeforeEach
    void setUp() {
        suffix = Long.toString(System.nanoTime(), 36);
        slug = "sale-" + suffix;
        Account admin = accountRepository.findByUsername("owner").orElseThrow();
        adminToken = jwtProvider.generateToken(admin.getUsername(), "OWNER", admin.getId());
        Account sysAdmin = accountRepository.findByUsername("admin").orElseThrow();
        sysAdminToken = jwtProvider.generateToken(sysAdmin.getUsername(), "SYSTEM_ADMIN", sysAdmin.getId());

        Role customerRole = roleRepository.findByName(RoleType.CUSTOMER).orElseThrow();
        Account account = accountRepository.saveAndFlush(Account.builder()
                .username("sale-api-" + suffix).password("not-used-in-this-test")
                .email("sale-api-" + suffix + "@example.invalid").role(customerRole)
                .status(AccountStatus.ACTIVE).isDeleted(false).build());
        Customer customer = customerRepository.saveAndFlush(Customer.builder().firstName("Sale")
                .lastName("Probe").phoneNumber("09" + String.format("%08d", Math.floorMod(System.nanoTime(), 100_000_000L)))
                .address("Test delivery address").accumulatePoint(0).account(account).isDeleted(false).build());
        customerId = customer.getId();
        customerToken = jwtProvider.generateToken(account.getUsername(), "CUSTOMER", account.getId());
        cartRepository.saveAndFlush(Cart.builder().customer(customer).totalItems(0).build());

        Category category = categoryRepository.saveAndFlush(Category.builder()
                .categoryName("Sale category " + suffix).isDeleted(false).build());
        categoryId = category.getId();
        Product product = productRepository.saveAndFlush(Product.builder().productName("Sale product " + suffix)
                .category(category).price(new BigDecimal("100000.00")).build());
        productId = product.getId();
        ProductVariant variant = variantRepository.saveAndFlush(ProductVariant.builder().product(product)
                .color("Black").size("M").barcode("SALE-API-" + suffix).isDeleted(false).build());
        skuId = variant.getId();
        inventoryRepository.saveAndFlush(Inventory.builder().variant(variant).physicalStock(2)
                .reservedStock(0).availableStock(2).minThreshold(1).isDeleted(false).build());
        setCart(1);
        campaign(Instant.now().minusSeconds(3600), Instant.now().plusSeconds(86400), true);
        itemId = jdbc.queryForObject("""
                insert into sale_campaign_item(campaign_id, product_id, percent_off, quota, sold, sort_order)
                values (?, ?, 30, 3, 0, 1) returning id
                """, Long.class, campaignId, productId);
    }

    @AfterEach
    void cleanUp() {
        jdbc.update("update ct_don_hang set sale_item_id = null where sale_item_id = ?", itemId);
        jdbc.update("delete from sale_campaign where id = ?", campaignId);
        // Keep the shared test DB tidy for report tests that rank every live SKU.
        jdbc.update("update bien_the_sp set da_xoa = true where ma_sku = ?", skuId);
        jdbc.update("update san_pham set da_xoa = true where ma_sp = ?", productId);
    }

    private void campaign(Instant start, Instant end, boolean active) {
        campaignId = jdbc.queryForObject("""
                insert into sale_campaign(slug, name_vi, name_en, starts_at, ends_at, active)
                values (?, 'Chiến dịch thử', 'Test campaign', ?, ?, ?) returning id
                """, Long.class, slug, java.sql.Timestamp.from(start), java.sql.Timestamp.from(end), active);
    }

    private void window(Instant start, Instant end, boolean active) {
        jdbc.update("update sale_campaign set starts_at = ?, ends_at = ?, active = ? where id = ?",
                java.sql.Timestamp.from(start), java.sql.Timestamp.from(end), active, campaignId);
    }

    private void setCart(int quantity) {
        Cart cart = cartRepository.findByCustomerId(customerId).orElseThrow();
        cartItemRepository.findById_CartId(cart.getId()).forEach(cartItemRepository::delete);
        cartItemRepository.flush();
        ProductVariant variant = variantRepository.findById(skuId).orElseThrow();
        cartItemRepository.saveAndFlush(CartItem.builder().cart(cart).variant(variant).quantity(quantity).build());
    }

    private int sold() {
        return jdbc.queryForObject("select sold from sale_campaign_item where id = ?", Integer.class, itemId);
    }

    /** The server's own quote for the HCM ward used by checkout (real Maps allowed), so quote == placeOrder holds. */
    private String hcmFee() throws Exception {
        String req = "{\"province\":\"Thành phố Hồ Chí Minh\",\"ward\":\"Phường Bến Thành\"}";
        JsonNode quoted = result(call("POST", "/api/v1/orders/calculate-shipping-fee", req, customerToken));
        // With Maps configured, prove the ward-estimate path really ran (a silent flat fallback would also "agree").
        if (googleMapsClient.enabled()) {
            assertThat(quoted.get("method").asText()).isEqualTo(ShippingServiceImpl.WARD_ESTIMATE_METHOD);
        }
        return quoted.get("shippingFee").decimalValue().toPlainString();
    }

    private BigDecimal quoteDue() throws Exception {
        return result(call("POST", "/api/v1/cart/quote", "{}", customerToken)).get("merchandiseAmountDue").decimalValue();
    }

    @Test
    void productResponsesExposeSalePriceOnlyInsideTheWindow() throws Exception {
        JsonNode detail = result(call("GET", "/api/v1/products/" + productId, null, null));
        assertThat(detail.get("price").decimalValue()).isEqualByComparingTo("100000");
        assertThat(detail.get("originalPrice").decimalValue()).isEqualByComparingTo("100000");
        assertThat(detail.get("salePrice").decimalValue()).isEqualByComparingTo("70000");
        assertThat(detail.get("salePercent").asInt()).isEqualTo(30);
        assertThat(detail.get("saleRemaining").asInt()).isEqualTo(3);
        assertThat(detail.get("saleQuota").asInt()).isEqualTo(3);
        assertThat(detail.get("saleEndsAt").asText()).endsWith("+07:00");
        assertThat(detail.get("saleCampaignSlug").asText()).isEqualTo(slug);

        JsonNode list = result(call("GET", "/api/v1/products?categoryId=" + categoryId, null, null));
        assertThat(list.get("content").get(0).get("salePrice").decimalValue()).isEqualByComparingTo("70000");

        window(Instant.now().plusSeconds(3600), Instant.now().plusSeconds(7200), true);
        assertThat(result(call("GET", "/api/v1/products/" + productId, null, null)).has("salePrice")).as("before start").isFalse();
        window(Instant.now().minusSeconds(7200), Instant.now().minusSeconds(3600), true);
        assertThat(result(call("GET", "/api/v1/products/" + productId, null, null)).has("salePrice")).as("after end").isFalse();
        window(Instant.now().minusSeconds(3600), Instant.now().plusSeconds(3600), false);
        assertThat(result(call("GET", "/api/v1/products/" + productId, null, null)).has("salePrice")).as("inactive").isFalse();
    }

    @Test
    void cartQuoteCheckoutAndCancellationUseSalePriceVatAndRestoreTheSoldCounter() throws Exception {
        JsonNode cart = result(call("GET", "/api/v1/cart", null, customerToken));
        assertThat(cart.get("items").get(0).get("unitPrice").decimalValue()).isEqualByComparingTo("70000");
        assertThat(cart.get("items").get(0).get("originalUnitPrice").decimalValue()).isEqualByComparingTo("100000");
        assertThat(cart.get("items").get(0).get("saleEndsAt").asText()).endsWith("+07:00");
        assertThat(cart.get("subTotal").decimalValue()).isEqualByComparingTo("70000");

        JsonNode quote = result(call("POST", "/api/v1/cart/quote", "{}", customerToken));
        assertThat(quote.get("subTotal").decimalValue()).isEqualByComparingTo("70000");
        assertThat(quote.get("vatAmount").decimalValue()).isEqualByComparingTo("6364");

        String fee = hcmFee();
        String body = "{\"deliveryAddress\":\"Apt 1, Phường Bến Thành, Thành phố Hồ Chí Minh\",\"province\":\"Thành phố Hồ Chí Minh\",\"ward\":\"Phường Bến Thành\",\"quoteFingerprint\":\"" + quote.get("quoteFingerprint").asText()
                + "\",\"expectedMerchandiseAmountDue\":70000.00,\"checkoutKey\":\"sale-" + suffix
                + "\",\"shippingFee\":" + fee + ",\"paymentMethod\":\"COD\"}";
        JsonNode order = result(call("POST", "/api/v1/orders/checkout", body, customerToken));
        long orderId = order.get("orderId").asLong();
        assertThat(order.get("shippingFee").decimalValue()).as("quoted fee == placed-order fee").isEqualByComparingTo(fee);
        BigDecimal saleTotal = new BigDecimal("70000").add(new BigDecimal(fee));
        assertThat(order.get("totalAmount").decimalValue()).isEqualByComparingTo(saleTotal);
        BigDecimal saleVat = saleTotal.divide(new BigDecimal("11"), 0, java.math.RoundingMode.HALF_UP);
        assertThat(order.get("vatAmount").decimalValue()).isEqualByComparingTo(saleVat);
        assertThat(sold()).isEqualTo(1);

        JsonNode detail = result(call("GET", "/api/v1/orders/" + orderId, null, adminToken));
        assertThat(detail.get("items").get(0).get("unitPrice").decimalValue()).isEqualByComparingTo("70000");
        assertThat(detail.get("vatAmount").decimalValue()).isEqualByComparingTo(saleVat);
        assertThat(result(call("GET", "/api/v1/products/" + productId, null, null)).get("saleRemaining").asInt()).isEqualTo(2);

        String adminItems = "/api/v1/admin/sale-campaigns/" + campaignId + "/items";
        assertThat(call("PUT", adminItems, "{\"items\":[]}", adminToken).status()).isEqualTo(200);
        assertThat(result(call("GET", adminItems, null, adminToken)).get(0).get("status").asText()).isEqualTo("RETIRED");
        assertThat(result(call("GET", "/api/v1/products/" + productId, null, null)).has("salePrice")).isFalse();
        assertThat(jdbc.queryForObject("select sale_item_id from ct_don_hang where ma_don_hang = ?", Long.class, orderId)).isEqualTo(itemId);
        String readd = "{\"items\":[{\"productId\":" + productId + ",\"percentOff\":30,\"quota\":3}]}";
        assertThat(call("PUT", adminItems, readd, adminToken).status()).isEqualTo(200);
        JsonNode reactivated = result(call("GET", adminItems, null, adminToken)).get(0);
        assertThat(reactivated.get("itemId").asLong()).isEqualTo(itemId);
        assertThat(reactivated.get("sold").asInt()).isEqualTo(1);
        assertThat(reactivated.get("status").asText()).isEqualTo("ACTIVE");
        assertThat(call("PUT", adminItems, "{\"items\":[]}", adminToken).status()).isEqualTo(200);
        assertThat(call("POST", "/api/v1/orders/" + orderId + "/cancel", "{\"reason\":\"sale restore\"}", customerToken).status()).isEqualTo(200);
        assertThat(sold()).isZero();
        Inventory stock = inventoryRepository.findByVariantId(skuId).orElseThrow();
        assertThat(stock.getAvailableStock()).isEqualTo(2);
        assertThat(stock.getReservedStock()).isZero();
    }

    @Test
    void checkoutOutsideTheWindowChargesTheRegularPriceAndTakesNoUnits() throws Exception {
        window(Instant.now().minusSeconds(7200), Instant.now().minusSeconds(60), true);
        assertThat(quoteDue()).isEqualByComparingTo("100000");
        JsonNode quote = result(call("POST", "/api/v1/cart/quote", "{}", customerToken));
        String fee = hcmFee();
        String body = "{\"deliveryAddress\":\"Apt 1, Phường Bến Thành, Thành phố Hồ Chí Minh\",\"province\":\"Thành phố Hồ Chí Minh\",\"ward\":\"Phường Bến Thành\",\"quoteFingerprint\":\"" + quote.get("quoteFingerprint").asText()
                + "\",\"expectedMerchandiseAmountDue\":100000.00,\"checkoutKey\":\"late-" + suffix
                + "\",\"shippingFee\":" + fee + ",\"paymentMethod\":\"COD\"}";
        JsonNode order = result(call("POST", "/api/v1/orders/checkout", body, customerToken));
        assertThat(order.get("totalAmount").decimalValue()).isEqualByComparingTo(new BigDecimal("100000").add(new BigDecimal(fee)));
        assertThat(sold()).isZero();
        call("POST", "/api/v1/orders/" + order.get("orderId").asLong() + "/cancel", "{\"reason\":\"cleanup\"}", customerToken);
    }

    @Test
    void exhaustedOrInsufficientQuantityFallsBackToTheRegularPrice() throws Exception {
        setCart(2);
        jdbc.update("update sale_campaign_item set sold = 2 where id = ?", itemId);
        assertThat(quoteDue()).as("1 unit left, 2 wanted").isEqualByComparingTo("200000");
        setCart(1);
        assertThat(quoteDue()).as("1 unit left, 1 wanted").isEqualByComparingTo("70000");
        jdbc.update("update sale_campaign_item set sold = 3 where id = ?", itemId);
        assertThat(quoteDue()).as("sold out").isEqualByComparingTo("100000");
        JsonNode detail = result(call("GET", "/api/v1/products/" + productId, null, null));
        assertThat(detail.has("salePrice")).isFalse();
        JsonNode listing = result(call("GET", "/api/v1/sale-campaigns/" + slug + "/products", null, null));
        JsonNode row = listing.get("content").get(0);
        assertThat(row.get("saleSoldOut").asBoolean()).isTrue();
        assertThat(row.get("saleRemaining").asInt()).isZero();
    }

    @Test
    void concurrentClaimsNeverOversellALimitedItem() throws Exception {
        jdbc.update("update sale_campaign_item set quota = 5, sold = 0 where id = ?", itemId);
        int threads = 14;
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        TransactionTemplate tx = new TransactionTemplate(transactions);
        AtomicInteger won = new AtomicInteger();
        List<Future<?>> futures = new ArrayList<>();
        for (int i = 0; i < threads; i++) {
            Callable<Object> task = () -> {
                try {
                    tx.executeWithoutResult(status -> salePricing.claim(java.util.Map.of(itemId, 1)));
                    won.incrementAndGet();
                } catch (AppException expected) {
                    // quota gone
                }
                return null;
            };
            futures.add(pool.submit(task));
        }
        for (Future<?> f : futures) f.get();
        pool.shutdownNow();
        assertThat(won.get()).isEqualTo(5);
        assertThat(sold()).isEqualTo(5);
        tx.executeWithoutResult(status -> salePricing.restore(java.util.Map.of(itemId, 2)));
        assertThat(sold()).isEqualTo(3);
    }

    @Test
    void publicCampaignEndpointsAreOpenAndListByCategory() throws Exception {
        JsonNode all = result(call("GET", "/api/v1/sale-campaigns", null, null));
        boolean found = false;
        for (JsonNode c : all) if (slug.equals(c.get("slug").asText())) found = true;
        assertThat(found).isTrue();

        JsonNode detail = result(call("GET", "/api/v1/sale-campaigns/" + slug, null, null));
        assertThat(detail.get("status").asText()).isEqualTo("LIVE");
        assertThat(detail.get("maxPercent").asInt()).isEqualTo(30);
        assertThat(detail.get("productCount").asInt()).isEqualTo(1);
        assertThat(detail.get("categories").get(0).get("id").asLong()).isEqualTo(categoryId);

        JsonNode products = result(call("GET", "/api/v1/sale-campaigns/" + slug + "/products?categoryId=" + categoryId, null, null));
        assertThat(products.get("totalElements").asInt()).isEqualTo(1);
        assertThat(products.get("content").get(0).get("salePrice").decimalValue()).isEqualByComparingTo("70000");
        assertThat(result(call("GET", "/api/v1/sale-campaigns/" + slug + "/products?categoryId=-1", null, null)).get("totalElements").asInt()).isZero();
        assertThat(call("GET", "/api/v1/sale-campaigns/nope-" + suffix, null, null).status()).isEqualTo(404);
        window(Instant.now().minusSeconds(3600), Instant.now().plusSeconds(3600), false);
        assertThat(call("GET", "/api/v1/sale-campaigns/" + slug, null, null).status()).as("inactive hidden").isEqualTo(404);
    }

    @Test
    void adminCrudNeedsProductEditAndValidatesItems() throws Exception {
        String slugNew = "admin-" + suffix;
        String start = Instant.now().plusSeconds(3600).toString();
        String end = Instant.now().plusSeconds(7200).toString();
        String body = "{\"slug\":\"" + slugNew + "\",\"name\":\"Do quản trị\",\"nameEn\":\"Admin made\",\"startsAt\":\"" + start
                + "\",\"endsAt\":\"" + end + "\"}";
        assertThat(call("POST", "/api/v1/admin/sale-campaigns", body, null).status()).isEqualTo(401);
        assertThat(call("POST", "/api/v1/admin/sale-campaigns", body, customerToken).status()).isEqualTo(403);
        assertThat(call("POST", "/api/v1/admin/sale-campaigns", body.replace(end, start), adminToken).status()).isEqualTo(400);
        JsonNode created = result(call("POST", "/api/v1/admin/sale-campaigns", body, adminToken));
        long id = created.get("id").asLong();
        assertThat(created.get("status").asText()).isEqualTo("UPCOMING");
        assertThat(call("POST", "/api/v1/admin/sale-campaigns", body, adminToken).status()).as("duplicate slug").isEqualTo(400);

        String itemsPath = "/api/v1/admin/sale-campaigns/" + id + "/items";
        assertThat(call("PUT", itemsPath, "{\"items\":[{\"productId\":" + productId + "}]}", adminToken).status()).as("needs a price").isEqualTo(400);
        assertThat(call("PUT", itemsPath, "{\"items\":[{\"productId\":" + productId + ",\"percentOff\":95}]}", adminToken).status()).isEqualTo(400);
        assertThat(call("PUT", itemsPath, "{\"items\":[{\"productId\":" + productId + ",\"percentOff\":20,\"salePrice\":5000}]}", adminToken).status())
                .as("both price kinds").isEqualTo(400);
        assertThat(call("PUT", itemsPath, "{\"items\":[{\"productId\":99999999,\"percentOff\":20}]}", adminToken).status()).isEqualTo(400);
        JsonNode filled = result(call("PUT", itemsPath, "{\"items\":[{\"productId\":" + productId + ",\"salePrice\":60000,\"quota\":10}]}", adminToken));
        assertThat(filled.get("productCount").asInt()).isEqualTo(1);
        JsonNode items = result(call("GET", itemsPath, null, adminToken));
        assertThat(items.get(0).get("salePrice").decimalValue()).isEqualByComparingTo("60000");
        assertThat(items.get(0).get("quota").asInt()).isEqualTo(10);

        assertThat(result(call("DELETE", "/api/v1/admin/sale-campaigns/" + id, null, adminToken)).asBoolean()).isTrue();
        assertThat(call("GET", itemsPath, null, adminToken).status()).isEqualTo(404);
    }

    @Test
    void campaignProductsCarrySalePricesOnlyWhileTheCampaignIsLive() throws Exception {
        String detailPath = "/api/v1/sale-campaigns/" + slug;
        String productsPath = detailPath + "/products?categoryId=" + categoryId;

        assertThat(result(call("GET", detailPath, null, null)).get("status").asText()).isEqualTo("LIVE");
        assertThat(result(call("GET", productsPath, null, null)).get("content").get(0).get("salePrice").decimalValue())
                .as("during").isEqualByComparingTo("70000");

        window(Instant.now().plusSeconds(3600), Instant.now().plusSeconds(7200), true);
        assertThat(result(call("GET", detailPath, null, null)).get("status").asText()).isEqualTo("UPCOMING");
        JsonNode before = result(call("GET", productsPath, null, null));
        assertThat(before.get("totalElements").asInt()).as("listed before start").isEqualTo(1);
        JsonNode beforeRow = before.get("content").get(0);
        assertThat(beforeRow.get("price").decimalValue()).isEqualByComparingTo("100000");
        assertThat(beforeRow.has("salePrice")).as("no sale price before start").isFalse();
        assertThat(beforeRow.has("salePercent")).isFalse();
        assertThat(beforeRow.has("saleRemaining")).isFalse();
        assertThat(campaignSlugs()).as("upcoming stays discoverable for its detail page").contains(slug);

        window(Instant.now().minusSeconds(7200), Instant.now().minusSeconds(3600), true);
        assertThat(result(call("GET", detailPath, null, null)).get("status").asText()).isEqualTo("ENDED");
        JsonNode afterRow = result(call("GET", productsPath, null, null)).get("content").get(0);
        assertThat(afterRow.get("price").decimalValue()).isEqualByComparingTo("100000");
        assertThat(afterRow.has("salePrice")).as("no sale price after end").isFalse();
        assertThat(afterRow.has("saleCampaignSlug")).isFalse();
        assertThat(campaignSlugs()).as("ended is dropped from the teaser list").doesNotContain(slug);
    }

    @Test
    void sharedPricingQueryUsesTheHalfOpenWindowAndExcludesInactiveRows() {
        Instant start = Instant.parse("2026-12-01T00:00:00Z");
        Instant end = Instant.parse("2026-12-04T16:59:00Z");
        window(start, end, true);
        for (Long scope : new Long[] { null, campaignId }) {
            assertThat(saleItems.findLive(List.of(productId), scope, start.minusMillis(1))).isEmpty();
            assertThat(saleItems.findLive(List.of(productId), scope, start)).hasSize(1);
            assertThat(saleItems.findLive(List.of(productId), scope, end.minusMillis(1))).hasSize(1);
            assertThat(saleItems.findLive(List.of(productId), scope, end)).isEmpty();
            assertThat(saleItems.findLive(List.of(productId), scope, end.plusMillis(1))).isEmpty();
        }
        jdbc.update("update sale_campaign_item set status = 'RETIRED' where id = ?", itemId);
        assertThat(saleItems.findLive(List.of(productId), campaignId, start)).isEmpty();
        jdbc.update("update sale_campaign_item set status = 'ACTIVE' where id = ?", itemId);
        window(start, end, false);
        assertThat(saleItems.findLive(List.of(productId), campaignId, start)).isEmpty();
        window(start, end, true);
        jdbc.update("update sale_campaign set archived = true where id = ?", campaignId);
        assertThat(saleItems.findLive(List.of(productId), campaignId, start)).isEmpty();
    }

    @Test
    void quotaBelowSoldIsA400EvenWhenAnOrderClaimIsInFlight() throws Exception {
        jdbc.update("update sale_campaign_item set quota = 5, sold = 0 where id = ?", itemId);
        String itemsPath = "/api/v1/admin/sale-campaigns/" + campaignId + "/items";
        OrderDetail line = pricedLine(3);
        var waitingAdmin = new TransactionTemplate(transactions).execute(status -> {
            salePricing.claimPricedLines(List.of(line));
            var response = callAsync("PUT", itemsPath, """
                    {"items":[{"productId":%d,"percentOff":30,"quota":2}]}
                    """.formatted(productId), adminToken);
            awaitBlockedByCurrentTransaction();
            return response;
        });
        Resp tooLow = waitingAdmin.get(15, TimeUnit.SECONDS);

        assertThat(tooLow.status()).as("body=%s", tooLow.body()).isEqualTo(400);
        assertThat(tooLow.body()).contains("Số suất");
        assertThat(sold()).as("claim survives, counter not overwritten").isEqualTo(3);
        assertThat(jdbc.queryForObject("select quota from sale_campaign_item where id = ?", Integer.class, itemId)).isEqualTo(5);

        Resp equalToSold = call("PUT", itemsPath, "{\"items\":[{\"productId\":" + productId + ",\"percentOff\":30,\"quota\":3}]}", adminToken);
        assertThat(equalToSold.status()).as("body=%s", equalToSold.body()).isEqualTo(200);
        assertThat(sold()).isEqualTo(3);
    }

    @Test
    void checkoutWaitingForSaleItemRejectsQuoteWhenCampaignEnds() throws Exception {
        JsonNode quote = result(call("POST", "/api/v1/cart/quote", "{}", customerToken));
        assertThat(quote.get("merchandiseAmountDue").decimalValue()).isEqualByComparingTo("70000");
        String body = """
                {"deliveryAddress":"Apt 1, Phường Bến Thành, Thành phố Hồ Chí Minh",
                 "province":"Thành phố Hồ Chí Minh","ward":"Phường Bến Thành",
                 "quoteFingerprint":"%s","expectedMerchandiseAmountDue":70000,
                 "checkoutKey":"expires-%s","shippingFee":%s,"paymentMethod":"COD"}
                """.formatted(quote.get("quoteFingerprint").asText(), suffix, hcmFee());
        Instant endsAt = Instant.now().plusSeconds(8);
        window(endsAt.minusSeconds(3600), endsAt, true);

        var waitingCheckout = new TransactionTemplate(transactions).execute(status -> {
            assertThat(jdbc.update("update sale_campaign_item set sold = sold + 1 where id = ?", itemId)).isEqualTo(1);
            var response = callAsync("POST", "/api/v1/orders/checkout", body, customerToken);
            awaitBlockedByCurrentTransaction();
            String blockedQuery = jdbc.queryForObject("""
                    select query from pg_stat_activity where pg_backend_pid() = any(pg_blocking_pids(pid))
                    """, String.class);
            assertThat(blockedQuery).matches("(?is)\\s*select\\b.*\\bsale_campaign_item\\b.*\\bfor\\s+(?:no\\s+key\\s+)?update\\b.*");
            assertThat(Instant.now()).as("checkout reached the sale item before expiry").isBefore(endsAt);
            jdbc.execute("set local statement_timeout = '12s'");
            jdbc.queryForList("select pg_sleep_until(?::timestamptz)", endsAt.plusMillis(250).toString());
            assertThat(Instant.now()).as("campaign expired while the item was locked").isAfterOrEqualTo(endsAt);
            return response;
        });

        Resp expired = waitingCheckout.get(15, TimeUnit.SECONDS);
        assertThat(expired.status()).as(expired.body()).isEqualTo(409);
        assertThat(json(expired).path("code").asInt()).isEqualTo(ErrorCode.QUOTE_CHANGED.getCode());
        assertThat(sold()).as("only the first claim committed").isEqualTo(1);
        Inventory stock = inventoryRepository.findByVariantId(skuId).orElseThrow();
        assertThat(stock.getPhysicalStock()).isEqualTo(2);
        assertThat(stock.getAvailableStock()).isEqualTo(2);
        assertThat(stock.getReservedStock()).isZero();
    }

    private OrderDetail pricedLine(int quantity) {
        Product product = Product.builder().id(productId).price(new BigDecimal("100000")).build();
        ProductVariant variant = ProductVariant.builder().id(skuId).product(product).build();
        return OrderDetail.builder().variant(variant).saleItemId(itemId)
                .unitPrice(new BigDecimal("70000")).quantity(quantity).build();
    }

    private void awaitBlockedByCurrentTransaction() {
        await().pollInSameThread().atMost(Duration.ofSeconds(6)).until(() ->
                Boolean.TRUE.equals(jdbc.queryForObject("""
                        select exists (
                            select 1 from pg_locks
                            where not granted and pg_backend_pid() = any(pg_blocking_pids(pid))
                        )
                        """, Boolean.class)));
    }

    // ---- POS (counter) sales share the live price and the quota ----

    private long posDraft(int qty) throws Exception {
        return posDraft(qty, null);
    }

    private long posDraft(int qty, String phone) throws Exception {
        ObjectNode body = mapper.createObjectNode();
        body.putArray("items").addObject().put("skuId", skuId).put("quantity", qty);
        if (phone != null) body.put("customerPhone", phone);
        Resp draft = call("POST", "/api/v1/orders/pos/draft", body.toString(), adminToken);
        assertThat(draft.status()).as(draft.body()).isEqualTo(201);
        return result(draft).get("orderId").asLong();
    }

    private JsonNode posQuote(long orderId) throws Exception {
        return result(call("POST", "/api/v1/orders/pos/" + orderId + "/quote", "{}", adminToken));
    }

    private Resp posPay(long orderId, String amount, String fingerprint) {
        String quoteField = fingerprint == null ? "" : ",\"quoteFingerprint\":\"" + fingerprint + "\"";
        return call("POST", "/api/v1/payments/process", "{\"orderId\":" + orderId + ",\"paymentMethodCode\":\"CASH\",\"amountPaid\":"
                + amount + quoteField + "}", adminToken);
    }

    @Test
    void posPaymentRequiresANonblankFingerprintEvenWithoutBenefits() throws Exception {
        long orderId = posDraft(1);
        assertThat(posPay(orderId, "70000", null).status()).isEqualTo(400);
        assertThat(posPay(orderId, "70000", " ").status()).isEqualTo(400);
        assertThat(sold()).isZero();
        Resp paid = posPay(orderId, "70000", posQuote(orderId).get("quoteFingerprint").asText());
        assertThat(paid.status()).isEqualTo(201);
        Resp replay = posPay(orderId, "70000", null);
        assertThat(replay.status()).isEqualTo(200);
        assertThat(result(replay).path("invoiceId").asLong()).isEqualTo(result(paid).path("invoiceId").asLong());
        assertThat(sold()).isEqualTo(1);
    }

    @Test
    void customerLinkedPosQuoteIsAvailableToCashiersAndBlockedForDemoStaff() throws Exception {
        Customer customer = customerRepository.findById(customerId).orElseThrow();
        customer.setAccumulatePoint(321);
        customerRepository.saveAndFlush(customer);
        long orderId = posDraft(1, customer.getPhoneNumber());
        String quotePath = "/api/v1/orders/pos/" + orderId + "/quote";

        JsonNode cashierQuote = result(call("POST", quotePath, "{}", operatorToken(RoleType.STAFF, false)));
        assertThat(cashierQuote.path("availablePoints").asInt()).isEqualTo(321);
        assertThat(cashierQuote.hasNonNull("allowedRedeemedPoints")).isTrue();
        assertThat(cashierQuote.path("quoteFingerprint").asText()).matches("[a-f0-9]{64}");

        String demoToken = operatorToken(RoleType.STAFF, true);
        for (String body : List.of("{}", "{\"redeemedPoints\":1}", "{\"redeemedPoints\":322}")) {
            demoReadOnly(call("POST", quotePath, body, demoToken));
        }
        long walkIn = posDraft(1);
        JsonNode walkInQuote = result(call("POST", "/api/v1/orders/pos/" + walkIn + "/quote", "{}", demoToken));
        assertThat(walkInQuote.hasNonNull("availablePoints")).isFalse();
        assertThat(walkInQuote.path("merchandiseAmountDue").decimalValue()).isEqualByComparingTo("70000");
    }

    @Test
    void demoPaymentCalculationRejectsCustomerLinkedDraftsRegardlessOfRequestedPoints() throws Exception {
        Customer customer = customerRepository.findById(customerId).orElseThrow();
        customer.setAccumulatePoint(321);
        customerRepository.saveAndFlush(customer);
        long orderId = posDraft(1, customer.getPhoneNumber());
        String path = "/api/v1/payments/calculate";
        String atBalance = "{\"orderId\":%d,\"redeemedPoints\":321}".formatted(orderId);
        String aboveBalance = "{\"orderId\":%d,\"redeemedPoints\":322}".formatted(orderId);
        String staff = operatorToken(RoleType.STAFF, false);
        String demo = operatorToken(RoleType.STAFF, true);

        // Draft previews use the POS quote, so redemption follows the same policy and merchandise cap.
        JsonNode cashierPreview = result(call("POST", path, "{\"orderId\":%d}".formatted(orderId), staff));
        assertThat(cashierPreview.path("redeemedPoints").asInt()).isZero();
        assertThat(call("POST", path, atBalance, staff).status()).isEqualTo(409);
        assertThat(call("POST", path, aboveBalance, staff).status()).isEqualTo(409);

        ObjectNode rejectedAtBalance = demoReadOnly(call("POST", path, atBalance, demo));
        ObjectNode rejectedAboveBalance = demoReadOnly(call("POST", path, aboveBalance, demo));
        assertThat(rejectedAtBalance).isEqualTo(rejectedAboveBalance);

        long walkIn = posDraft(1);
        String walkInBody = "{\"orderId\":%d}".formatted(walkIn);
        JsonNode walkInPreview = result(call("POST", path, walkInBody, demo));
        assertThat(walkInPreview).isEqualTo(result(call("POST", path, walkInBody, staff)));
        assertThat(walkInPreview.path("finalAmount").decimalValue()).isPositive();
    }

    @Test
    void demoStaffCannotReadCustomerLoyaltyUsingTheIdFromAMaskedDraft() throws Exception {
        Customer customer = customerRepository.findById(customerId).orElseThrow();
        String adminLoyaltyPath = "/api/v1/quan-tri/thanh-vien";
        Resp adjustment = call("POST", adminLoyaltyPath + "/khach-hang/" + customerId + "/dieu-chinh", """
                {"delta":321,"reasonCode":"TANG_THEM","requestId":"sale-%s"}
                """.formatted(suffix), adminToken);
        assertThat(adjustment.status()).as(adjustment.body()).isEqualTo(201);
        long orderId = posDraft(1, customer.getPhoneNumber());
        String staff = operatorToken(RoleType.STAFF, false);
        String demo = operatorToken(RoleType.STAFF, true);

        JsonNode maskedDraft = result(call("GET", "/api/v1/orders/pos/drafts/" + orderId, null, demo));
        JsonNode maskedCustomer = maskedDraft.path("customer");
        assertThat(maskedCustomer.path("phoneNumber").asText()).contains("****");
        long linkedCustomerId = maskedCustomer.path("customerId").asLong();
        assertThat(linkedCustomerId).isEqualTo(customerId);

        String balancePath = "/api/v1/thanh-vien/khach-hang/" + linkedCustomerId;
        demoReadOnly(call("GET", balancePath, null, demo));
        JsonNode balance = result(call("GET", balancePath, null, staff));
        assertThat(balance.path("balancePoints").asInt()).isEqualTo(321);
        assertThat(balance.path("heldPoints").asInt(-1)).isZero();
        assertThat(balance.path("availablePoints").asInt()).isEqualTo(321);

        String historyPath = adminLoyaltyPath + "/khach-hang/" + linkedCustomerId + "/lich-su";
        demoReadOnly(call("GET", historyPath, null, demo));
        JsonNode history = result(call("GET", historyPath, null, staff));
        assertThat(history.path("content").path(0).path("balanceAfter").asInt()).isEqualTo(321);

        String profilePath = "/api/v1/users/customers/" + linkedCustomerId;
        JsonNode profile = result(call("GET", profilePath, null, demo));
        assertThat(profile.path("id").asLong()).isEqualTo(linkedCustomerId);
        assertThat(profile.has("accumulatePoint")).isFalse();
        assertThat(result(call("GET", profilePath, null, staff)).path("accumulatePoint").asInt()).isEqualTo(321);

        String listPath = "/api/v1/users/customers?keyword=" + customer.getPhoneNumber();
        JsonNode listed = result(call("GET", listPath, null, demo)).path("content").path(0);
        assertThat(listed.path("id").asLong()).isEqualTo(linkedCustomerId);
        assertThat(listed.has("accumulatePoint")).isFalse();

        String recalcPath = adminLoyaltyPath + "/don-hang/" + orderId + "/tinh-lai-diem";
        demoReadOnly(call("GET", recalcPath, null, operatorToken(RoleType.OWNER, true)));
        assertThat(result(call("GET", recalcPath, null, adminToken)).path("balanceBefore").asInt()).isEqualTo(321);
    }

    @Test
    void demoSortAttemptsDoNotReorderCustomersEmployeesOrdersOrAccounts() throws Exception {
        String alphaTag = "sortprobe" + alphaSuffix(System.nanoTime());
        long seed = Math.floorMod(System.nanoTime(), 100_000_000L);
        String phoneTail = String.format("%06d", seed % 1_000_000L);
        String cccdTail = String.format("%08d", seed);

        Customer firstCustomer = customerRepository.saveAndFlush(Customer.builder()
                .firstName("Alpha").lastName(alphaTag)
                .phoneNumber("0911" + phoneTail).dob(LocalDate.of(1985, 1, 1))
                .address("1 A Street").accumulatePoint(900).heldPoints(50)
                .isDeleted(false).build());
        Customer secondCustomer = customerRepository.saveAndFlush(Customer.builder()
                .firstName("Zulu").lastName(alphaTag)
                .phoneNumber("0981" + phoneTail).dob(LocalDate.of(2001, 1, 1))
                .address("9 Z Street").accumulatePoint(10).heldPoints(0)
                .isDeleted(false).build());
        assertThat(firstCustomer.getId()).isLessThan(secondCustomer.getId());

        String staff = operatorToken(RoleType.STAFF, false);
        String demoStaff = operatorToken(RoleType.STAFF, true);
        List<Long> expectedDescCustomers = List.of(secondCustomer.getId(), firstCustomer.getId());
        List<Long> expectedAscCustomers = List.of(firstCustomer.getId(), secondCustomer.getId());

        for (String sort : List.of("accumulatePoint,desc", "heldPoints,desc", "phoneNumber,asc", "dob,asc")) {
            assertThat(idsOf(result(call("GET", "/api/v1/users/customers?keyword=" + alphaTag
                    + "&size=10&sort=" + sort, null, demoStaff)), "id"))
                    .as("demo customer sort=%s", sort)
                    .isEqualTo(expectedDescCustomers);
        }
        assertThat(idsOf(result(call("GET", "/api/v1/users/customers?keyword=" + alphaTag
                + "&size=10&sort=id,asc", null, demoStaff)), "id"))
                .isEqualTo(expectedAscCustomers);
        assertThat(idsOf(result(call("GET", "/api/v1/users/customers?keyword=" + alphaTag
                + "&size=10&sort=accumulatePoint,desc", null, staff)), "id"))
                .isEqualTo(expectedAscCustomers);
        for (String disallowed : List.of("heldPoints,desc", "account.password,asc")) {
            assertThat(idsOf(result(call("GET", "/api/v1/users/customers?keyword=" + alphaTag
                    + "&size=10&sort=" + disallowed, null, staff)), "id"))
                    .as("staff customer disallowed sort=%s", disallowed)
                    .isEqualTo(expectedDescCustomers);
        }

        Employee firstEmployee = employeeRepository.saveAndFlush(Employee.builder()
                .firstName("Alpha").lastName(alphaTag)
                .phoneNumber("0912" + phoneTail).cccd("0100" + cccdTail)
                .dob(LocalDate.of(1985, 1, 1)).isDeleted(false).build());
        Employee secondEmployee = employeeRepository.saveAndFlush(Employee.builder()
                .firstName("Zulu").lastName(alphaTag)
                .phoneNumber("0982" + phoneTail).cccd("0900" + cccdTail)
                .dob(LocalDate.of(2001, 1, 1)).isDeleted(false).build());
        List<Long> expectedDescEmployees = List.of(secondEmployee.getId(), firstEmployee.getId());
        List<Long> expectedAscEmployees = List.of(firstEmployee.getId(), secondEmployee.getId());

        for (String sort : List.of("cccd,asc", "phoneNumber,asc", "dob,asc", "firstName,asc")) {
            assertThat(idsOf(result(call("GET", "/api/v1/users/employees?keyword=" + alphaTag
                    + "&size=10&sort=" + sort, null, demoStaff)), "id"))
                    .as("demo employee sort=%s", sort)
                    .isEqualTo(expectedDescEmployees);
        }
        assertThat(idsOf(result(call("GET", "/api/v1/users/employees?keyword=" + alphaTag
                + "&size=10&sort=id,asc", null, demoStaff)), "id"))
                .isEqualTo(expectedAscEmployees);
        assertThat(idsOf(result(call("GET", "/api/v1/users/employees?keyword=" + alphaTag
                + "&size=10&sort=firstName,asc", null, staff)), "id"))
                .isEqualTo(expectedAscEmployees);
        assertThat(idsOf(result(call("GET", "/api/v1/users/employees?keyword=" + alphaTag
                + "&size=10&sort=cccd,asc", null, staff)), "id"))
                .isEqualTo(expectedDescEmployees);

        long firstOrderId = posDraft(1, firstCustomer.getPhoneNumber());
        long secondOrderId = posDraft(1, secondCustomer.getPhoneNumber());
        LocalDateTime baseOrderTime = LocalDateTime.now().minusMinutes(5);
        jdbc.update("update don_hang set ngay_dat = ?, dia_chi_giao = ? where ma_don_hang = ?",
                java.sql.Timestamp.valueOf(baseOrderTime), "Alpha delivery fixture", firstOrderId);
        jdbc.update("update don_hang set ngay_dat = ?, dia_chi_giao = ? where ma_don_hang = ?",
                java.sql.Timestamp.valueOf(baseOrderTime.plusMinutes(2)), "Zulu delivery fixture", secondOrderId);
        List<Long> expectedDescOrders = List.of(secondOrderId, firstOrderId);
        List<Long> expectedAscOrders = List.of(firstOrderId, secondOrderId);

        for (String sort : List.of("customer.accumulatePoint,desc", "customer.heldPoints,desc",
                "customer.phoneNumber,asc", "deliveryAddress,asc")) {
            assertThat(idsOf(result(call("GET", "/api/v1/orders?keyword=" + alphaTag
                    + "&size=10&sort=" + sort, null, demoStaff)), "orderId"))
                    .as("demo order sort=%s", sort)
                    .isEqualTo(expectedDescOrders);
        }
        assertThat(idsOf(result(call("GET", "/api/v1/orders?keyword=" + alphaTag
                + "&size=10&sort=orderDate,asc", null, demoStaff)), "orderId"))
                .isEqualTo(expectedAscOrders);
        assertThat(idsOf(result(call("GET", "/api/v1/orders?keyword=" + alphaTag
                + "&size=10&sort=customer.accumulatePoint,desc", null, staff)), "orderId"))
                .isEqualTo(expectedDescOrders);
        assertThat(idsOf(result(call("GET", "/api/v1/orders?keyword=" + alphaTag
                + "&size=10&sort=orderDate,asc", null, staff)), "orderId"))
                .isEqualTo(expectedAscOrders);
        String demoAdmin = operatorToken(RoleType.SYSTEM_ADMIN, true);
        Role staffRole = roleRepository.findByName(RoleType.STAFF).orElseThrow();
        Account firstAccount = accountRepository.saveAndFlush(Account.builder()
                .username("sortacct-" + suffix + "-a").password("aaa-unused-fixture")
                .email("a-" + suffix + "@example.invalid").role(staffRole)
                .status(AccountStatus.ACTIVE).isDeleted(false).build());
        Account secondAccount = accountRepository.saveAndFlush(Account.builder()
                .username("sortacct-" + suffix + "-z").password("zzz-unused-fixture")
                .email("z-" + suffix + "@example.invalid").role(staffRole)
                .status(AccountStatus.ACTIVE).isDeleted(false).build());
        List<Long> expectedDescAccounts = List.of(secondAccount.getId(), firstAccount.getId());
        List<Long> expectedAscAccounts = List.of(firstAccount.getId(), secondAccount.getId());

        JsonNode demoPage = result(call("GET", "/api/v1/auth/accounts?role=STAFF&size=2&sort=email,asc", null, demoAdmin));
        assertThat(idsOf(demoPage, "id")).isEqualTo(expectedDescAccounts);
        assertThat(demoPage.path("content").get(0).path("username").asText()).isEqualTo("s***");
        assertThat(demoPage.path("content").get(0).path("email").asText()).isEqualTo("z***@example.invalid");
        assertThat(demoPage.path("content").get(1).path("username").asText()).isEqualTo("s***");
        assertThat(demoPage.path("content").get(1).path("email").asText()).isEqualTo("a***@example.invalid");
        Account customerAccount = accountRepository.saveAndFlush(Account.builder()
                .username("customer-directory-" + suffix).password("unused-fixture")
                .email("\"a@private-fixture-" + suffix + "\"@example.invalid")
                .role(roleRepository.findByName(RoleType.CUSTOMER).orElseThrow())
                .status(AccountStatus.ACTIVE).isDeleted(false).build());
        String customersPath = "/api/v1/auth/accounts?role=CUSTOMER&size=1&sort=id,desc";
        JsonNode demoCustomers = result(call("GET", customersPath, null, demoAdmin));
        assertThat(idsOf(demoCustomers, "id")).containsExactly(customerAccount.getId());
        JsonNode maskedCustomer = demoCustomers.path("content").get(0);
        assertThat(maskedCustomer.path("username").asText()).isEqualTo("c***");
        assertThat(maskedCustomer.path("email").asText()).isEqualTo("***@example.invalid");
        JsonNode adminCustomers = result(call("GET", customersPath, null, sysAdminToken));
        assertThat(idsOf(adminCustomers, "id")).containsExactly(customerAccount.getId());
        JsonNode unmaskedCustomer = adminCustomers.path("content").get(0);
        assertThat(unmaskedCustomer.path("username").asText()).isEqualTo(customerAccount.getUsername());
        assertThat(unmaskedCustomer.path("email").asText()).isEqualTo(customerAccount.getEmail());
        String demoUsername = "sale-operator-system_admin-true-" + suffix;
        JsonNode demoOwnRow = result(call("GET", "/api/v1/auth/accounts?role=SYSTEM_ADMIN&size=1&sort=id,desc",
                null, demoAdmin)).path("content").get(0);
        assertThat(demoOwnRow.path("username").asText()).isEqualTo(demoUsername);
        assertThat(demoOwnRow.path("email").asText()).isEqualTo(demoUsername + "@example.invalid");
        for (String keyword : List.of(firstAccount.getUsername(), firstAccount.getEmail().replace("@", "%40"))) {
            String accountSearch = "/api/v1/auth/accounts?keyword=" + keyword;
            JsonNode demoSearch = result(call("GET", accountSearch, null, demoAdmin));
            assertThat(idsOf(demoSearch, "id")).isEmpty();
            assertThat(demoSearch.path("totalElements").asInt()).isZero();
            JsonNode adminSearch = result(call("GET", accountSearch, null, sysAdminToken));
            assertThat(idsOf(adminSearch, "id")).containsExactly(firstAccount.getId());
            assertThat(adminSearch.path("content").get(0).path("username").asText()).isEqualTo(firstAccount.getUsername());
            assertThat(adminSearch.path("content").get(0).path("email").asText()).isEqualTo(firstAccount.getEmail());
        }
        assertThat(idsOf(result(call("GET", "/api/v1/auth/accounts?keyword=sortacct-" + suffix
                + "&size=10&sort=password,asc", null, sysAdminToken)), "id"))
                .isEqualTo(expectedDescAccounts);
        assertThat(idsOf(result(call("GET", "/api/v1/auth/accounts?keyword=sortacct-" + suffix
                + "&size=10&sort=username,asc", null, sysAdminToken)), "id"))
                .isEqualTo(expectedAscAccounts);
    }

    private static List<Long> idsOf(JsonNode pageResult, String field) {
        List<Long> ids = new ArrayList<>();
        for (JsonNode row : pageResult.path("content")) {
            ids.add(row.path(field).asLong());
        }
        return ids;
    }

    private static String alphaSuffix(long value) {
        long v = Math.abs(value);
        StringBuilder sb = new StringBuilder();
        do {
            sb.append((char) ('a' + (v % 26)));
            v /= 26;
        } while (v > 0);
        return sb.toString();
    }

    private ObjectNode demoReadOnly(Resp response) throws Exception {
        assertThat(response.status()).as(response.body()).isEqualTo(403);
        ObjectNode error = (ObjectNode) json(response);
        assertThat(error.path("code").asInt()).isEqualTo(ErrorCode.DEMO_READ_ONLY.getCode());
        assertThat(error.path("errorCode").asText()).isEqualTo(ErrorCode.DEMO_READ_ONLY.name());
        assertThat(error.hasNonNull("result")).isFalse();
        assertThat(error.hasNonNull("errors")).isFalse();
        error.remove("timestamp");
        return error;
    }

    private String operatorToken(RoleType role, boolean demo) {
        String username = "sale-operator-" + role.name().toLowerCase(java.util.Locale.ROOT) + "-" + demo + "-" + suffix;
        Account staff = accountRepository.saveAndFlush(Account.builder()
                .username(username).password("not-used-in-this-test").email(username + "@example.invalid")
                .role(roleRepository.findByName(role).orElseThrow())
                .status(AccountStatus.ACTIVE).isDemo(demo).build());
        if (role == RoleType.STAFF) {
            jdbc.update("insert into user_roles(account_id, role_id) select ?, id from roles where name = 'Quản lý cửa hàng'", staff.getId());
        }
        return jwtProvider.generateToken(staff.getUsername(), role.name(), staff.getId());
    }

    @Test
    void posDraftOwnedByACustomerRejectsBothPaymentProviders() throws Exception {
        String phone = customerRepository.findById(customerId).orElseThrow().getPhoneNumber();
        JsonNode draft = result(call("POST", "/api/v1/orders/pos/draft", """
                {"customerPhone":"%s","items":[{"skuId":%d,"quantity":1}]}
                """.formatted(phone, skuId), adminToken));
        long orderId = draft.get("orderId").asLong();
        for (String provider : List.of("VNPAY", "STRIPE")) {
            Resp rejected = call("POST", "/api/v1/payments/attempts", """
                    {"orderId":%d,"provider":"%s","idempotencyKey":"pos-%s"}
                    """.formatted(orderId, provider, provider), customerToken);
            assertThat(rejected.status()).as(provider).isEqualTo(400);
            assertThat(json(rejected).path("code").asInt()).isEqualTo(ErrorCode.INVALID_REQUEST.getCode());
        }
        assertThat(jdbc.queryForObject("select count(*) from payment_attempt where ma_don_hang = ?", Long.class, orderId))
                .isZero();
    }

    @Test
    void posQuotePaymentAndCancelUseTheLiveSalePriceAndTheSharedQuota() throws Exception {
        long orderId = posDraft(1);
        assertThat(sold()).as("a draft takes no units").isZero();
        JsonNode quote = posQuote(orderId);
        JsonNode line = quote.get("items").get(0);
        assertThat(line.get("unitPrice").decimalValue()).isEqualByComparingTo("70000");
        assertThat(line.get("originalUnitPrice").decimalValue()).isEqualByComparingTo("100000");
        assertThat(line.get("saleRemaining").asInt()).isEqualTo(3);
        assertThat(quote.get("merchandiseAmountDue").decimalValue()).isEqualByComparingTo("70000");
        assertThat(sold()).as("a quote takes no units").isZero();

        Resp paid = posPay(orderId, "70000", quote.get("quoteFingerprint").asText());
        assertThat(paid.status()).as(paid.body()).isEqualTo(201);
        assertThat(sold()).isEqualTo(1);
        assertThat(jdbc.queryForObject("select sale_item_id from ct_don_hang where ma_don_hang = ?", Long.class, orderId)).isEqualTo(itemId);
        JsonNode detail = result(call("GET", "/api/v1/orders/" + orderId, null, adminToken));
        assertThat(detail.get("items").get(0).get("unitPrice").decimalValue()).isEqualByComparingTo("70000");
        assertThat(detail.get("totalAmount").decimalValue()).isEqualByComparingTo("70000");
        assertThat(result(call("GET", "/api/v1/products/" + productId, null, null)).get("saleRemaining").asInt())
                .as("online sees the units the counter took").isEqualTo(2);
    }

    @Test
    void cancellingAPosDraftLeavesTheQuotaAlone() throws Exception {
        jdbc.update("update sale_campaign_item set sold = 2 where id = ?", itemId);
        long orderId = posDraft(1);
        assertThat(jdbc.queryForObject("select sale_item_id from ct_don_hang where ma_don_hang = ?", Long.class, orderId))
                .as("draft shows the sale line").isEqualTo(itemId);
        assertThat(call("POST", "/api/v1/orders/" + orderId + "/cancel", "{\"reason\":\"draft\"}", adminToken).status()).isEqualTo(200);
        assertThat(sold()).as("nothing was claimed, nothing is given back").isEqualTo(2);
    }

    @Test
    void posPaymentLosingTheQuotaRaceIsAStaleQuoteAndChangesNothing() throws Exception {
        long orderId = posDraft(1);
        JsonNode quote = posQuote(orderId);
        jdbc.update("update sale_campaign_item set sold = 3 where id = ?", itemId); // an online order took the last units
        Resp lost = posPay(orderId, "100000", quote.get("quoteFingerprint").asText());
        assertThat(lost.status()).as(lost.body()).isEqualTo(409);
        assertThat(json(lost).get("code").asInt()).isEqualTo(4107);
        assertThat(sold()).isEqualTo(3);
        assertThat(jdbc.queryForObject("select trang_thai from don_hang where ma_don_hang = ?", String.class, orderId)).isEqualTo("DRAFT");
        Inventory stock = inventoryRepository.findByVariantId(skuId).orElseThrow();
        assertThat(stock.getPhysicalStock()).isEqualTo(2);
        assertThat(stock.getAvailableStock()).isEqualTo(2);

        JsonNode requote = posQuote(orderId);
        assertThat(requote.get("merchandiseAmountDue").decimalValue()).isEqualByComparingTo("100000");
        assertThat(requote.get("items").get(0).has("originalUnitPrice")).isFalse();
        assertThat(posPay(orderId, "100000", requote.get("quoteFingerprint").asText()).status()).isEqualTo(201);
        assertThat(sold()).as("sold out: regular price takes no units").isEqualTo(3);
    }

    @Test
    void posPaymentRollsBackWhenTheQuotaClaimFailsAfterReprice() throws Exception {
        long orderId = posDraft(1);
        JsonNode quote = posQuote(orderId);
        var concurrentClaim = new TransactionTemplate(transactions);
        concurrentClaim.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        StockMutationService stockMutationTarget = AopTestUtils.getUltimateTargetObject(stockMutation);
        doAnswer(invocation -> {
            Object stock = invocation.callRealMethod();
            concurrentClaim.executeWithoutResult(status -> salePricing.claim(Map.of(itemId, 3)));
            return stock;
        }).when(stockMutationTarget).applyPhysicalChanges(Map.of(skuId, -1L), false);

        Resp lost = posPay(orderId, "70000", quote.get("quoteFingerprint").asText());

        assertThat(lost.status()).as(lost.body()).isEqualTo(409);
        assertThat(json(lost).get("code").asInt()).isEqualTo(4107);
        assertThat(sold()).as("only the independent claim committed").isEqualTo(3);
        assertThat(jdbc.queryForObject("select trang_thai from don_hang where ma_don_hang = ?", String.class, orderId))
                .isEqualTo("DRAFT");
        assertThat(jdbc.queryForObject("select count(*) from hoa_don where ma_don_hang = ?", Long.class, orderId))
                .isZero();
        Inventory stock = inventoryRepository.findByVariantId(skuId).orElseThrow();
        assertThat(stock.getPhysicalStock()).isEqualTo(2);
        assertThat(stock.getAvailableStock()).isEqualTo(2);
        assertThat(stock.getReservedStock()).isZero();
    }

    @Test
    void posOutsideTheCampaignWindowChargesTheRegularPriceAndTakesNoUnits() throws Exception {
        window(Instant.now().minusSeconds(7200), Instant.now().minusSeconds(60), true);
        long orderId = posDraft(1);
        JsonNode quote = posQuote(orderId);
        assertThat(quote.get("merchandiseAmountDue").decimalValue()).isEqualByComparingTo("100000");
        assertThat(quote.get("items").get(0).has("originalUnitPrice")).isFalse();
        assertThat(quote.get("items").get(0).has("saleRemaining")).isFalse();
        assertThat(posPay(orderId, "100000", quote.get("quoteFingerprint").asText()).status()).isEqualTo(201);
        assertThat(sold()).isZero();
        assertThat(jdbc.queryForObject("select sale_item_id from ct_don_hang where ma_don_hang = ?", Long.class, orderId)).isNull();
    }

    @Test
    void posQuoteTakenBeforeTheCampaignEndsGoesStaleAtPayment() throws Exception {
        long orderId = posDraft(1);
        JsonNode quote = posQuote(orderId);
        window(Instant.now().minusSeconds(7200), Instant.now().minusSeconds(60), true);
        Resp stale = posPay(orderId, "70000", quote.get("quoteFingerprint").asText());
        assertThat(stale.status()).as(stale.body()).isEqualTo(409);
        assertThat(json(stale).get("code").asInt()).isEqualTo(4107);
        assertThat(sold()).isZero();
    }

    // ---- helpers ----

    private List<String> campaignSlugs() throws Exception {
        List<String> slugs = new ArrayList<>();
        for (JsonNode c : result(call("GET", "/api/v1/sale-campaigns", null, null))) slugs.add(c.get("slug").asText());
        return slugs;
    }

    private record Resp(int status, String body) {
        boolean is2xx() { return status >= 200 && status < 300; }
    }

    private Resp call(String method, String path, String body, String token) {
        return callAsync(method, path, body, token).join();
    }

    private CompletableFuture<Resp> callAsync(String method, String path, String body, String token) {
        HttpRequest.Builder request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .timeout(Duration.ofSeconds(20)).header("Content-Type", "application/json");
        if (token != null) request.header("Authorization", "Bearer " + token);
        request.method(method, body == null ? HttpRequest.BodyPublishers.noBody()
                : HttpRequest.BodyPublishers.ofString(body));
        return http.sendAsync(request.build(), HttpResponse.BodyHandlers.ofString())
                .thenApply(response -> new Resp(response.statusCode(), response.body()));
    }

    private JsonNode json(Resp response) throws Exception {
        return mapper.readTree(response.body());
    }

    private JsonNode result(Resp response) throws Exception {
        assertThat(response.is2xx()).as("status=%s body=%s", response.status(), response.body()).isTrue();
        return mapper.readTree(response.body()).get("result");
    }
}
