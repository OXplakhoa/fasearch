package com.springboot.fasearch.modules.order;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyDouble;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.support.TransactionTemplate;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.springboot.fasearch.common.enums.AccountStatus;
import com.springboot.fasearch.common.enums.RoleType;
import com.springboot.fasearch.modules.auth.entity.Account;
import com.springboot.fasearch.modules.auth.entity.Role;
import com.springboot.fasearch.modules.auth.repository.AccountRepository;
import com.springboot.fasearch.modules.auth.repository.RoleRepository;
import com.springboot.fasearch.modules.inventory.entity.Inventory;
import com.springboot.fasearch.modules.inventory.repository.InventoryRepository;
import com.springboot.fasearch.modules.order.client.GoogleMapsClient;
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
class CartSelectionCheckoutApiIntegrationTest {
    @MockitoBean
    private GoogleMapsClient googleMapsClient;
    @Autowired
    private com.springboot.fasearch.modules.order.service.impl.ShippingServiceImpl shippingService;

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
    @Autowired private CartRepository cartRepository;
    @Autowired private CartItemRepository cartItemRepository;
    @Autowired private CategoryRepository categoryRepository;
    @Autowired private ProductRepository productRepository;
    @Autowired private ProductVariantRepository variantRepository;
    @Autowired private InventoryRepository inventoryRepository;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private TransactionTemplate transaction;

    private String suffix;
    private String adminToken;
    private String customerToken;
    private String otherToken;
    private Long customerId;
    private Long productAId;
    private Long productBId;
    private Long skuAId;
    private Long skuBId;
    private Long skuOosId;
    private Long otherSkuId;

    @BeforeEach
    void setUp() {
        // Ward centres/routes are cached in the shared bean; each test stubs its own Maps answers.
        shippingService.clearWardCaches();
        when(googleMapsClient.distance(anyDouble(), anyDouble(), anyDouble(), anyDouble())).thenReturn(null);
        suffix = Long.toString(System.nanoTime(), 36);
        Account admin = accountRepository.findByUsername("admin").orElseThrow();
        adminToken = jwtProvider.generateToken(admin.getUsername(), "ADMIN", admin.getId());

        Role customerRole = roleRepository.findByName(RoleType.CUSTOMER).orElseThrow();
        Account account = accountRepository.saveAndFlush(Account.builder()
                .username("cartsel-" + suffix).password("not-used-in-this-test")
                .email("cartsel-" + suffix + "@example.invalid").role(customerRole)
                .status(AccountStatus.ACTIVE).isDeleted(false).build());
        Customer customer = customerRepository.saveAndFlush(Customer.builder().firstName("Sel")
                .lastName("Buyer").phoneNumber("09" + String.format("%08d", Math.floorMod(System.nanoTime(), 100_000_000L)))
                .address("123 Nguyen Trai, HCM").accumulatePoint(500).account(account).isDeleted(false).build());
        customerId = customer.getId();
        customerToken = jwtProvider.generateToken(account.getUsername(), "CUSTOMER", account.getId());
        Cart cart = cartRepository.saveAndFlush(Cart.builder().customer(customer).totalItems(0).build());

        Account otherAccount = accountRepository.saveAndFlush(Account.builder()
                .username("cartsel-other-" + suffix).password("not-used-in-this-test")
                .email("cartsel-other-" + suffix + "@example.invalid").role(customerRole)
                .status(AccountStatus.ACTIVE).isDeleted(false).build());
        Customer other = customerRepository.saveAndFlush(Customer.builder().firstName("Other")
                .lastName("Buyer").phoneNumber("09" + String.format("%08d", Math.floorMod(System.nanoTime() + 7, 100_000_000L)))
                .address("456 Le Loi, HCM").accumulatePoint(0).account(otherAccount).isDeleted(false).build());
        otherToken = jwtProvider.generateToken(otherAccount.getUsername(), "CUSTOMER", otherAccount.getId());
        Cart otherCart = cartRepository.saveAndFlush(Cart.builder().customer(other).totalItems(1).build());

        Category cat = categoryRepository.saveAndFlush(Category.builder()
                .categoryName("CartSel Cat " + suffix).isDeleted(false).build());

        Product prodA = productRepository.saveAndFlush(Product.builder().productName("Prod A " + suffix)
                .category(cat).price(new BigDecimal("100000.00")).build());
        productAId = prodA.getId();
        ProductVariant varA = variantRepository.saveAndFlush(ProductVariant.builder().product(prodA)
                .color("Black").size("M").barcode("CS-A-" + suffix).isDeleted(false).build());
        skuAId = varA.getId();
        inventoryRepository.saveAndFlush(Inventory.builder().variant(varA).physicalStock(10)
                .reservedStock(0).availableStock(10).minThreshold(1).isDeleted(false).build());

        Product prodB = productRepository.saveAndFlush(Product.builder().productName("Prod B " + suffix)
                .category(cat).price(new BigDecimal("250000.00")).build());
        productBId = prodB.getId();
        ProductVariant varB = variantRepository.saveAndFlush(ProductVariant.builder().product(prodB)
                .color("White").size("L").barcode("CS-B-" + suffix).isDeleted(false).build());
        skuBId = varB.getId();
        inventoryRepository.saveAndFlush(Inventory.builder().variant(varB).physicalStock(10)
                .reservedStock(0).availableStock(10).minThreshold(1).isDeleted(false).build());

        Product prodC = productRepository.saveAndFlush(Product.builder().productName("Prod C OOS " + suffix)
                .category(cat).price(new BigDecimal("50000.00")).build());
        ProductVariant varC = variantRepository.saveAndFlush(ProductVariant.builder().product(prodC)
                .color("Gray").size("S").barcode("CS-C-" + suffix).isDeleted(false).build());
        skuOosId = varC.getId();
        inventoryRepository.saveAndFlush(Inventory.builder().variant(varC).physicalStock(0)
                .reservedStock(0).availableStock(0).minThreshold(1).isDeleted(false).build());

        ProductVariant varOther = variantRepository.saveAndFlush(ProductVariant.builder().product(prodB)
                .color("Navy").size("XL").barcode("CS-O-" + suffix).isDeleted(false).build());
        otherSkuId = varOther.getId();
        inventoryRepository.saveAndFlush(Inventory.builder().variant(varOther).physicalStock(10)
                .reservedStock(0).availableStock(10).minThreshold(1).isDeleted(false).build());

        cartItemRepository.saveAndFlush(CartItem.builder().cart(cart).variant(varA).quantity(2).build());
        cartItemRepository.saveAndFlush(CartItem.builder().cart(cart).variant(varB).quantity(1).build());
        cartItemRepository.saveAndFlush(CartItem.builder().cart(cart).variant(varC).quantity(1).build());
        cartItemRepository.saveAndFlush(CartItem.builder().cart(otherCart).variant(varOther).quantity(1).build());
    }

    @Test
    void demoCheckoutQuotesBrowserLinesAndBlocksTheOrder() throws Exception {
        jdbc.update("update tai_khoan set is_demo = true where ma_tk = "
                + "(select ma_tk from khach_hang where ma_kh = ?)", customerId);

        JsonNode serverCart = result(call("GET", "/api/v1/cart", null, customerToken));
        assertThat(serverCart.path("items").size()).isZero();
        assertThat(call("POST", "/api/v1/cart/quote", "{}", customerToken).status()).isEqualTo(400);

        var request = mapper.createObjectNode();
        request.putArray("demoItems").addObject().put("skuId", skuAId).put("quantity", 3);
        JsonNode quote = result(call("POST", "/api/v1/cart/quote", request.toString(), customerToken));
        assertThat(quote.path("items").size()).isEqualTo(1);
        assertThat(quote.path("items").get(0).path("quantity").asInt()).isEqualTo(3);
        assertThat(quote.path("subTotal").decimalValue()).isEqualByComparingTo("300000");
        assertThat(quote.path("availablePoints").isNull()).isTrue();

        assertThat(call("POST", "/api/v1/cart/quote", request.toString(), otherToken).status()).isEqualTo(400);
        request.put("totalWeightGram", 900).put("province", "Thành phố Hồ Chí Minh").put("ward", "Phường Bến Thành");
        JsonNode shipping = result(call("POST", "/api/v1/orders/calculate-shipping-fee", request.toString(), customerToken));
        assertThat(shipping.path("shippingFee").decimalValue()).isEqualByComparingTo("25000");

        String checkout = checkoutJson(List.of(skuAId), quote.path("quoteFingerprint").asText(),
                quote.path("merchandiseAmountDue").decimalValue(), UUID.randomUUID().toString(), null);
        Resp order = call("POST", "/api/v1/orders/checkout", checkout, customerToken);
        assertThat(order.status()).isEqualTo(403);
        assertThat(json(order).path("errorCode").asText()).isEqualTo("DEMO_READ_ONLY");
        assertThat(jdbc.queryForObject("select count(*) from don_hang where ma_kh = ?", Integer.class, customerId)).isZero();
        assertThat(inventoryRepository.findByVariantId(skuAId).orElseThrow().getAvailableStock()).isEqualTo(10);
    }

