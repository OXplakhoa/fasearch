package com.springboot.fasearch.modules.khuyenmai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Set;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.data.domain.PageRequest;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import com.springboot.fasearch.common.enums.AccountStatus;
import com.springboot.fasearch.common.enums.OrderStatus;
import com.springboot.fasearch.common.enums.RoleType;
import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.auth.entity.Account;
import com.springboot.fasearch.modules.auth.repository.AccountRepository;
import com.springboot.fasearch.modules.auth.repository.RoleRepository;
import com.springboot.fasearch.modules.khuyenmai.dto.request.CampaignUpdateRequest;
import com.springboot.fasearch.modules.khuyenmai.dto.request.CodeCreateRequest;
import com.springboot.fasearch.modules.khuyenmai.dto.request.CodeStatusReq;
import com.springboot.fasearch.modules.khuyenmai.dto.request.VoucherRules;
import com.springboot.fasearch.modules.khuyenmai.dto.response.CartQuoteResponse;
import com.springboot.fasearch.modules.khuyenmai.dto.response.CodeResponse;
import com.springboot.fasearch.modules.khuyenmai.entity.KhuyenMai;
import com.springboot.fasearch.modules.khuyenmai.entity.MaGiamGia;
import com.springboot.fasearch.modules.khuyenmai.repository.KhuyenMaiRepository;
import com.springboot.fasearch.modules.khuyenmai.repository.MaGiamGiaRepository;
import com.springboot.fasearch.modules.khuyenmai.repository.VoucherUsageRepository;
import com.springboot.fasearch.modules.khuyenmai.service.interfaces.CheckoutBenefitService;
import com.springboot.fasearch.modules.khuyenmai.service.interfaces.KhuyenMaiService;
import com.springboot.fasearch.modules.order.entity.CartItem;
import com.springboot.fasearch.modules.order.entity.Order;
import com.springboot.fasearch.modules.order.entity.OrderDetail;
import com.springboot.fasearch.modules.order.entity.OrderDetailId;
import com.springboot.fasearch.modules.order.repository.OrderRepository;
import com.springboot.fasearch.modules.product.entity.Category;
import com.springboot.fasearch.modules.product.entity.Product;
import com.springboot.fasearch.modules.product.entity.ProductVariant;
import com.springboot.fasearch.modules.product.repository.CategoryRepository;
import com.springboot.fasearch.modules.product.repository.ProductRepository;
import com.springboot.fasearch.modules.product.repository.ProductVariantRepository;
import com.springboot.fasearch.modules.sale.entity.SaleCampaign;
import com.springboot.fasearch.modules.sale.entity.SaleCampaignItem;
import com.springboot.fasearch.modules.sale.repository.SaleCampaignItemRepository;
import com.springboot.fasearch.modules.sale.repository.SaleCampaignRepository;
import com.springboot.fasearch.modules.user.entity.Customer;
import com.springboot.fasearch.modules.user.repository.UserRepository;

/**
 * Voucher lifecycle rules (Batch 7): per-code control, structured terms, per-customer cap, sale exclusion.
 * Needs the isolated PostgreSQL database (same variables as the other promotion integration tests).
 */
@SpringBootTest
class PromotionLifecycleIntegrationTest {
    @DynamicPropertySource
    static void datasource(DynamicPropertyRegistry registry) {
        String database = System.getenv("PROMOTION_TEST_DB_NAME");
        if (database == null || database.isBlank()) {
            throw new IllegalStateException("Set PROMOTION_TEST_DB_NAME to the isolated test database before running PostgreSQL tests");
        }
        registry.add("spring.datasource.url", () -> "jdbc:postgresql://"
                + env("PROMOTION_TEST_DB_HOST", "127.0.0.1") + ":"
                + env("PROMOTION_TEST_DB_PORT", "55440") + "/" + database);
        registry.add("spring.datasource.username", () -> env("PROMOTION_TEST_DB_USER", "fasearch"));
        registry.add("spring.datasource.password", () -> env("PROMOTION_TEST_DB_PASSWORD", ""));
        registry.add("spring.datasource.hikari.maximum-pool-size", () -> "4");
    }