    @Test
    void hiddenSkuRemainsReadableAndRemovableWithItsDisplayDetails() throws Exception {
        jdbc.update("update san_pham set hinh_anh_sp = ? where ma_sp = ?", "/fixture.jpg", productAId);
        jdbc.update("update bien_the_sp set da_xoa = true where ma_sku = ?", skuAId);

        JsonNode cart = result(call("GET", "/api/v1/cart", null, customerToken));
        JsonNode hidden = findBySku(cart.get("items"), skuAId);
        assertThat(hidden.path("available").asBoolean(true)).isFalse();
        assertThat(hidden.path("unavailableReason").asText()).isEqualTo("HIDDEN");
        assertThat(hidden.path("availableStock").asInt()).isZero();
        assertThat(hidden.path("productName").asText()).isEqualTo("Prod A " + suffix);
        assertThat(hidden.path("imageUrl").asText()).isEqualTo("/fixture.jpg");
        assertThat(hidden.path("quantity").asInt()).isEqualTo(2);
        assertThat(cart.path("totalItems").asInt()).isEqualTo(4);
        assertThat(cart.path("subTotal").decimalValue()).isEqualByComparingTo("300000");

        assertSkuUnavailable(call("PUT", "/api/v1/cart/items/" + skuAId, "{\"quantity\":1}", customerToken));
        JsonNode removed = result(call("DELETE", "/api/v1/cart/items/" + skuAId, null, customerToken));
        assertThat(findBySku(removed.get("items"), skuAId)).isNull();
    }

    @Test
    void guestMergeRetainsHiddenSkuAndCanRetryWithoutDuplicatingIt() throws Exception {
        jdbc.update("update bien_the_sp set da_xoa = true where ma_sku = ?", skuAId);
        String add = "{\"skuId\":%d,\"quantity\":2}".formatted(skuAId);
        assertSkuUnavailable(call("POST", "/api/v1/cart/items", add, otherToken));
        String merge = "{\"skuId\":%d,\"quantity\":2,\"retainUnavailable\":true}".formatted(skuAId);
        for (int attempt = 0; attempt < 2; attempt++) {
            JsonNode cart = result(call("POST", "/api/v1/cart/items", merge, otherToken));
            JsonNode hidden = findBySku(cart.get("items"), skuAId);
            assertThat(hidden.path("unavailableReason").asText()).isEqualTo("HIDDEN");
            assertThat(hidden.path("quantity").asInt()).isEqualTo(2);
            assertThat(cart.path("totalItems").asInt()).isEqualTo(3);
        }
        jdbc.update("update san_pham set publication_status = 'UNPUBLISHED' where ma_sp = ?", productAId);
        assertThat(call("DELETE", "/api/v1/cart/items/" + skuAId, null, otherToken).status()).isEqualTo(200);
        assertThat(call("POST", "/api/v1/cart/items", merge, otherToken).status()).isEqualTo(404);
    }

    @Test
    void checkoutExcludesHiddenSkuAndRejectsAnExplicitStaleSelection() throws Exception {
        assertThat(call("DELETE", "/api/v1/cart/items/" + skuOosId, null, customerToken).status()).isEqualTo(200);
        JsonNode staleQuote = result(call("POST", "/api/v1/cart/quote", "{}", customerToken));
        jdbc.update("update bien_the_sp set da_xoa = true where ma_sku = ?", skuAId);

        assertSkuUnavailable(call("POST", "/api/v1/cart/quote",
                "{\"selectedSkuIds\":[%d,%d]}".formatted(skuAId, skuBId), customerToken));
        assertSkuUnavailable(call("POST", "/api/v1/orders/checkout",
                checkoutJson(List.of(skuAId, skuBId), staleQuote.get("quoteFingerprint").asText(),
                        staleQuote.get("merchandiseAmountDue").decimalValue(), "cs-stale-" + suffix, null), customerToken));

        JsonNode quote = result(call("POST", "/api/v1/cart/quote", "{}", customerToken));
        assertThat(quote.path("items")).hasSize(1);
        assertThat(quote.path("items").get(0).path("skuId").asLong()).isEqualTo(skuBId);
        assertThat(quote.path("subTotal").decimalValue()).isEqualByComparingTo("250000");
        Resp created = call("POST", "/api/v1/orders/checkout",
                checkoutJson(null, quote.get("quoteFingerprint").asText(),
                        quote.get("merchandiseAmountDue").decimalValue(), "cs-hidden-" + suffix, null), customerToken);
        assertThat(created.status()).isEqualTo(201);
        JsonNode cart = result(call("GET", "/api/v1/cart", null, customerToken));
        assertThat(cart.path("items")).hasSize(1);
        assertThat(cart.path("items").get(0).path("skuId").asLong()).isEqualTo(skuAId);
        assertThat(call("POST", "/api/v1/cart/quote", "{}", customerToken).status()).isEqualTo(400);
    }

    @Test
    void databaseGuardRejectsCheckoutWhenSkuIsHiddenAfterPricing() throws Exception {
        JsonNode quote = result(call("POST", "/api/v1/cart/quote",
                "{\"selectedSkuIds\":[%d]}".formatted(skuAId), customerToken));
        String request = checkoutJson(List.of(skuAId), quote.get("quoteFingerprint").asText(),
                quote.get("merchandiseAmountDue").decimalValue(), "cs-race-" + suffix, null);

        CompletableFuture<Resp> checkout = transaction.execute(status -> {
            int publisherPid = jdbc.queryForObject("select pg_backend_pid()", Integer.class);
            jdbc.queryForObject("select ma_sku from ton_kho where ma_sku = ? for update", Long.class, skuAId);
            var response = CompletableFuture.supplyAsync(() -> call("POST", "/api/v1/orders/checkout", request, customerToken));
            awaitCheckoutWaitingOnStock(publisherPid);
            jdbc.update("update bien_the_sp set da_xoa = true where ma_sku = ?", skuAId);
            return response;
        });
        assertSkuUnavailable(checkout.get(10, TimeUnit.SECONDS));
        assertThat(jdbc.queryForObject("select count(*) from don_hang where ma_kh = ?", Integer.class, customerId)).isZero();
        assertThat(jdbc.queryForObject("select so_luong_tam_giu from ton_kho where ma_sku = ?",
                Integer.class, skuAId)).isZero();
        assertThat(findBySku(result(call("GET", "/api/v1/cart", null, customerToken)).path("items"), skuAId))
                .isNotNull();
    }

    private void awaitCheckoutWaitingOnStock(int publisherPid) {
        long deadline = System.nanoTime() + Duration.ofSeconds(8).toNanos();
        while (System.nanoTime() < deadline) {
            if (Boolean.TRUE.equals(jdbc.queryForObject("""
                    select exists (
                        select 1 from pg_locks
                        where not granted and ? = any(pg_blocking_pids(pid))
                    )
                    """, Boolean.class, publisherPid))) return;
            try {
                Thread.sleep(20);
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
                throw new AssertionError(interrupted);
            }
        }
        throw new AssertionError("Checkout did not reach the stock lock");
    }

    @Test
    void productFavoritesOrderHistoryAndReturnsCanReadAfterSkuIsHidden() throws Exception {
        assertThat(call("POST", "/api/v1/account/favorites?productId=" + productAId, null, customerToken).status())
                .isEqualTo(201);
        JsonNode quote = result(call("POST", "/api/v1/cart/quote",
                "{\"selectedSkuIds\":[%d]}".formatted(skuAId), customerToken));
        long orderId = result(call("POST", "/api/v1/orders/checkout",
                checkoutJson(List.of(skuAId), quote.get("quoteFingerprint").asText(),
                        quote.get("merchandiseAmountDue").decimalValue(), "cs-history-" + suffix, null), customerToken))
                .path("orderId").asLong();
        jdbc.update("""
                insert into hoa_don(ma_don_hang, ngay_lap, tong_tien_thuc_tra, trang_thai, payment_method_code)
                values (?, now(), 215000, 'PAID', 'CASH')
                """, orderId);
        jdbc.update("update don_hang set trang_thai = 'COMPLETED' where ma_don_hang = ?", orderId);
        // Verify the V28 completion trigger populated completed_at, then place the order safely inside the 7-day window
        // (matching ReturnIntegrationTest.fixture) so a host wall-clock step at t=0 cannot fail completed_at <= localtimestamp.
        assertThat(jdbc.queryForObject("select completed_at from don_hang where ma_don_hang = ?",
                LocalDateTime.class, orderId)).isNotNull();
        jdbc.update("update don_hang set completed_at = localtimestamp - interval '1 day' where ma_don_hang = ?",
                orderId);
        jdbc.update("update bien_the_sp set da_xoa = true where ma_sku = ?", skuAId);

        JsonNode product = result(call("GET", "/api/v1/products/" + productAId, null, null));
        assertThat(findBySku(product.path("variants"), skuAId)).isNull();
        JsonNode favorites = result(call("GET", "/api/v1/account/favorites", null, customerToken));
        assertThat(favorites.path("content").get(0).path("productId").asLong()).isEqualTo(productAId);
        JsonNode order = result(call("GET", "/api/v1/orders/" + orderId, null, customerToken));
        assertThat(findBySku(order.path("items"), skuAId).path("productName").asText()).isEqualTo("Prod A " + suffix);
        JsonNode eligibility = result(call("GET", "/api/v1/returns/orders/" + orderId, null, customerToken));
        assertThat(eligibility.path("eligible").asBoolean()).isTrue();
        assertThat(findBySku(eligibility.path("lines"), skuAId).path("remaining").asInt()).isEqualTo(2);
        JsonNode created = result(call("POST", "/api/v1/returns", """
                {"orderId":%d,"requestId":"%s","reason":"OTHER","note":"Fixture return",
                 "lines":[{"skuId":%d,"quantity":1}],"photos":[]}
                """.formatted(orderId, UUID.randomUUID(), skuAId), customerToken));
        JsonNode detail = result(call("GET", "/api/v1/returns/" + created.path("id").asLong(), null, customerToken));
        assertThat(findBySku(detail.path("lines"), skuAId).path("productName").asText()).isEqualTo("Prod A " + suffix);
    }

    private void assertSkuUnavailable(Resp response) {
        assertThat(response.status()).as(response.body()).isEqualTo(409);
        assertThat(json(response).path("code").asInt()).isEqualTo(4110);
        assertThat(json(response).path("errorCode").asText()).isEqualTo("CART_SKU_UNAVAILABLE");
    }

    @Test
    void subsetCheckoutRemovesOnlySelectedLinesAndIncludesStockOnCartRead() throws Exception {
        JsonNode cartBefore = result(call("GET", "/api/v1/cart", null, customerToken));
        assertThat(cartBefore.get("items")).hasSize(3);
        JsonNode oosItem = findBySku(cartBefore.get("items"), skuOosId);
        assertThat(oosItem.get("availableStock").asInt()).isZero();
        assertThat(findBySku(cartBefore.get("items"), skuAId).get("availableStock").asInt()).isEqualTo(10);

        // Quote only skuA (2 x 100,000 = 200,000)
        JsonNode q = result(call("POST", "/api/v1/cart/quote",
                "{\"selectedSkuIds\":[" + skuAId + "]}", customerToken));
        assertThat(q.get("items")).hasSize(1);
        assertThat(q.get("items").get(0).get("skuId").asLong()).isEqualTo(skuAId);
        assertThat(q.get("subTotal").decimalValue()).isEqualByComparingTo("200000.00");
        assertThat(q.get("merchandiseAmountDue").decimalValue()).isEqualByComparingTo("200000.00");

        String fp = q.get("quoteFingerprint").asText();
        Resp created = call("POST", "/api/v1/orders/checkout",
                checkoutJson(List.of(skuAId), fp, new BigDecimal("200000.00"), "cs-sub-" + suffix, null),
                customerToken);
        assertThat(created.status()).as(created.body()).isEqualTo(201);
        JsonNode order = result(created);
        assertThat(order.get("subTotal").decimalValue()).isEqualByComparingTo("200000.00");
        assertThat(order.get("totalAmount").decimalValue()).isEqualByComparingTo("225000.00");

        // Order detail only contains skuA
        JsonNode detail = result(call("GET", "/api/v1/orders/" + order.get("orderId").asLong(), null, customerToken));
        assertThat(detail.get("items")).hasSize(1);
        assertThat(detail.get("items").get(0).get("skuId").asLong()).isEqualTo(skuAId);

        // Inventory reserved only for skuA; skuB untouched
        assertThat(inventoryRepository.findByVariantId(skuAId).orElseThrow().getReservedStock()).isEqualTo(2);
        assertThat(inventoryRepository.findByVariantId(skuBId).orElseThrow().getReservedStock()).isZero();

        // Cart retains skuB and skuOos, removes skuA
        JsonNode cartAfter = result(call("GET", "/api/v1/cart", null, customerToken));
        assertThat(cartAfter.get("items")).hasSize(2);
        assertThat(findBySku(cartAfter.get("items"), skuAId)).isNull();
        assertThat(findBySku(cartAfter.get("items"), skuBId)).isNotNull();
        assertThat(findBySku(cartAfter.get("items"), skuOosId)).isNotNull();
        assertThat(cartAfter.get("totalItems").asInt()).isEqualTo(2);
    }

    @Test
    void changedSelectionRejectsQuoteFingerprintAndIdempotencyKey() throws Exception {
        JsonNode q = result(call("POST", "/api/v1/cart/quote",
                "{\"selectedSkuIds\":[" + skuAId + "]}", customerToken));
        String fp = q.get("quoteFingerprint").asText();

        // Using skuA's fingerprint to check out [skuA, skuB] must fail 409 QUOTE_CHANGED (4107)
        Resp mismatch = call("POST", "/api/v1/orders/checkout",
                checkoutJson(List.of(skuAId, skuBId), fp, new BigDecimal("200000.00"), "cs-mis-" + suffix, null),
                customerToken);
        assertThat(mismatch.status()).isEqualTo(409);
        assertThat(json(mismatch).get("code").asInt()).isEqualTo(4107);

        // Using skuA's fingerprint with omitted selectedSkuIds (whole cart) must also fail 409 QUOTE_CHANGED
        Resp mismatchOmitted = call("POST", "/api/v1/orders/checkout",
                checkoutJson(null, fp, new BigDecimal("200000.00"), "cs-mis2-" + suffix, null),
                customerToken);
        assertThat(mismatchOmitted.status()).isEqualTo(409);
        assertThat(json(mismatchOmitted).get("code").asInt()).isEqualTo(4107);

        // Same checkoutKey with different selectedSkuIds fails 409 IDEMPOTENCY_CONFLICT (4108)
        String key = "cs-idem-" + suffix;
        Resp ok = call("POST", "/api/v1/orders/checkout",
                checkoutJson(List.of(skuAId), fp, new BigDecimal("200000.00"), key, null),
                customerToken);
        assertThat(ok.status()).isEqualTo(201);

        JsonNode qB = result(call("POST", "/api/v1/cart/quote",
                "{\"selectedSkuIds\":[" + skuBId + "]}", customerToken));
        Resp conflict = call("POST", "/api/v1/orders/checkout",
                checkoutJson(List.of(skuBId), qB.get("quoteFingerprint").asText(),
                        new BigDecimal("250000.00"), key, null),
                customerToken);
        assertThat(conflict.status()).isEqualTo(409);
        assertThat(json(conflict).get("code").asInt()).isEqualTo(4108);
    }

    @Test
    void emptyAndForeignSelectionsReturn400WithoutTouchingForeignCart() throws Exception {
        Resp emptyQuote = call("POST", "/api/v1/cart/quote", "{\"selectedSkuIds\":[]}", customerToken);
        assertThat(emptyQuote.status()).isEqualTo(400);

        Resp emptyCheckout = call("POST", "/api/v1/orders/checkout",
                checkoutJson(List.of(), null, null, "cs-empty-" + suffix, null), customerToken);
        assertThat(emptyCheckout.status()).isEqualTo(400);

        Resp foreignQuote = call("POST", "/api/v1/cart/quote",
                "{\"selectedSkuIds\":[" + otherSkuId + "]}", customerToken);
        assertThat(foreignQuote.status()).isEqualTo(400);

        Resp foreignCheckout = call("POST", "/api/v1/orders/checkout",
                checkoutJson(List.of(skuAId, otherSkuId), null, null, "cs-for-" + suffix, null), customerToken);
        assertThat(foreignCheckout.status()).isEqualTo(400);

        Resp unknownQuote = call("POST", "/api/v1/cart/quote",
                "{\"selectedSkuIds\":[999999999]}", customerToken);
        assertThat(unknownQuote.status()).isEqualTo(400);

        // Other customer's cart untouched
        JsonNode otherCart = result(call("GET", "/api/v1/cart", null, otherToken));
        assertThat(otherCart.get("items")).hasSize(1);
        assertThat(otherCart.get("items").get(0).get("skuId").asLong()).isEqualTo(otherSkuId);
    }

    @Test
    void saleQuotaClaimedOnlyForSelectedLines() throws Exception {
        Instant now = Instant.now();
        Resp created = call("POST", "/api/v1/admin/sale-campaigns",
                "{\"slug\":\"cs-sale-%s\",\"name\":\"CartSel Sale %s\",\"nameEn\":\"CartSel Sale\",\"startsAt\":\"%s\",\"endsAt\":\"%s\"}"
                        .formatted(suffix, suffix, now.minusSeconds(300), now.plusSeconds(3600)),
                adminToken);
        assertThat(created.status()).as(created.body()).isEqualTo(200);
        long campaignId = result(created).get("id").asLong();
        Resp items = call("PUT", "/api/v1/admin/sale-campaigns/" + campaignId + "/items",
                "{\"items\":[{\"productId\":%d,\"percentOff\":20,\"quota\":5},{\"productId\":%d,\"percentOff\":20,\"quota\":5}]}"
                        .formatted(productAId, productBId),
                adminToken);
        assertThat(items.status()).as(items.body()).isEqualTo(200);

        // Quote [skuA] -> 2 x 80,000 = 160,000 (20% off 100,000)
        JsonNode q = result(call("POST", "/api/v1/cart/quote",
                "{\"selectedSkuIds\":[" + skuAId + "]}", customerToken));
        assertThat(q.get("subTotal").decimalValue()).isEqualByComparingTo("160000.00");

        Resp checkout = call("POST", "/api/v1/orders/checkout",
                checkoutJson(List.of(skuAId), q.get("quoteFingerprint").asText(),
                        new BigDecimal("160000.00"), "cs-sale-" + suffix, null),
                customerToken);
        assertThat(checkout.status()).isEqualTo(201);

        Integer soldA = jdbc.queryForObject(
                "select sold from sale_campaign_item where campaign_id = ? and product_id = ?",
                Integer.class, campaignId, productAId);
        Integer soldB = jdbc.queryForObject(
                "select sold from sale_campaign_item where campaign_id = ? and product_id = ?",
                Integer.class, campaignId, productBId);
        assertThat(soldA).isEqualTo(2);
        assertThat(soldB).isZero();
    }