    private static String env(String key, String fallback) {
        String value = System.getenv(key);
        return value == null || value.isBlank() ? fallback : value;
    }

    @Autowired private CheckoutBenefitService benefits;
    @Autowired private KhuyenMaiService promotions;
    @Autowired private KhuyenMaiRepository campaignRepository;
    @Autowired private MaGiamGiaRepository codeRepository;
    @Autowired private VoucherUsageRepository usageRepository;
    @Autowired private OrderRepository orderRepository;
    @Autowired private CategoryRepository categoryRepository;
    @Autowired private ProductRepository productRepository;
    @Autowired private ProductVariantRepository variantRepository;
    @Autowired private SaleCampaignRepository saleCampaigns;
    @Autowired private SaleCampaignItemRepository saleItems;
    @Autowired private AccountRepository accountRepository;
    @Autowired private RoleRepository roleRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private PlatformTransactionManager transactionManager;
    @Autowired private org.springframework.jdbc.core.JdbcTemplate jdbc;

    private final BigDecimal price = new BigDecimal("100.00");

    @Test
    void disablingOneCodeStopsOnlyThatCodeAndKeepsExistingHolds() {
        Fixture f = fixture("PHAN_TRAM", "10.00", null, null, null, false);
        MaGiamGia sibling = addCode(f.campaign(), f.suffix() + "B", 5);
        Customer customer = customer();
        CartQuoteResponse quote = quote(f, f.code(), customer, 1);
        Order held = hold(f, f.code(), customer, quote);

        CodeResponse disabled = promotions.setCodeStatus(f.campaign().getId(), f.voucher().getId(),
                new CodeStatusReq(CodeStatusReq.Status.DISABLED, CodeStatusReq.Reason.MISUSE, 0L));
        assertThat(disabled.getTrangThai()).isEqualTo("DISABLED");
        assertThat(disabled.getRevision()).isEqualTo(1L);

        assertThat(code(() -> quote(f, f.code(), customer, 1))).isEqualTo(ErrorCode.VOUCHER_PAUSED);
        assertThat(quote(f, sibling.getCode(), customer, 1).getVoucherDiscount()).isEqualByComparingTo("10.00");
        assertThat(codeRepository.findById(sibling.getId()).orElseThrow().getStatus()).isEqualTo("ACTIVE");

        // The hold taken before the code was disabled keeps its snapshot and settles normally.
        new TransactionTemplate(transactionManager).executeWithoutResult(s -> benefits.consume(held.getId()));
        MaGiamGia after = codeRepository.findById(f.voucher().getId()).orElseThrow();
        assertThat(after.getUsed()).isEqualTo(1);
        assertThat(after.getHeld()).isZero();
        assertThat(usageRepository.findById(held.getId()).orElseThrow().getStatus()).isEqualTo("CONSUMED");

        // A checkout that was prepared from the old quote is refused as a changed quote.
        assertThat(code(() -> hold(f, f.code(), customer, quote))).isEqualTo(ErrorCode.QUOTE_CHANGED);

        // Stale revision is rejected; re-enabling restores the code with a new revision and quote token.
        assertThatThrownBy(() -> promotions.setCodeStatus(f.campaign().getId(), f.voucher().getId(),
                new CodeStatusReq(CodeStatusReq.Status.ACTIVE, CodeStatusReq.Reason.RESOLVED, 0L)))
                .isInstanceOf(AppException.class).extracting(e -> ((AppException) e).getErrorCode())
                .isEqualTo(ErrorCode.DATA_CONFLICT);
        promotions.setCodeStatus(f.campaign().getId(), f.voucher().getId(),
                new CodeStatusReq(CodeStatusReq.Status.ACTIVE, CodeStatusReq.Reason.RESOLVED, 1L));
        CartQuoteResponse again = quote(f, f.code(), customer, 1);
        assertThat(again.getVoucherDiscount()).isEqualByComparingTo("10.00");
        assertThat(again.getQuoteFingerprint()).isNotEqualTo(quote.getQuoteFingerprint());
    }