    @Test
    void voucherScopeSubtotalCapAndFreeShipEvaluatedOnSelectedSubset() throws Exception {
        String start = LocalDateTime.now(ZoneId.of("Asia/Ho_Chi_Minh")).minusHours(1)
                .format(DateTimeFormatter.ISO_LOCAL_DATE_TIME);
        String end = LocalDateTime.now(ZoneId.of("Asia/Ho_Chi_Minh")).plusDays(1)
                .format(DateTimeFormatter.ISO_LOCAL_DATE_TIME);

        // 1) Fixed SO_TIEN 300,000 voucher scoped to all products -> capped at selected subset subtotal (200,000 vs 450,000)
        Resp fixedKm = call("POST", "/api/v1/khuyen-mai", """
                {"tenCtkm":"Fixed %s","loaiGiam":"SO_TIEN","giaTriGiam":300000,
                 "ngayBatDau":"%s","ngayKetThuc":"%s","maSpApDung":[]}
                """.formatted(suffix, start, end), adminToken);
        long fixedId = result(fixedKm).get("maKm").asLong();
        assertThat(call("PUT", "/api/v1/khuyen-mai/" + fixedId, "{\"phienBan\":0,\"trangThai\":\"HOAT_DONG\"}", adminToken).status()).isEqualTo(200);
        String fixedCode = ("FIX" + suffix).toUpperCase(java.util.Locale.ROOT);
        assertThat(call("POST", "/api/v1/khuyen-mai/" + fixedId + "/codes",
                "{\"maCode\":\"" + fixedCode + "\",\"soLuongPhatHanh\":5}", adminToken).status()).isEqualTo(201);

        JsonNode subsetQ = result(call("POST", "/api/v1/cart/quote",
                "{\"voucherCode\":\"" + fixedCode + "\",\"selectedSkuIds\":[" + skuAId + "]}", customerToken));
        assertThat(subsetQ.get("subTotal").decimalValue()).isEqualByComparingTo("200000.00");
        assertThat(subsetQ.get("voucherDiscount").decimalValue()).isEqualByComparingTo("200000.00");
        assertThat(subsetQ.get("merchandiseAmountDue").decimalValue()).isEqualByComparingTo("0.00");

        JsonNode pairQ = result(call("POST", "/api/v1/cart/quote",
                "{\"voucherCode\":\"" + fixedCode + "\",\"selectedSkuIds\":[" + skuAId + "," + skuBId + "]}", customerToken));
        assertThat(pairQ.get("subTotal").decimalValue()).isEqualByComparingTo("450000.00");
        assertThat(pairQ.get("voucherDiscount").decimalValue()).isEqualByComparingTo("300000.00");
        assertThat(pairQ.get("merchandiseAmountDue").decimalValue()).isEqualByComparingTo("150000.00");

        // 2) FREE_SHIP scoped to productA: valid when skuA selected, 400/4106 when only skuB selected
        Resp shipKm = call("POST", "/api/v1/khuyen-mai", """
                {"tenCtkm":"ShipA %s","loaiGiam":"FREE_SHIP","giaTriGiam":1,
                 "ngayBatDau":"%s","ngayKetThuc":"%s","maSpApDung":[%d]}
                """.formatted(suffix, start, end, productAId), adminToken);
        long shipId = result(shipKm).get("maKm").asLong();
        assertThat(call("PUT", "/api/v1/khuyen-mai/" + shipId, "{\"phienBan\":0,\"trangThai\":\"HOAT_DONG\"}", adminToken).status()).isEqualTo(200);
        String shipCode = ("SHIPA" + suffix).toUpperCase(java.util.Locale.ROOT);
        assertThat(call("POST", "/api/v1/khuyen-mai/" + shipId + "/codes",
                "{\"maCode\":\"" + shipCode + "\",\"soLuongPhatHanh\":5}", adminToken).status()).isEqualTo(201);

        Resp shipRejected = call("POST", "/api/v1/orders/calculate-shipping-fee",
                "{\"province\":\"TP. HCM\",\"district\":\"Quan 1\",\"totalWeightGram\":300,\"voucherCode\":\""
                        + shipCode + "\",\"selectedSkuIds\":[" + skuBId + "]}",
                customerToken);
        assertThat(shipRejected.status()).isEqualTo(400);
        assertThat(json(shipRejected).get("code").asInt()).isEqualTo(4106);

        JsonNode shipOk = result(call("POST", "/api/v1/orders/calculate-shipping-fee",
                "{\"province\":\"TP. HCM\",\"district\":\"Quan 1\",\"totalWeightGram\":600,\"voucherCode\":\""
                        + shipCode + "\",\"selectedSkuIds\":[" + skuAId + "]}",
                customerToken));
        assertThat(shipOk.get("shippingFee").decimalValue()).isZero();
    }

    @Test
    void omittedSelectedSkuIdsRemainsBackwardCompatibleForWholeCart() throws Exception {
        // Remove OOS item first so whole cart is purchasable
        assertThat(call("DELETE", "/api/v1/cart/items/" + skuOosId, null, customerToken).status()).isEqualTo(200);

        JsonNode wholeQuote = result(call("POST", "/api/v1/cart/quote", "{}", customerToken));
        assertThat(wholeQuote.get("items")).hasSize(2);
        assertThat(wholeQuote.get("subTotal").decimalValue()).isEqualByComparingTo("450000.00");

        Resp checkout = call("POST", "/api/v1/orders/checkout",
                checkoutJson(null, wholeQuote.get("quoteFingerprint").asText(),
                        new BigDecimal("450000.00"), "cs-all-" + suffix, null),
                customerToken);
        assertThat(checkout.status()).isEqualTo(201);
        assertThat(result(checkout).get("subTotal").decimalValue()).isEqualByComparingTo("450000.00");

        JsonNode cartAfter = result(call("GET", "/api/v1/cart", null, customerToken));
        assertThat(cartAfter.get("items")).isEmpty();
        assertThat(cartAfter.get("totalItems").asInt()).isZero();
    }

    @Test
    void checkoutRejectsAChangedFlatFeeAndComputesTheOmittedFeeFromCartWeight() throws Exception {
        assertThat(call("PUT", "/api/v1/cart/items/" + skuAId, "{\"quantity\":7}", customerToken).status()).isEqualTo(200);
        var request = shippingCheckoutBody();
        request.put("shippingFee", 0);
        request.put("totalWeightGram", 1);
        assertQuoteChanged(call("POST", "/api/v1/orders/checkout", request.toString(), customerToken));
        request.put("shippingFee", 25000);
        assertQuoteChanged(call("POST", "/api/v1/orders/checkout", request.toString(), customerToken));
        assertThat(inventoryRepository.findByVariantId(skuAId).orElseThrow().getReservedStock()).isZero();

        request.remove("shippingFee");
        Resp checkout = call("POST", "/api/v1/orders/checkout", request.toString(), customerToken);
        assertThat(checkout.status()).as(checkout.body()).isEqualTo(201);
        assertThat(result(checkout).path("shippingFee").decimalValue()).isEqualByComparingTo("30000");
    }

    @Test
    void quoteWeightComesFromTheCartAndAHeavyOrderPaysTheSurchargeOnTheDistanceFeeToo() throws Exception {
        when(googleMapsClient.enabled()).thenReturn(true);
        when(googleMapsClient.geocodeWard("Phường Tây Thạnh, Thành phố Hồ Chí Minh, Việt Nam"))
                .thenReturn(Optional.of(new GoogleMapsClient.Location(10.8070354, 106.6287031, "Phường Tây Thạnh", "id-tay-thanh")));
        assertThat(call("PUT", "/api/v1/cart/items/" + skuAId, "{\"quantity\":7}", customerToken).status()).isEqualTo(200);
        var request = shippingCheckoutBody();
        request.put("ward", "Phường Tây Thạnh");
        request.put("deliveryAddress", "140 Lê Trọng Tấn, Phường Tây Thạnh, Thành phố Hồ Chí Minh");
        request.put("totalWeightGram", 1);
        // No pin: the ward centre (here the warehouse, 0 km) prices the 15,000đ tier + 5,000đ weight surcharge.
        JsonNode noPin = result(call("POST", "/api/v1/orders/calculate-shipping-fee", request.toString(), customerToken));
        assertThat(noPin.path("shippingFee").decimalValue()).isEqualByComparingTo("20000");
        assertThat(noPin.path("method").asText()).isEqualTo("ward-estimate");

        request.put("deliveryLatitude", 10.8070354);
        request.put("deliveryLongitude", 106.6287031);
        JsonNode pinned = result(call("POST", "/api/v1/orders/calculate-shipping-fee", request.toString(), customerToken));
        assertThat(pinned.path("shippingFee").decimalValue()).isEqualByComparingTo("20000");

        request.put("shippingFee", pinned.path("shippingFee").decimalValue());
        Resp checkout = call("POST", "/api/v1/orders/checkout", request.toString(), customerToken);
        assertThat(checkout.status()).as(checkout.body()).isEqualTo(201);
        assertThat(result(checkout).path("shippingFee").decimalValue()).isEqualByComparingTo("20000");
    }

    @Test
    void checkoutRejectsMissingUnknownAndMismatchedShippingAreas() {
        var request = shippingCheckoutBody();
        request.remove("province");
        assertInvalidArea(call("POST", "/api/v1/orders/checkout", request.toString(), customerToken), "province");
        request.put("province", "HCM Express");
        assertInvalidArea(call("POST", "/api/v1/orders/checkout", request.toString(), customerToken), "province");
        request.put("province", "Thành phố Hồ Chí Minh");
        request.remove("ward");
        assertInvalidArea(call("POST", "/api/v1/orders/checkout", request.toString(), customerToken), "ward");
        request.put("ward", "Phường Hoàn Kiếm");
        assertInvalidArea(call("POST", "/api/v1/orders/checkout", request.toString(), customerToken), "ward");
        request.put("ward", "Phường Bến Thành");
        request.put("deliveryAddress", "123 Đường Mẫu, Phường Hoàn Kiếm, Thành phố Hà Nội");
        assertInvalidArea(call("POST", "/api/v1/orders/checkout", request.toString(), customerToken), "deliveryAddress");
        assertThat(inventoryRepository.findByVariantId(skuAId).orElseThrow().getReservedStock()).isZero();
    }

    @Test
    void checkoutRejectsAPinOutsideHoChiMinhCity() {
        var request = shippingCheckoutBody();
        request.put("deliveryLatitude", 10.9447);
        request.put("deliveryLongitude", 106.8243);
        var quoteRequest = request.deepCopy().put("totalWeightGram", 600);
        assertInvalidArea(call("POST", "/api/v1/orders/calculate-shipping-fee", quoteRequest.toString(), customerToken),
                "deliveryLatitude");
        assertInvalidArea(call("POST", "/api/v1/orders/checkout", request.toString(), customerToken), "deliveryLatitude");
        assertThat(inventoryRepository.findByVariantId(skuAId).orElseThrow().getReservedStock()).isZero();
    }

    @ParameterizedTest
    @CsvSource({
            "Phường Tây Thạnh, 10.8070354, 106.6287031, 15000",
            "Phường Tân Sơn Nhất, 10.82, 106.66, 25000",
            "Phường Vũng Tàu, 10.349, 107.084, 150000"
    })
    void checkoutChargesTheQuotedDistanceFeeInHoChiMinhCity(String ward, double latitude, double longitude,
            int expectedFee) throws Exception {
        when(googleMapsClient.enabled()).thenReturn(true);
        when(googleMapsClient.geocodeWard(ward + ", Thành phố Hồ Chí Minh, Việt Nam"))
                .thenReturn(Optional.of(new GoogleMapsClient.Location(latitude, longitude, ward, "id-" + ward)));
        var request = shippingCheckoutBody();
        request.put("ward", ward);
        request.put("deliveryAddress", "123 Đường Mẫu, " + ward + ", Thành phố Hồ Chí Minh");
        request.put("deliveryLatitude", latitude);
        request.put("deliveryLongitude", longitude);
        var quoteRequest = request.deepCopy().put("totalWeightGram", 600);
        Resp quoteResponse = call("POST", "/api/v1/orders/calculate-shipping-fee", quoteRequest.toString(), customerToken);
        assertThat(quoteResponse.status()).as(quoteResponse.body()).isEqualTo(200);
        JsonNode quote = result(quoteResponse);
        assertThat(quote.path("shippingFee").decimalValue()).isEqualByComparingTo(BigDecimal.valueOf(expectedFee));
        assertThat(quote.path("method").asText()).isEqualTo("estimate");

        request.put("shippingFee", 0);
        assertQuoteChanged(call("POST", "/api/v1/orders/checkout", request.toString(), customerToken));
        request.put("shippingFee", quote.path("shippingFee").decimalValue());
        Resp checkout = call("POST", "/api/v1/orders/checkout", request.toString(), customerToken);
        assertThat(checkout.status()).as(checkout.body()).isEqualTo(201);
        JsonNode order = result(checkout);
        assertThat(order.path("shippingFee").decimalValue()).isEqualByComparingTo(BigDecimal.valueOf(expectedFee));
        assertThat(order.path("totalAmount").decimalValue())
                .isEqualByComparingTo(order.path("subTotal").decimalValue().add(BigDecimal.valueOf(expectedFee)));
    }

    @Test
    void noPinWardEstimateQuotedInTheCartIsTheFeeCheckoutCharges() throws Exception {
        String ward = "Phường Rạch Dừa";
        when(googleMapsClient.enabled()).thenReturn(true);
        when(googleMapsClient.geocodeWard(ward + ", Thành phố Hồ Chí Minh, Việt Nam"))
                .thenReturn(Optional.of(new GoogleMapsClient.Location(10.385, 107.115, ward, "id-rach-dua")));
        when(googleMapsClient.distance(anyDouble(), anyDouble(), anyDouble(), anyDouble())).thenReturn(107.3);
        var request = shippingCheckoutBody();
        request.put("ward", ward);
        request.put("deliveryAddress", "12 Đường Mẫu, " + ward + ", Thành phố Hồ Chí Minh");
        JsonNode quote = result(call("POST", "/api/v1/orders/calculate-shipping-fee",
                request.deepCopy().put("totalWeightGram", 600).toString(), customerToken));
        assertThat(quote.path("shippingFee").decimalValue()).isEqualByComparingTo("150000");
        assertThat(quote.path("method").asText()).isEqualTo("ward-estimate");
        assertThat(quote.path("distanceKm").asDouble()).isEqualTo(107.3);

        // A later route answer must not move the fee between the cart quote and placeOrder.
        when(googleMapsClient.distance(anyDouble(), anyDouble(), anyDouble(), anyDouble())).thenReturn(4.0);
        request.put("shippingFee", 25000);
        assertQuoteChanged(call("POST", "/api/v1/orders/checkout", request.toString(), customerToken));
        request.put("shippingFee", quote.path("shippingFee").decimalValue());
        Resp checkout = call("POST", "/api/v1/orders/checkout", request.toString(), customerToken);
        assertThat(checkout.status()).as(checkout.body()).isEqualTo(201);
        assertThat(result(checkout).path("shippingFee").decimalValue()).isEqualByComparingTo("150000");
        verify(googleMapsClient, times(1)).geocodeWard(ward + ", Thành phố Hồ Chí Minh, Việt Nam");
        verify(googleMapsClient, times(1)).distance(anyDouble(), anyDouble(), anyDouble(), anyDouble());
    }

    @Test
    void unlocatableHoChiMinhWardCannotChargeLessThanFlatRate() throws Exception {
        var request = shippingCheckoutBody();
        request.put("ward", "Xã Củ Chi");
        request.put("deliveryAddress", "123 Đường Mẫu, Xã Củ Chi, Thành phố Hồ Chí Minh");
        request.put("deliveryLatitude", 10.8070354);
        request.put("deliveryLongitude", 106.6287031);
        var quoteRequest = request.deepCopy().put("totalWeightGram", 600);
        JsonNode quote = result(call("POST", "/api/v1/orders/calculate-shipping-fee", quoteRequest.toString(), customerToken));
        assertThat(quote.path("shippingFee").decimalValue()).isEqualByComparingTo("25000");
        assertThat(quote.path("method").asText()).isEqualTo("flat");

        request.put("shippingFee", 15000);
        assertQuoteChanged(call("POST", "/api/v1/orders/checkout", request.toString(), customerToken));
        request.put("shippingFee", 25000);
        Resp checkout = call("POST", "/api/v1/orders/checkout", request.toString(), customerToken);
        assertThat(checkout.status()).as(checkout.body()).isEqualTo(201);
        assertThat(result(checkout).path("shippingFee").decimalValue()).isEqualByComparingTo("25000");
    }

    @ParameterizedTest
    @CsvSource({
            "Tỉnh Thái Nguyên, Xã Văn Lang, Xã Văn Lăng",
            "Thành phố Hải Phòng, Xã Cẩm Giang, Xã Cẩm Giàng",
            "Tỉnh Quảng Ngãi, Xã Sơn Hà, Xã Sơn Hạ",
            "Tỉnh Quảng Ngãi, Xã Ba Tơ, Xã Ba Tô",
            "Thành phố Đồng Nai, Xã Lộc Thạnh, Xã Lộc Thành",
            "Thành phố Hồ Chí Minh, Xã Thanh An, Xã Thạnh An",
            "Tỉnh Tây Ninh, Xã Tân Thành, Xã Tân Thạnh",
            "Tỉnh Đồng Tháp, Xã Tân Thành, Xã Tân Thạnh"
    })
    void checkoutDistinguishesWardsThatDifferOnlyByVietnameseAccents(String province, String ward, String otherWard) {
        var request = shippingCheckoutBody();
        request.put("province", province);
        request.put("ward", ward);
        request.put("deliveryAddress", "123 Đường Mẫu, " + otherWard + ", " + province);
        assertInvalidArea(call("POST", "/api/v1/orders/checkout", request.toString(), customerToken), "deliveryAddress");
        request.put("ward", otherWard);
        assertThat(call("POST", "/api/v1/orders/checkout", request.toString(), customerToken).status()).isEqualTo(201);
    }