    @Test
    void codeFromAnotherCampaignCannotBeChangedThroughThisCampaign() {
        Fixture f = fixture("PHAN_TRAM", "10.00", null, null, null, false);
        Fixture other = fixture("PHAN_TRAM", "10.00", null, null, null, false);
        assertThat(code(() -> promotions.setCodeStatus(f.campaign().getId(), other.voucher().getId(),
                new CodeStatusReq(CodeStatusReq.Status.DISABLED, CodeStatusReq.Reason.MISUSE, 0L))))
                .isEqualTo(ErrorCode.RESOURCE_NOT_FOUND);
        assertThat(codeRepository.findById(other.voucher().getId()).orElseThrow().getStatus()).isEqualTo("ACTIVE");
    }

    @Test
    void pausingCampaignBlocksNewUseButKeepsExistingHold() {
        Fixture f = fixture("PHAN_TRAM", "10.00", null, null, null, false);
        Customer customer = customer();
        Order held = hold(f, f.code(), customer, quote(f, f.code(), customer, 1));
        CampaignUpdateRequest pause = new CampaignUpdateRequest();
        pause.setPhienBan(0L);
        pause.setTrangThai("TAM_DUNG");
        promotions.update(f.campaign().getId(), pause);
        assertThat(code(() -> quote(f, f.code(), customer, 1))).isEqualTo(ErrorCode.VOUCHER_PAUSED);
        new TransactionTemplate(transactionManager).executeWithoutResult(s -> benefits.consume(held.getId()));
        assertThat(usageRepository.findById(held.getId()).orElseThrow().getStatus()).isEqualTo("CONSUMED");
    }

    @Test
    void minimumSubtotalAndMaximumDiscountApplyIdenticallyInQuoteAndPrepare() {
        Fixture f = fixture("PHAN_TRAM", "50.00", "150.00", "30.00", null, false);
        Customer customer = customer();
        assertThat(code(() -> quote(f, f.code(), customer, 1))).isEqualTo(ErrorCode.VOUCHER_NOT_APPLICABLE);
        CartQuoteResponse two = quote(f, f.code(), customer, 2);
        // 50% of 200 is 100, capped at 30.
        assertThat(two.getVoucherDiscount()).isEqualByComparingTo("30.00");
        assertThat(two.getMerchandiseAmountDue()).isEqualByComparingTo("170.00");

        // Checkout enforces the same terms: one unit fails as a changed quote, two units hold with the capped amount.
        assertThat(code(() -> prepare(f, f.code(), customer, 1, two))).isEqualTo(ErrorCode.QUOTE_CHANGED);
        var application = prepare(f, f.code(), customer, 2, two);
        assertThat(application.discount()).isEqualByComparingTo("30.00");
    }

    @Test
    void minimumIsMeasuredOnEligibleMerchandiseAfterSalePrice() {
        Fixture f = fixture("SO_TIEN", "10.00", "100.00", null, null, false);
        sale(f.variant().getProduct().getId(), 50);
        Customer customer = customer();
        // Sale price 50 x 1 = 50 < 100 although the regular price alone would qualify.
        assertThat(code(() -> quote(f, f.code(), customer, 1))).isEqualTo(ErrorCode.VOUCHER_NOT_APPLICABLE);
        assertThat(quote(f, f.code(), customer, 2).getVoucherDiscount()).isEqualByComparingTo("10.00");
    }