    @Test
    void aPinFarFromTheDeliveryAreaCannotLowerTheProvinceFee() throws Exception {
        var request = shippingCheckoutBody();
        request.put("province", "Tỉnh Cà Mau");
        request.put("ward", "Phường Bạc Liêu");
        request.put("deliveryAddress", "123 Đường Mẫu, Phường Bạc Liêu, Tỉnh Cà Mau");
        request.put("deliveryLatitude", 10.8070354);
        request.put("deliveryLongitude", 106.6287031);
        var quoteRequest = request.deepCopy();
        quoteRequest.put("totalWeightGram", 600);
        JsonNode quote = result(call("POST", "/api/v1/orders/calculate-shipping-fee", quoteRequest.toString(), customerToken));
        assertThat(quote.path("baseFee").decimalValue()).isEqualByComparingTo("35000");
        assertThat(quote.path("method").asText()).isEqualTo("flat");
        assertThat(quote.path("estimatedDays").asText()).isEqualTo("3 - 5 ngày");

        request.put("shippingFee", 15000);
        assertQuoteChanged(call("POST", "/api/v1/orders/checkout", request.toString(), customerToken));
        request.put("shippingFee", quote.path("shippingFee").decimalValue());
        Resp checkout = call("POST", "/api/v1/orders/checkout", request.toString(), customerToken);
        assertThat(checkout.status()).as(checkout.body()).isEqualTo(201);
        assertThat(result(checkout).path("shippingFee").decimalValue()).isEqualByComparingTo("35000");
        assertThat(result(checkout).path("shippingMethod").asText()).isEqualTo("flat");
    }

    @Test
    void customerCanClearASavedPinWithoutChangingTheAddress() throws Exception {
        String profile = "/api/v1/users/customers/" + customerId;
        JsonNode saved = result(call("PATCH", profile, """
                {"deliveryLatitude":10.8,"deliveryLongitude":106.6}
                """, customerToken));
        assertThat(saved.path("deliveryLatitude").asDouble()).isEqualTo(10.8);
        String address = saved.path("address").asText();

        JsonNode cleared = result(call("PATCH", profile, """
                {"clearDeliveryLocation":true}
                """, customerToken));
        assertThat(cleared.path("address").asText()).isEqualTo(address);
        assertThat(cleared.path("deliveryLatitude").isNumber()).isFalse();
        assertThat(cleared.path("deliveryLongitude").isNumber()).isFalse();
    }

    @Test
    void membershipPriceUsesSaleThenTierThenVoucherThenPointsAndFreezesTheOrder() throws Exception {
        jdbc.update("update khach_hang set sales_history_complete = true where ma_kh = ?", customerId);
        Long historical = jdbc.queryForObject(
                "insert into don_hang(ma_kh,ma_don,trang_thai,tong_tien) values (?,?,'COMPLETED',2000000) returning ma_don_hang",
                Long.class, customerId, "TIER-HISTORY-" + suffix);
        jdbc.update("""
                insert into hoa_don(ma_don_hang,ngay_lap,tong_tien_thuc_tra,trang_thai,payment_method_code)
                values (?,now(),2000000,'PAID','CASH')
                """, historical);
        Long saleId = jdbc.queryForObject("""
                insert into sale_campaign(slug,name_vi,name_en,starts_at,ends_at)
                values (?,'Tier sale','Tier sale',now()-interval '1 hour',now()+interval '1 hour') returning id
                """, Long.class, "tier-" + suffix);
        jdbc.update("insert into sale_campaign_item(campaign_id,product_id,percent_off) values (?,?,20)", saleId, productAId);

        Long policyId = jdbc.queryForObject("select max(policy_id) from loyalty_policy where status='ENABLED'", Long.class);
        boolean newPolicy = policyId == null;
        if (newPolicy) {
            policyId = jdbc.queryForObject("insert into loyalty_policy(status) values ('ENABLED') returning policy_id", Long.class);
            jdbc.update("insert into loyalty_policy_version(policy_id,version,earn_currency_per_point,redeem_currency_per_point) values (?,1,10000,1000)", policyId);
        }
        BigDecimal pointRate = jdbc.queryForObject("""
                select v.redeem_currency_per_point from loyalty_policy p join loyalty_policy_version v
                on v.policy_id=p.policy_id and v.version=p.current_version where p.policy_id=?
                """, BigDecimal.class, policyId);
        long tierId = jdbc.queryForObject("select ma_hang from hang_thanh_vien where ten_hang='Bạc' and not da_xoa", Long.class);

        try {
            var shippingBody = shippingCheckoutBody();
            JsonNode lowShipping = result(call("POST", "/api/v1/orders/calculate-shipping-fee", shippingBody.toString(), customerToken));
            assertThat(lowShipping.path("shippingFee").decimalValue()).isEqualByComparingTo("25000");
            ((com.fasterxml.jackson.databind.node.ArrayNode) shippingBody.get("selectedSkuIds")).add(skuBId);
            // 310,000 gross qualifies only if the threshold is incorrectly checked before the tier discount.
            jdbc.update("update san_pham set gia_ban=150000 where ma_sp=?", productBId);
            try {
                JsonNode afterTierBelowThreshold = result(call("POST", "/api/v1/orders/calculate-shipping-fee",
                        shippingBody.toString(), customerToken));
                assertThat(afterTierBelowThreshold.path("shippingFee").decimalValue()).isEqualByComparingTo("25000");
            } finally {
                jdbc.update("update san_pham set gia_ban=250000 where ma_sp=?", productBId);
            }
            JsonNode free = result(call("POST", "/api/v1/orders/calculate-shipping-fee", shippingBody.toString(), customerToken));
            assertThat(free.path("baseFee").decimalValue()).isEqualByComparingTo("25000");
            assertThat(free.path("shippingFee").decimalValue()).isZero();
            assertThat(free.path("shippingDiscount").decimalValue()).isEqualByComparingTo("25000");
            assertThat(free.path("tierShippingDiscount").decimalValue()).isEqualByComparingTo("25000");

            String code = "TIERS" + suffix.toUpperCase(java.util.Locale.ROOT);
            String start = LocalDateTime.now(ZoneId.of("Asia/Ho_Chi_Minh")).minusHours(1).toString();
            String end = LocalDateTime.now(ZoneId.of("Asia/Ho_Chi_Minh")).plusHours(1).toString();
            Resp promo = call("POST", "/api/v1/khuyen-mai", """
                    {"tenCtkm":"Tier %s","loaiGiam":"PHAN_TRAM","giaTriGiam":10,
                     "ngayBatDau":"%s","ngayKetThuc":"%s","maSpApDung":[],"rules":{"minimumSubtotal":400000,"excludeSaleItems":false}}
                    """.formatted(suffix, start, end), adminToken);
            long campaignId = result(promo).path("maKm").asLong();
            assertThat(call("PUT", "/api/v1/khuyen-mai/" + campaignId, "{\"phienBan\":0,\"trangThai\":\"HOAT_DONG\"}", adminToken).status()).isEqualTo(200);
            assertThat(call("POST", "/api/v1/khuyen-mai/" + campaignId + "/codes",
                    "{\"maCode\":\"" + code + "\",\"soLuongPhatHanh\":5}", adminToken).status()).isEqualTo(201);
            String quoteBody = "{\"voucherCode\":\"" + code + "\",\"selectedSkuIds\":[" + skuAId + "," + skuBId + "],\"redeemedPoints\":1}";
            Resp belowMinimum = call("POST", "/api/v1/cart/quote", quoteBody, customerToken);
            assertThat(belowMinimum.status()).isEqualTo(400);
            assertThat(json(belowMinimum).path("code").asInt()).isEqualTo(4106);
            assertThat(call("PUT", "/api/v1/khuyen-mai/" + campaignId,
                    "{\"phienBan\":1,\"rules\":{\"minimumSubtotal\":389500,\"excludeSaleItems\":false}}", adminToken).status()).isEqualTo(200);

            JsonNode quote = result(call("POST", "/api/v1/cart/quote", quoteBody, customerToken));
            assertThat(quote.path("tierName").asText()).isEqualTo("Bạc");
            assertThat(quote.path("subTotal").decimalValue()).isEqualByComparingTo("410000");
            assertThat(quote.path("tierDiscount").decimalValue()).isEqualByComparingTo("20500");
            assertThat(findBySku(quote.path("items"), skuAId).path("tierDiscountAmount").decimalValue()).isEqualByComparingTo("8000");
            assertThat(quote.path("voucherDiscount").decimalValue()).isEqualByComparingTo("38950");
            assertThat(quote.path("pointsDiscount").decimalValue()).isEqualByComparingTo(pointRate);
            BigDecimal due = new BigDecimal("350550").subtract(pointRate);
            assertThat(quote.path("merchandiseAmountDue").decimalValue()).isEqualByComparingTo(due);

            var checkout = shippingBody.deepCopy();
            checkout.put("paymentMethod", "COD").put("shippingFee", 0).put("voucherCode", code)
                    .put("redeemedPoints", 1).put("checkoutKey", "tier-" + suffix)
                    .put("expectedMerchandiseAmountDue", due)
                    .put("quoteFingerprint", quote.path("quoteFingerprint").asText());
            JsonNode order = result(call("POST", "/api/v1/orders/checkout", checkout.toString(), customerToken));
            long orderId = order.path("orderId").asLong();
            assertThat(order.path("totalAmount").decimalValue()).isEqualByComparingTo(due);

            String phone = jdbc.queryForObject("select sdt from khach_hang where ma_kh=?", String.class, customerId);
            JsonNode posDraft = result(call("POST", "/api/v1/orders/pos/draft", """
                    {"items":[{"skuId":%d,"quantity":1}],"customerPhone":"%s","requestKey":"%s"}
                    """.formatted(skuAId, phone, UUID.randomUUID()), adminToken));
            assertThat(posDraft.path("tierDiscountPercent").decimalValue()).isEqualByComparingTo("5");
            assertThat(posDraft.path("totalAmount").decimalValue()).isEqualByComparingTo("76000");

            long version = jdbc.queryForObject("select phien_ban_doanh_so from hang_thanh_vien where ma_hang=?", Long.class, tierId);
            String tierPath = "/api/v1/thanh-vien/chinh-sach/hang/" + tierId;
            String edit = """
                    {"version":%d,"minimumCumulativePaidSales":2000000,"discountPercent":12,"freeShippingThreshold":null}
                    """.formatted(version);
            Resp change = call("PUT", tierPath, edit, adminToken);
            assertThat(change.status()).isEqualTo(200);
            assertThat(result(change).path("freeShippingThreshold").isNull()).isTrue();
            assertThat(call("PUT", tierPath, edit, adminToken).status()).isEqualTo(409);
            JsonNode detail = result(call("GET", "/api/v1/orders/" + orderId, null, customerToken));
            assertThat(detail.path("tierDiscountPercent").decimalValue()).isEqualByComparingTo("5");
            assertThat(detail.path("tierShippingDiscount").decimalValue()).isEqualByComparingTo("25000");
            assertThat(findBySku(detail.path("items"), skuAId).path("tierDiscountAmount").decimalValue()).isEqualByComparingTo("8000");
            JsonNode calculated = result(call("POST", "/api/v1/payments/calculate", "{\"orderId\":" + orderId + "}", customerToken));
            assertThat(calculated.path("tierDiscount").decimalValue()).isEqualByComparingTo("20500");
            assertThat(calculated.path("finalAmount").decimalValue()).isEqualByComparingTo(due);

            long draftId = posDraft.path("orderId").asLong();
            JsonNode posQuote = result(call("POST", "/api/v1/orders/pos/" + draftId + "/quote", "{}", adminToken));
            assertThat(posQuote.path("tierDiscount").decimalValue()).isEqualByComparingTo("4000");
            assertThat(posQuote.path("tierFreeShipping").asBoolean()).isFalse();
            JsonNode posCalculation = result(call("POST", "/api/v1/payments/calculate",
                    "{\"orderId\":" + draftId + "}", adminToken));
            assertThat(posCalculation.path("finalAmount").decimalValue()).isEqualByComparingTo("76000");
            JsonNode invoice = result(call("POST", "/api/v1/payments/process", """
                    {"orderId":%d,"paymentMethodCode":"CASH","amountPaid":76000,"intent":"POS","quoteFingerprint":"%s"}
                    """.formatted(draftId, posQuote.path("quoteFingerprint").asText()), adminToken));
            assertThat(invoice.path("totalActualPaid").decimalValue()).isEqualByComparingTo("76000");
            assertThat(invoice.path("tierDiscount").decimalValue()).isEqualByComparingTo("4000");
        } finally {
            jdbc.update("update hang_thanh_vien set discount_percent=5,free_shipping_threshold=299000 where ma_hang=?", tierId);
            if (newPolicy) jdbc.update("update loyalty_policy set status='DISABLED' where policy_id=?", policyId);
        }
    }