    @Test
    void customerCapCountsHeldAndConsumedUsesAcrossCodesOfTheCampaign() {
        Fixture f = fixture("PHAN_TRAM", "10.00", null, null, 1, false);
        MaGiamGia sibling = addCode(f.campaign(), f.suffix() + "B", 5);
        Customer first = customer();
        Customer second = customer();
        Order held = hold(f, f.code(), first, quote(f, f.code(), first, 1));

        // Same customer, other code of the same campaign: blocked while the first use is held.
        assertThat(code(() -> quote(f, sibling.getCode(), first, 1))).isEqualTo(ErrorCode.VOUCHER_EXHAUSTED);
        assertThat(code(() -> hold(f, sibling.getCode(), first, null))).isEqualTo(ErrorCode.VOUCHER_EXHAUSTED);
        // Another customer and the other code are unaffected.
        assertThat(quote(f, sibling.getCode(), second, 1).getVoucherDiscount()).isEqualByComparingTo("10.00");
        // Guests cannot use a capped campaign (the cap cannot be attributed).
        assertThat(code(() -> quote(f, f.code(), null, 1))).isEqualTo(ErrorCode.VOUCHER_NOT_APPLICABLE);

        // Consumed counts too.
        new TransactionTemplate(transactionManager).executeWithoutResult(s -> benefits.consume(held.getId()));
        assertThat(code(() -> quote(f, sibling.getCode(), first, 1))).isEqualTo(ErrorCode.VOUCHER_EXHAUSTED);

        // A released hold frees the allowance.
        Order released = hold(f, sibling.getCode(), second, quote(f, sibling.getCode(), second, 1));
        assertThat(code(() -> quote(f, f.code(), second, 1))).isEqualTo(ErrorCode.VOUCHER_EXHAUSTED);
        new TransactionTemplate(transactionManager).executeWithoutResult(s -> benefits.release(released.getId()));
        assertThat(quote(f, f.code(), second, 1).getVoucherDiscount()).isEqualByComparingTo("10.00");
    }

    @Test
    void saleExclusionIsLineLevelAndSharedByOnlineAndPos() {
        Fixture f = fixture("PHAN_TRAM", "10.00", null, null, null, true);
        ProductVariant regular = extraVariant(f.variant().getProduct().getCategory(), "REG");
        // Scope is open for this campaign so both products are eligible by scope.
        campaignRepository.findById(f.campaign().getId()).ifPresent(c -> { c.setProductScope(new java.util.HashSet<>()); campaignRepository.saveAndFlush(c); });
        SaleCampaignItem saleItem = sale(f.variant().getProduct().getId(), 50);
        Customer customer = customer();

        List<CartItem> cart = List.of(CartItem.builder().variant(f.variant()).quantity(1).build(),
                CartItem.builder().variant(regular).quantity(1).build());
        CartQuoteResponse online = benefits.quote(cart, customer.getId(), f.code(), 0);
        // Only the regular-price line (100) is discounted: 10% = 10.00; the sale line (50) is excluded.
        assertThat(online.getVoucherDiscount()).isEqualByComparingTo("10.00");

        OrderDetail saleLine = OrderDetail.builder().id(new OrderDetailId(null, f.variant().getId())).variant(f.variant())
                .quantity(1).unitPrice(new BigDecimal("50.00")).saleItemId(saleItem.getId()).build();
        OrderDetail regularLine = OrderDetail.builder().id(new OrderDetailId(null, regular.getId())).variant(regular)
                .quantity(1).unitPrice(price).build();
        CartQuoteResponse pos = benefits.quoteOrder(List.of(saleLine, regularLine), null, customer.getId(), f.code(), 0);
        assertThat(pos.getVoucherDiscount()).isEqualByComparingTo(online.getVoucherDiscount());
        assertThat(pos.getQuoteFingerprint()).isEqualTo(online.getQuoteFingerprint());
        var prepared = new TransactionTemplate(transactionManager).execute(s ->
                benefits.preparePosPayment(List.of(saleLine, regularLine), customer.getId(), f.code(), 0, pos.getQuoteFingerprint()));
        assertThat(prepared.discount()).isEqualByComparingTo("10.00");

        // Only sale lines: nothing eligible.
        assertThat(code(() -> benefits.quote(List.of(cart.get(0)), customer.getId(), f.code(), 0)))
                .isEqualTo(ErrorCode.VOUCHER_NOT_APPLICABLE);
        assertThat(code(() -> benefits.quoteOrder(List.of(saleLine), null, customer.getId(), f.code(), 0)))
                .isEqualTo(ErrorCode.VOUCHER_NOT_APPLICABLE);
    }

    @Test
    void posPaymentEnforcesTheSameCapAndTermsAsOnlineCheckout() {
        Fixture f = fixture("PHAN_TRAM", "50.00", "150.00", "30.00", 1, false);
        Customer customer = customer();
        OrderDetail one = OrderDetail.builder().id(new OrderDetailId(null, f.variant().getId())).variant(f.variant())
                .quantity(1).unitPrice(price).build();
        OrderDetail two = OrderDetail.builder().id(new OrderDetailId(null, f.variant().getId())).variant(f.variant())
                .quantity(2).unitPrice(price).build();
        CartQuoteResponse quote = benefits.quoteOrder(List.of(two), null, customer.getId(), f.code(), 0);
        assertThat(quote.getVoucherDiscount()).isEqualByComparingTo("30.00");
        assertThat(code(() -> benefits.quoteOrder(List.of(one), null, customer.getId(), f.code(), 0)))
                .isEqualTo(ErrorCode.VOUCHER_NOT_APPLICABLE);
        assertThat(code(() -> new TransactionTemplate(transactionManager).execute(s ->
                benefits.preparePosPayment(List.of(one), customer.getId(), f.code(), 0, quote.getQuoteFingerprint()))))
                .isEqualTo(ErrorCode.QUOTE_CHANGED);

        Order order = newOrder(customer);
        new TransactionTemplate(transactionManager).executeWithoutResult(s -> {
            var application = benefits.preparePosPayment(List.of(two), customer.getId(), f.code(), 0, quote.getQuoteFingerprint());
            benefits.recordHold(order.getId(), application);
        });
        // The one allowed use is held: a second POS prepare for the same customer is refused.
        assertThat(code(() -> new TransactionTemplate(transactionManager).execute(s ->
                benefits.preparePosPayment(List.of(two), customer.getId(), f.code(), 0, quote.getQuoteFingerprint()))))
                .isEqualTo(ErrorCode.VOUCHER_EXHAUSTED);
    }

    @Test
    void ruleChangesDoNotAlterAnExistingHoldAndRejectInvalidRules() {
        Fixture f = fixture("PHAN_TRAM", "10.00", null, null, null, false);
        Customer customer = customer();
        Order held = hold(f, f.code(), customer, quote(f, f.code(), customer, 1));
        BigDecimal heldDiscount = usageRepository.findById(held.getId()).orElseThrow().getDiscount();
        CampaignUpdateRequest tighten = new CampaignUpdateRequest();
        tighten.setPhienBan(0L);
        tighten.setRules(new VoucherRules(new BigDecimal("500.00"), new BigDecimal("1.00"), 5, true));
        promotions.update(f.campaign().getId(), tighten);
        new TransactionTemplate(transactionManager).executeWithoutResult(s -> benefits.consume(held.getId()));
        assertThat(usageRepository.findById(held.getId()).orElseThrow().getDiscount()).isEqualByComparingTo(heldDiscount);
        assertThat(code(() -> quote(f, f.code(), customer, 1))).isEqualTo(ErrorCode.VOUCHER_NOT_APPLICABLE);

        CampaignUpdateRequest invalid = new CampaignUpdateRequest();
        invalid.setPhienBan(1L);
        invalid.setLoaiGiam("FREE_SHIP");
        invalid.setGiaTriGiam(BigDecimal.ONE);
        invalid.setRules(new VoucherRules(null, new BigDecimal("5.00"), null, false));
        assertThat(code(() -> promotions.update(f.campaign().getId(), invalid))).isEqualTo(ErrorCode.INVALID_REQUEST);
    }

    @Test
    void codePagingAndSearchAreScopedToTheCampaign() {
        Fixture f = fixture("PHAN_TRAM", "10.00", null, null, null, false);
        addCode(f.campaign(), f.suffix() + "ZED", 1);
        var all = promotions.listCodes(f.campaign().getId(), null, PageRequest.of(0, 20));
        assertThat(all.getTotalElements()).isEqualTo(2);
        var found = promotions.listCodes(f.campaign().getId(), "zed", PageRequest.of(0, 20));
        assertThat(found.getContent()).hasSize(1);
        assertThat(found.getContent().get(0).getMaCode()).endsWith("ZED");
        assertThat(promotions.createCode(f.campaign().getId(), codeRequest(f.suffix() + "NEW")).getTrangThai()).isEqualTo("ACTIVE");
    }