    @Test
    void freeShippingOnlyTierWholeCartAndCombinedFreeShipVoucher() throws Exception {
        assertThat(call("DELETE", "/api/v1/cart/items/" + skuOosId, null, customerToken).status()).isEqualTo(200);
        jdbc.update("update khach_hang set sales_history_complete = true where ma_kh = ?", customerId);
        Long historical = jdbc.queryForObject(
                "insert into don_hang(ma_kh,ma_don,trang_thai,tong_tien) values (?,?,'COMPLETED',2000000) returning ma_don_hang",
                Long.class, customerId, "FS-ONLY-" + suffix);
        jdbc.update("""
                insert into hoa_don(ma_don_hang,ngay_lap,tong_tien_thuc_tra,trang_thai,payment_method_code)
                values (?,now(),2000000,'PAID','CASH')
                """, historical);
        long tierId = jdbc.queryForObject("select ma_hang from hang_thanh_vien where ten_hang='Bạc' and not da_xoa", Long.class);
        long version = jdbc.queryForObject("select phien_ban_doanh_so from hang_thanh_vien where ma_hang=?", Long.class, tierId);
        String tierPath = "/api/v1/thanh-vien/chinh-sach/hang/" + tierId;
        try {
            JsonNode updated = result(call("PUT", tierPath, """
                    {"version":%d,"minimumCumulativePaidSales":2000000,"discountPercent":0,"freeShippingThreshold":100000}
                    """.formatted(version), adminToken));
            assertThat(updated.path("discountPercent").decimalValue()).isZero();
            assertThat(updated.path("freeShippingThreshold").decimalValue()).isEqualByComparingTo("100000");

            JsonNode wholeQuote = result(call("POST", "/api/v1/cart/quote", "{}", customerToken));
            assertThat(wholeQuote.path("tierName").asText()).isEqualTo("Bạc");
            assertThat(wholeQuote.path("tierDiscountPercent").decimalValue()).isZero();
            assertThat(wholeQuote.path("tierDiscount").decimalValue()).isZero();
            assertThat(wholeQuote.path("tierFreeShipping").asBoolean()).isTrue();

            // Whole-cart shipping quote without selectedSkuIds (even with quantity sent) evaluates tier free shipping.
            JsonNode wholeShip = result(call("POST", "/api/v1/orders/calculate-shipping-fee", """
                    {"province":"Thành phố Hồ Chí Minh","ward":"Phường Bến Thành","totalWeightGram":600,"quantity":2}
                    """, customerToken));
            assertThat(wholeShip.path("baseFee").decimalValue()).isEqualByComparingTo("25000");
            assertThat(wholeShip.path("shippingFee").decimalValue()).isZero();
            assertThat(wholeShip.path("shippingDiscount").decimalValue()).isEqualByComparingTo("25000");
            assertThat(wholeShip.path("tierShippingDiscount").decimalValue()).isEqualByComparingTo("25000");
            assertThat(wholeShip.path("tierName").asText()).isEqualTo("Bạc");
            assertThat(wholeShip.path("tierDiscountPercent").decimalValue()).isZero();

            String start = LocalDateTime.now(ZoneId.of("Asia/Ho_Chi_Minh")).minusHours(1).toString();
            String end = LocalDateTime.now(ZoneId.of("Asia/Ho_Chi_Minh")).plusHours(1).toString();
            Resp promo = call("POST", "/api/v1/khuyen-mai", """
                    {"tenCtkm":"FreeShip %s","loaiGiam":"FREE_SHIP","giaTriGiam":1,
                     "ngayBatDau":"%s","ngayKetThuc":"%s"}
                    """.formatted(suffix, start, end), adminToken);
            long campaignId = result(promo).path("maKm").asLong();
            assertThat(call("PUT", "/api/v1/khuyen-mai/" + campaignId, "{\"phienBan\":0,\"trangThai\":\"HOAT_DONG\"}", adminToken).status()).isEqualTo(200);
            String freeCode = "FSBOTH" + suffix.toUpperCase(java.util.Locale.ROOT);
            assertThat(call("POST", "/api/v1/khuyen-mai/" + campaignId + "/codes",
                    "{\"maCode\":\"" + freeCode + "\",\"soLuongPhatHanh\":5}", adminToken).status()).isEqualTo(201);

            JsonNode combinedShip = result(call("POST", "/api/v1/orders/calculate-shipping-fee", """
                    {"province":"Thành phố Hồ Chí Minh","ward":"Phường Bến Thành","voucherCode":"%s","selectedSkuIds":[%d,%d]}
                    """.formatted(freeCode, skuAId, skuBId), customerToken));
            assertThat(combinedShip.path("baseFee").decimalValue()).isEqualByComparingTo("25000");
            assertThat(combinedShip.path("shippingFee").decimalValue()).isZero();
            assertThat(combinedShip.path("shippingDiscount").decimalValue()).isEqualByComparingTo("25000");
            assertThat(combinedShip.path("tierShippingDiscount").decimalValue()).isEqualByComparingTo("25000");
            assertThat(combinedShip.path("tierName").asText()).isEqualTo("Bạc");

            long version2 = updated.path("version").asLong();
            JsonNode zeroThreshold = result(call("PUT", tierPath, """
                    {"version":%d,"minimumCumulativePaidSales":2000000,"discountPercent":0,"freeShippingThreshold":0}
                    """.formatted(version2), adminToken));
            assertThat(zeroThreshold.path("freeShippingThreshold").decimalValue()).isZero();

            JsonNode skuAShip = result(call("POST", "/api/v1/orders/calculate-shipping-fee",
                    shippingCheckoutBody().toString(), customerToken));
            assertThat(skuAShip.path("shippingFee").decimalValue()).isZero();
            assertThat(skuAShip.path("tierShippingDiscount").decimalValue()).isEqualByComparingTo("25000");

            var checkout = shippingCheckoutBody();
            checkout.put("paymentMethod", "COD").put("shippingFee", 0).put("checkoutKey", "fs-only-" + suffix);
            JsonNode order = result(call("POST", "/api/v1/orders/checkout", checkout.toString(), customerToken));
            assertThat(order.path("tierName").asText()).isEqualTo("Bạc");
            assertThat(order.path("tierDiscountPercent").decimalValue()).isZero();
            assertThat(order.path("tierDiscount").decimalValue()).isZero();
            assertThat(order.path("tierShippingDiscount").decimalValue()).isEqualByComparingTo("25000");
            assertThat(order.path("shippingFee").decimalValue()).isZero();
        } finally {
            jdbc.update("update hang_thanh_vien set discount_percent=5,free_shipping_threshold=299000 where ma_hang=?", tierId);
        }
    }