    @Test
    void voucherAndSaleConfigurationEditsAreRecordedInTheActivityLog() {
        Fixture f = fixture("PHAN_TRAM", "10.00", null, null, null, false);
        promotions.setCodeStatus(f.campaign().getId(), f.voucher().getId(),
                new CodeStatusReq(CodeStatusReq.Status.DISABLED, CodeStatusReq.Reason.POLICY_CHANGE, 0L));
        String voucherChanges = jdbc.queryForObject("select changes::text from activity_log where object_type = 'VOUCHER'"
                + " and object_id = ? and action = 'STATUS_CHANGE' order by id desc limit 1", String.class,
                Long.toString(f.voucher().getId()));
        assertThat(voucherChanges).contains("status_reason").contains("POLICY_CHANGE").contains("DISABLED");

        CampaignUpdateRequest rules = new CampaignUpdateRequest();
        rules.setPhienBan(0L);
        rules.setRules(new VoucherRules(new BigDecimal("200.00"), null, 2, true));
        promotions.update(f.campaign().getId(), rules);
        String promoChanges = jdbc.queryForObject("select changes::text from activity_log where object_type = 'PROMOTION'"
                + " and object_id = ? order by id desc limit 1", String.class, Long.toString(f.campaign().getId()));
        assertThat(promoChanges).contains("minimum_subtotal").contains("customer_use_limit").contains("exclude_sale_items");

        SaleCampaignItem item = sale(f.variant().getProduct().getId(), 70);
        jdbc.update("update sale_campaign_item set quota = 5 where id = ?", item.getId());
        jdbc.update("update sale_campaign set active = false, archived = true where id = ?", item.getCampaign().getId());
        assertThat(jdbc.queryForObject("select changes::text from activity_log where object_type = 'SALE_ITEM'"
                + " and object_id = ? order by id desc limit 1", String.class, Long.toString(item.getCampaign().getId())))
                .contains("quota");
        assertThat(jdbc.queryForObject("select changes::text from activity_log where object_type = 'SALE_CAMPAIGN'"
                + " and object_id = ? order by id desc limit 1", String.class, Long.toString(item.getCampaign().getId())))
                .contains("archived").contains("active");
    }

    // ---- helpers ----

    private record Fixture(String suffix, ProductVariant variant, KhuyenMai campaign, MaGiamGia voucher, String code) {}

    private Fixture fixture(String type, String value, String minimum, String maximum, Integer customerLimit, boolean excludeSale) {
        String suffix = Long.toString(System.nanoTime(), 36).toUpperCase(java.util.Locale.ROOT);
        Category category = categoryRepository.save(Category.builder().categoryName("Life category " + suffix).isDeleted(false).build());
        Product product = productRepository.save(Product.builder().productName("Life item " + suffix)
                .category(category).price(price).build());
        ProductVariant variant = variantRepository.save(ProductVariant.builder().product(product)
                .color("Blue").size("M").barcode("LIFE-" + suffix).isDeleted(false).build());
        LocalDateTime now = LocalDateTime.now();
        KhuyenMai campaign = campaignRepository.saveAndFlush(KhuyenMai.builder().name("Life " + suffix)
                .discountType(type).discountValue(new BigDecimal(value))
                .startAt(now.minusHours(1)).endAt(now.plusHours(1)).status("HOAT_DONG")
                .minimumSubtotal(minimum == null ? null : new BigDecimal(minimum))
                .maximumDiscount(maximum == null ? null : new BigDecimal(maximum))
                .customerUseLimit(customerLimit).excludeSaleItems(excludeSale)
                .version(0L).productScope(Set.of(product.getId())).build());
        MaGiamGia voucher = addCode(campaign, "L" + suffix, 20);
        return new Fixture(suffix, variant, campaign, voucher, voucher.getCode());
    }

    private MaGiamGia addCode(KhuyenMai campaign, String code, int issued) {
        return codeRepository.saveAndFlush(MaGiamGia.builder().campaignId(campaign.getId()).code(code)
                .issued(issued).used(0).held(0).status("ACTIVE").deleted(false).build());
    }

    private static CodeCreateRequest codeRequest(String code) {
        CodeCreateRequest request = new CodeCreateRequest();
        request.setMaCode(code);
        request.setSoLuongPhatHanh(3);
        return request;
    }

    private ProductVariant extraVariant(Category category, String label) {
        String suffix = Long.toString(System.nanoTime(), 36);
        Product product = productRepository.save(Product.builder().productName("Life extra " + suffix)
                .category(category).price(price).build());
        return variantRepository.save(ProductVariant.builder().product(product).color("Red").size("L")
                .barcode("LIFE-" + label + "-" + suffix).isDeleted(false).build());
    }

    private SaleCampaignItem sale(Long productId, int salePrice) {
        SaleCampaign sale = new SaleCampaign();
        String suffix = Long.toString(System.nanoTime(), 36);
        sale.setSlug("life-" + suffix);
        sale.setNameVi("Life " + suffix);
        sale.setNameEn("Life " + suffix);
        sale.setStartsAt(Instant.now().minusSeconds(3600));
        sale.setEndsAt(Instant.now().plusSeconds(3600));
        sale = saleCampaigns.saveAndFlush(sale);
        SaleCampaignItem item = new SaleCampaignItem();
        item.setCampaign(sale);
        item.setProductId(productId);
        item.setSalePrice(new BigDecimal(salePrice));
        item.setSortOrder(1);
        return saleItems.saveAndFlush(item);
    }

    private Customer customer() {
        String suffix = Long.toString(System.nanoTime(), 36);
        Account account = accountRepository.saveAndFlush(Account.builder().username("life-" + suffix)
                .password("not-used-in-test").email("life-" + suffix + "@example.invalid")
                .role(roleRepository.findByName(RoleType.CUSTOMER).orElseThrow())
                .status(AccountStatus.ACTIVE).isDeleted(false).build());
        return userRepository.saveAndFlush(Customer.builder().firstName("Life").lastName("Probe")
                .phoneNumber("08" + String.format("%08d", Math.floorMod(System.nanoTime(), 100_000_000L)))
                .address("Synthetic test address").accumulatePoint(0).heldPoints(0)
                .salesHistoryComplete(true).account(account).isDeleted(false).build());
    }

    private CartQuoteResponse quote(Fixture f, String code, Customer customer, int quantity) {
        return benefits.quote(List.of(CartItem.builder().variant(f.variant()).quantity(quantity).build()),
                customer == null ? null : customer.getId(), code, 0);
    }

    private CheckoutBenefitService.Application prepare(Fixture f, String code, Customer customer, int quantity,
            CartQuoteResponse quote) {
        OrderDetail line = OrderDetail.builder().id(new OrderDetailId(null, f.variant().getId())).variant(f.variant())
                .quantity(quantity).unitPrice(price).build();
        return new TransactionTemplate(transactionManager).execute(s -> benefits.prepareCheckout(List.of(line),
                customer.getId(), code, 0, quote.getQuoteFingerprint(), quote.getMerchandiseAmountDue()));
    }

    private Order hold(Fixture f, String code, Customer customer, CartQuoteResponse quote) {
        Order order = newOrder(customer);
        CartQuoteResponse token = quote == null ? quote(f, code, customer, 1) : quote;
        new TransactionTemplate(transactionManager).executeWithoutResult(s ->
                benefits.recordHold(order.getId(), prepare(f, code, customer, 1, token)));
        return order;
    }

    private Order newOrder(Customer customer) {
        return orderRepository.saveAndFlush(Order.builder().orderCode("LIFE-" + Long.toString(System.nanoTime(), 36))
                .customer(customer).status(OrderStatus.PENDING).shippingFee(BigDecimal.ZERO)
                .discountAmount(BigDecimal.ZERO).totalAmount(price).isDeleted(false).build());
    }

    private ErrorCode code(Runnable action) {
        try {
            action.run();
            return null;
        } catch (AppException e) {
            return e.getErrorCode();
        }
    }
}