    @Test
    void salesTierUpdateRejectsInvalidDiscountAndThresholdAndAcceptsZeroThreshold() throws Exception {
        long tierId = jdbc.queryForObject("select ma_hang from hang_thanh_vien where ten_hang='Bạc' and not da_xoa", Long.class);
        long version = jdbc.queryForObject("select phien_ban_doanh_so from hang_thanh_vien where ma_hang=?", Long.class, tierId);
        String tierPath = "/api/v1/thanh-vien/chinh-sach/hang/" + tierId;
        try {
            for (String invalidBody : List.of(
                    "{\"version\":" + version + ",\"minimumCumulativePaidSales\":2000000,\"discountPercent\":100.01,\"freeShippingThreshold\":299000}",
                    "{\"version\":" + version + ",\"minimumCumulativePaidSales\":2000000,\"discountPercent\":-0.01,\"freeShippingThreshold\":299000}",
                    "{\"version\":" + version + ",\"minimumCumulativePaidSales\":2000000,\"discountPercent\":5.125,\"freeShippingThreshold\":299000}",
                    "{\"version\":" + version + ",\"minimumCumulativePaidSales\":2000000,\"discountPercent\":5,\"freeShippingThreshold\":-1}"
            )) {
                assertThat(call("PUT", tierPath, invalidBody, adminToken).status()).as(invalidBody).isEqualTo(400);
            }

            JsonNode zero = result(call("PUT", tierPath, """
                    {"version":%d,"minimumCumulativePaidSales":2000000,"discountPercent":5,"freeShippingThreshold":0}
                    """.formatted(version), adminToken));
            assertThat(zero.path("freeShippingThreshold").decimalValue()).isZero();
        } finally {
            jdbc.update("update hang_thanh_vien set discount_percent=5,free_shipping_threshold=299000 where ma_hang=?", tierId);
        }
    }

    @Test
    void demoCustomerCanQuoteDemoItemsAndShippingButCannotCheckout() throws Exception {
        Role customerRole = roleRepository.findByName(RoleType.CUSTOMER).orElseThrow();
        Account demoAcc = accountRepository.saveAndFlush(Account.builder()
                .username("demo-cust-" + suffix).password("not-used-in-this-test")
                .email("demo-cust-" + suffix + "@example.invalid").role(customerRole)
                .status(AccountStatus.ACTIVE).isDemo(true).isDeleted(false).build());
        customerRepository.saveAndFlush(Customer.builder().firstName("Demo").lastName("Guest")
                .phoneNumber("09" + String.format("%08d", Math.floorMod(System.nanoTime() + 19, 100_000_000L)))
                .address("123 Nguyen Trai, HCM").accumulatePoint(0).account(demoAcc).isDeleted(false).build());
        String demoToken = jwtProvider.generateToken(demoAcc.getUsername(), "CUSTOMER", demoAcc.getId());

        JsonNode quote = result(call("POST", "/api/v1/cart/quote",
                "{\"demoItems\":[{\"skuId\":" + skuAId + ",\"quantity\":2}]}", demoToken));
        assertThat(quote.path("subTotal").decimalValue()).isEqualByComparingTo("200000");
        assertThat(quote.path("tierName").isNull()).isTrue();
        assertThat(quote.path("tierDiscount").decimalValue()).isZero();
        assertThat(quote.path("tierFreeShipping").asBoolean()).isFalse();

        JsonNode ship = result(call("POST", "/api/v1/orders/calculate-shipping-fee", """
                {"province":"Thành phố Hồ Chí Minh","ward":"Phường Bến Thành","demoItems":[{"skuId":%d,"quantity":2}]}
                """.formatted(skuAId), demoToken));
        assertThat(ship.path("shippingFee").decimalValue()).isEqualByComparingTo("25000");
        assertThat(ship.path("tierShippingDiscount").decimalValue()).isZero();

        JsonNode estimate = result(call("POST", "/api/v1/orders/calculate-shipping-fee", """
                {"province":"Thành phố Hồ Chí Minh","ward":"Phường Bến Thành","quantity":1,"estimateOnly":true}
                """, demoToken));
        assertThat(estimate.path("shippingFee").decimalValue()).isEqualByComparingTo("25000");

        Resp checkout = call("POST", "/api/v1/orders/checkout",
                checkoutJson(List.of(skuAId), quote.path("quoteFingerprint").asText(),
                        quote.path("merchandiseAmountDue").decimalValue(), "demo-" + suffix, null),
                demoToken);
        assertThat(checkout.status()).isEqualTo(403);
        assertThat(json(checkout).path("errorCode").asText()).isEqualTo("DEMO_READ_ONLY");
    }

    private ObjectNode shippingCheckoutBody() {
        var request = mapper.createObjectNode();
        request.put("deliveryAddress", "123 Nguyễn Trãi, Phường Bến Thành, Thành phố Hồ Chí Minh");
        request.put("province", "Thành phố Hồ Chí Minh");
        request.put("ward", "Phường Bến Thành");
        request.putArray("selectedSkuIds").add(skuAId);
        return request;
    }

    private void assertQuoteChanged(Resp response) {
        assertThat(response.status()).as(response.body()).isEqualTo(409);
        assertThat(json(response).path("code").asInt()).isEqualTo(4107);
    }

    private void assertInvalidArea(Resp response, String field) {
        assertThat(response.status()).as(response.body()).isEqualTo(400);
        JsonNode error = json(response);
        assertThat(error.path("success").asBoolean()).isFalse();
        assertThat(error.path("code").asInt()).isEqualTo(4111);
        assertThat(error.path("errorCode").asText()).isEqualTo("INVALID_SHIPPING_ADDRESS");
        assertThat(error.path("errors").get(0).path("field").asText()).isEqualTo(field);
    }

    private JsonNode findBySku(JsonNode items, long skuId) {
        for (JsonNode item : items) {
            if (item.get("skuId").asLong() == skuId) return item;
        }
        return null;
    }

    private String checkoutJson(List<Long> selectedSkuIds, String fp, BigDecimal due, String key, String voucherCode) {
        StringBuilder sb = new StringBuilder("{");
        sb.append("\"deliveryAddress\":\"123 Nguyễn Trãi, Phường Bến Thành, Thành phố Hồ Chí Minh\",");
        sb.append("\"province\":\"Thành phố Hồ Chí Minh\",\"ward\":\"Phường Bến Thành\",");
        sb.append("\"receiverName\":\"Sel Buyer\",");
        sb.append("\"receiverPhone\":\"0900000001\",");
        sb.append("\"paymentMethod\":\"COD\",");
        sb.append("\"shippingFee\":25000,");
        sb.append("\"checkoutKey\":\"").append(key).append("\"");
        if (fp != null && due != null) {
            sb.append(",\"quoteFingerprint\":\"").append(fp).append("\",\"expectedMerchandiseAmountDue\":").append(due);
        }
        if (voucherCode != null) {
            sb.append(",\"voucherCode\":\"").append(voucherCode).append("\"");
        }
        if (selectedSkuIds != null) {
            sb.append(",\"selectedSkuIds\":").append(selectedSkuIds);
        }
        sb.append("}");
        return sb.toString();
    }

    private record Resp(int status, String body) {
        boolean is2xx() { return status >= 200 && status < 300; }
    }

    private Resp call(String method, String path, String body, String token) {
        try {
            HttpRequest.Builder req = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                    .timeout(Duration.ofSeconds(15))
                    .header("Content-Type", "application/json");
            if (token != null) req.header("Authorization", "Bearer " + token);
            req.method(method, body == null ? HttpRequest.BodyPublishers.noBody()
                    : HttpRequest.BodyPublishers.ofString(body));
            HttpResponse<String> resp = http.send(req.build(), HttpResponse.BodyHandlers.ofString());
            return new Resp(resp.statusCode(), resp.body());
        } catch (Exception e) {
            throw new IllegalStateException("HTTP test call failed: " + method + " " + path, e);
        }
    }

    private JsonNode result(Resp response) throws Exception {
        assertThat(response.is2xx()).as("status=%s body=%s", response.status(), response.body()).isTrue();
        return json(response).get("result");
    }

    private JsonNode json(Resp response) {
        try { return mapper.readTree(response.body()); }
        catch (Exception e) { throw new IllegalStateException("Invalid JSON response: " + response.body(), e); }
    }
}
