package com.springboot.fasearch.modules.catalog;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.io.ByteArrayInputStream;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;

import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.modules.catalog.dto.request.ProductAttributesUpdateReq;
import com.springboot.fasearch.modules.catalog.dto.request.SizeAdviceReq;
import com.springboot.fasearch.modules.catalog.dto.request.SizeChartUpsertReq;
import com.springboot.fasearch.modules.catalog.dto.request.TranslationUpdateReq;
import com.springboot.fasearch.modules.catalog.provider.AttributeEnrichmentProvider.AttributeSuggestion;
import com.springboot.fasearch.modules.catalog.provider.ProductTranslationProvider.TranslationSuggestion;
import com.springboot.fasearch.modules.catalog.service.CatalogAiOutboxService;
import com.springboot.fasearch.modules.catalog.service.CatalogTaxonomyService;
import com.springboot.fasearch.modules.catalog.service.ProductAttributeService;
import com.springboot.fasearch.modules.catalog.service.ProductTranslationService;
import com.springboot.fasearch.modules.catalog.service.SizeChartService;

@SpringBootTest
@AutoConfigureMockMvc
class CatalogEnrichmentIntegrationTest {

    @Autowired JdbcTemplate db;
    @Autowired MockMvc mvc;
    @Autowired ProductAttributeService attributes;
    @Autowired ProductTranslationService translations;
    @Autowired SizeChartService sizeCharts;
    @Autowired CatalogAiOutboxService outbox;
    @Autowired CatalogTaxonomyService taxonomy;
    @Autowired com.springboot.fasearch.modules.product.repository.ProductRepository productRepository;

    private long categoryId;
    private long brandId;

    @BeforeEach
    void fixtures() {
        String key = UUID.randomUUID().toString().substring(0, 8);
        categoryId = db.queryForObject("insert into danh_muc(ten_danh_muc) values (?) returning ma_danh_muc",
                Long.class, "Enrich " + key);
        brandId = db.queryForObject("insert into thuong_hieu(ten_thuong_hieu, slug) values (?, ?) returning ma_thuong_hieu",
                Long.class, "Brand" + key, "brand-" + key);
    }

    private long product(String name, int stock) {
        long id = db.queryForObject(
                "insert into san_pham(ten_sp,gia_ban,trang_thai,ma_danh_muc,ma_thuong_hieu,mo_ta) values (?,100000,'ACTIVE',?,?,?) returning ma_sp",
                Long.class, name, categoryId, brandId, "Mô tả " + name);
        long sku = db.queryForObject("insert into bien_the_sp(ma_sp,mau_sac,kich_co,ma_vach) values (?,'Đen','M',?) returning ma_sku",
                Long.class, id, "ENR" + UUID.randomUUID().toString().replace("-", "").substring(0, 12).replaceAll("[0-9]", "X"));
        db.update("insert into ton_kho(ma_sku,so_luong_vat_ly,so_luong_tam_giu,so_luong_kha_dung) values (?,?,0,?)", sku, stock, stock);
        return id;
    }

    private static AttributeSuggestion ai(String... values) {
        return new AttributeSuggestion(List.of(values), new BigDecimal("0.9"));
    }

    private static ProductAttributesUpdateReq manual(String attr, String... values) {
        return new ProductAttributesUpdateReq(List.of(new ProductAttributesUpdateReq.AttributeSelectionReq(attr, List.of(values))));
    }

    private int attrCount(long productId, String attr, String source) {
        return db.queryForObject("select count(*) from product_attributes where ma_sp=? and attribute_code=? and source=?",
                Integer.class, productId, attr, source);
    }

    @Test
    void taxonomyIsSeededAndValuesOutsideItAreRejected() {
        long p = product("Áo thun taxonomy", 3);
        assertThat(taxonomy.getTaxonomy().getAttributes()).extracting("code")
                .contains("garment_type", "color", "pattern", "fit", "material", "neckline", "sleeve", "style");

        assertThrows(AppException.class, () -> attributes.saveManualAttributes(p, manual("color", "chartreuse"), null));
        assertThrows(AppException.class, () -> attributes.saveManualAttributes(p, manual("flavour", "sweet"), null));
        assertThrows(AppException.class, () -> attributes.saveManualAttributes(p, manual("fit", "slim", "regular"), null));

        var summary = attributes.applyAiSuggestions(p, Map.of(
                "color", ai("black", "chartreuse"),
                "flavour", ai("sweet")));
        assertThat(summary.rejectedCount()).isEqualTo(2);
        assertThat(attrCount(p, "color", "AI")).isEqualTo(1);
        assertThat(db.queryForObject("select count(*) from product_attributes where ma_sp=? and attribute_code='flavour'",
                Integer.class, p)).isZero();
    }

    @Test
    void manualEditsAlwaysWinOverLaterAiRuns() {
        long p = product("Áo manual wins", 3);
        attributes.applyAiSuggestions(p, Map.of("fit", ai("slim"), "pattern", ai("solid")));
        assertThat(attrCount(p, "fit", "AI")).isEqualTo(1);

        attributes.saveManualAttributes(p, manual("fit", "oversize"), null);
        var again = attributes.applyAiSuggestions(p, Map.of("fit", ai("regular"), "pattern", ai("striped")));
        assertThat(again.skippedManualCount()).isEqualTo(1);
        assertThat(db.queryForObject("select value_code from product_attributes where ma_sp=? and attribute_code='fit'",
                String.class, p)).isEqualTo("oversize");
        assertThat(db.queryForObject("select value_code from product_attributes where ma_sp=? and attribute_code='pattern'",
                String.class, p)).isEqualTo("striped");

        // Clearing a value by hand is also a manual decision.
        attributes.saveManualAttributes(p, manual("pattern"), null);
        attributes.applyAiSuggestions(p, Map.of("pattern", ai("plaid")));
        assertThat(db.queryForObject("select count(*) from product_attributes where ma_sp=? and attribute_code='pattern'",
                Integer.class, p)).isZero();
    }

    @Test
    void acceptTurnsAiValuesIntoManualOnes() {
        long p = product("Áo accept", 3);
        attributes.applyAiSuggestions(p, Map.of("fit", ai("slim"), "material", ai("cotton", "denim")));
        attributes.acceptAttribute(p, "fit", null);
        assertThat(attrCount(p, "fit", "MANUAL")).isEqualTo(1);
        attributes.acceptAll(p, null);
        assertThat(attrCount(p, "material", "MANUAL")).isEqualTo(2);
        assertThat(attrCount(p, "material", "AI")).isZero();
    }

    @Test
    void jsonlImportAppliesGoodRowsAndRejectsBadOnes() {
        long p = product("Áo jsonl", 3);
        String jsonl = String.join("\n",
                "{\"product_id\": " + p + ", \"attributes\": {\"color\": {\"values\": [\"black\"], \"confidence\": 0.8}, \"fit\": \"oversize\"}}",
                "{\"product_id\": " + p + ", \"attribute\": \"style\", \"value\": [\"streetwear\"], \"confidence\": 0.7}",
                "not json at all",
                "{\"attributes\": {\"color\": \"black\"}}",
                "{\"product_id\": " + p + ", \"attributes\": {\"color\": \"chartreuse\"}}",
                "");
        var res = attributes.importJsonl(new ByteArrayInputStream(jsonl.getBytes(StandardCharsets.UTF_8)));
        assertThat(res.getProcessedLines()).isEqualTo(5);
        assertThat(res.getAppliedAttributes()).isEqualTo(3);
        assertThat(res.getUpdatedProducts()).isEqualTo(1);
        assertThat(res.getRejectedRows()).isEqualTo(3);
        assertThat(res.getErrors()).isNotEmpty();
        assertThat(attrCount(p, "style", "AI")).isEqualTo(1);
        assertThat(db.queryForObject("select confidence from product_attributes where ma_sp=? and attribute_code='color'",
                BigDecimal.class, p)).isEqualByComparingTo("0.8");
    }

    @Test
    void facetsListOnlyValuesOfInStockProducts() {
        long inStock = product("Áo còn hàng", 5);
        long soldOut = product("Áo hết hàng", 0);
        attributes.applyAiSuggestions(inStock, Map.of("pattern", ai("floral"), "color", ai("black")));
        attributes.applyAiSuggestions(soldOut, Map.of("pattern", ai("plaid"), "color", ai("black")));

        var facets = attributes.getInStockFacets(categoryId, null, null, "en");
        var pattern = facets.stream().filter(f -> f.getAttributeCode().equals("pattern")).findFirst().orElseThrow();
        assertThat(pattern.getValues()).extracting("valueCode").containsExactly("floral");
        var color = facets.stream().filter(f -> f.getAttributeCode().equals("color")).findFirst().orElseThrow();
        assertThat(color.getValues()).hasSize(1);
        assertThat(color.getValues().get(0).getCount()).isEqualTo(1L);
        assertThat(color.getValues().get(0).getValueLabel()).isEqualTo("Black");
    }

    @Test
    void listingFiltersByAttributeAndDetailCarriesSpecList() throws Exception {
        long black = product("Áo lọc đen", 4);
        long white = product("Áo lọc trắng", 4);
        attributes.applyAiSuggestions(black, Map.of("color", ai("black")));
        attributes.applyAiSuggestions(white, Map.of("color", ai("white")));

        mvc.perform(get("/api/v1/products").param("categoryId", String.valueOf(categoryId)).param("attr", "color:black"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.result.content.length()").value(1))
                .andExpect(jsonPath("$.result.content[0].id").value(black));
        mvc.perform(get("/api/v1/products").param("categoryId", String.valueOf(categoryId))
                        .param("attr", "color:black").param("attr", "color:white"))
                .andExpect(jsonPath("$.result.content.length()").value(2));
        mvc.perform(get("/api/v1/products").param("categoryId", String.valueOf(categoryId)).param("attr", "color:black").param("attr", "fit:slim"))
                .andExpect(jsonPath("$.result.content.length()").value(0));

        mvc.perform(get("/api/v1/products/{id}", black).param("lang", "en"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.result.attributes[0].attributeCode").value("color"))
                .andExpect(jsonPath("$.result.attributes[0].valueLabel").value("Black"))
                .andExpect(jsonPath("$.result.hasSizeChart").value(false));
    }

    @Test
    void lockedTranslationIsFlaggedOnSourceChangeAndUnlockedOnesAreRequeued() {
        long p = product("Áo dịch", 2);
        translations.onProductSourceChanged(p);
        assertThat(db.queryForObject("select status from catalog_ai_jobs where ma_sp=? and job_type='TRANSLATE_PRODUCT'",
                String.class, p)).isEqualTo("PENDING");

        translations.applyAiTranslations(p, Map.of("en", new TranslationSuggestion("Translated tee", "Soft"),
                "ja", new TranslationSuggestion("翻訳Tシャツ", "柔らかい")));
        translations.updateTranslation(p, "en", TranslationUpdateReq.builder().productName("Hand tee").build(), null);
        db.update("update catalog_ai_jobs set status='READY' where ma_sp=?", p);

        db.update("update san_pham set ten_sp='Áo dịch đã đổi' where ma_sp=?", p);
        translations.onProductSourceChanged(p);

        var res = translations.getAdminTranslations(p);
        assertThat(res.getEn().isLocked()).isTrue();
        assertThat(res.getEn().isNeedsReview()).isTrue();
        assertThat(res.getJa().isNeedsReview()).isFalse();
        assertThat(db.queryForObject("select status from catalog_ai_jobs where ma_sp=? and job_type='TRANSLATE_PRODUCT'",
                String.class, p)).isEqualTo("PENDING");

        // A regeneration never overwrites the locked language but refreshes the unlocked one.
        translations.applyAiTranslations(p, Map.of("en", new TranslationSuggestion("AI overwrite", null),
                "ja", new TranslationSuggestion("新しい名前", null)));
        var after = translations.getAdminTranslations(p);
        assertThat(after.getEn().getProductName()).isEqualTo("Hand tee");
        assertThat(after.getJa().getProductName()).isEqualTo("新しい名前");
    }

    @Test
    void storefrontFallsBackToVietnameseWhenNoTranslation() throws Exception {
        long p = product("Áo fallback", 2);
        assertThat(translations.resolveLocalized(productRepository.findById(p).orElseThrow(), "en").productName()).isEqualTo("Áo fallback");
        translations.updateTranslation(p, "en", TranslationUpdateReq.builder().productName("Fallback tee").description("Desc").build(), null);

        mvc.perform(get("/api/v1/products/{id}", p).param("lang", "en"))
                .andExpect(jsonPath("$.result.productName").value("Fallback tee"))
                .andExpect(jsonPath("$.result.description").value("Desc"));
        mvc.perform(get("/api/v1/products/{id}", p).param("lang", "ja"))
                .andExpect(jsonPath("$.result.productName").value("Áo fallback"));
        mvc.perform(get("/api/v1/products/{id}", p).cookie(new jakarta.servlet.http.Cookie("fa-lang", "en")))
                .andExpect(jsonPath("$.result.productName").value("Fallback tee"));
        mvc.perform(get("/api/v1/products/{id}", p))
                .andExpect(jsonPath("$.result.productName").value("Áo fallback"));
        mvc.perform(get("/api/v1/products").param("categoryId", String.valueOf(categoryId)).param("lang", "en"))
                .andExpect(jsonPath("$.result.content[0].productName").value("Fallback tee"));
        // Staff screens keep reading the Vietnamese source.
        mvc.perform(get("/api/v1/products/{id}", p).param("lang", "en")
                        .with(user("staff").authorities(new SimpleGrantedAuthority("ROLE_STAFF"), new SimpleGrantedAuthority("PERM_PRODUCT_VIEW"))))
                .andExpect(jsonPath("$.result.productName").value("Áo fallback"));
    }

    @Test
    void sizeAdviceOnlyExistsWhenAChartDoes() throws Exception {
        long p = product("Áo size", 2);
        var none = sizeCharts.adviseSize(p, SizeAdviceReq.builder().heightCm(new BigDecimal("170")).weightKg(new BigDecimal("65")).build());
        assertThat(none.isHasChart()).isFalse();
        assertThat(none.getSuggestedSize()).isNull();
        assertThat(sizeCharts.getForProduct(p)).isEmpty();
        mvc.perform(post("/api/v1/products/{id}/size-advice", p).contentType("application/json")
                        .content("{\"heightCm\":170,\"weightKg\":65}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.result.hasChart").value(false))
                .andExpect(jsonPath("$.result.suggestedSize").doesNotExist());

        sizeCharts.create(SizeChartUpsertReq.builder().brandId(brandId).categoryId(categoryId).title("Bảng size")
                .rows(List.of(
                        row("S", "86", "70"), row("M", "92", "76"), row("L", "98", "82"), row("XL", "106", "90")))
                .build());
        assertThat(sizeCharts.getForProduct(p)).isPresent();
        var advice = sizeCharts.adviseSize(p, SizeAdviceReq.builder().heightCm(new BigDecimal("172"))
                .weightKg(new BigDecimal("66")).chestCm(new BigDecimal("98")).build());
        assertThat(advice.isHasChart()).isTrue();
        assertThat(advice.getSuggestedSize()).isEqualTo("L");
        mvc.perform(get("/api/v1/products/{id}/size-chart", p)).andExpect(status().isOk())
                .andExpect(jsonPath("$.result.rows.length()").value(4));
        mvc.perform(get("/api/v1/products/{id}", p)).andExpect(jsonPath("$.result.hasSizeChart").value(true));
    }

    private static SizeChartUpsertReq.SizeChartRowReq row(String label, String chest, String waist) {
        return SizeChartUpsertReq.SizeChartRowReq.builder().sizeLabel(label)
                .chestCm(new BigDecimal(chest)).waistCm(new BigDecimal(waist)).build();
    }

    @Test
    void aiJobsStayPendingWithoutGeminiKeyAndNeverBreakProductSave() throws Exception {
        long p = product("Áo outbox", 2);
        outbox.enqueueEnrichment(p);
        translations.enqueueForProduct(p);
        outbox.processPendingBatch();
        assertThat(db.queryForList("select status from catalog_ai_jobs where ma_sp=?", String.class, p))
                .hasSize(2).containsOnly("PENDING");
        assertThat(db.queryForObject("select last_error from catalog_ai_jobs where ma_sp=? and job_type='ENRICH_ATTRIBUTES'",
                String.class, p)).contains("GEMINI_API_KEY");
    }

    @Test
    void adminEndpointsRequireProductPermissions() throws Exception {
        long p = product("Áo authz", 2);
        var viewer = user("viewer").authorities(new SimpleGrantedAuthority("ROLE_STAFF"), new SimpleGrantedAuthority("PERM_PRODUCT_VIEW"));
        var editor = user("editor").authorities(new SimpleGrantedAuthority("ROLE_STAFF"), new SimpleGrantedAuthority("PERM_PRODUCT_VIEW"),
                new SimpleGrantedAuthority("PERM_PRODUCT_EDIT"));
        var reviewer = user("reviewer").authorities(new SimpleGrantedAuthority("ROLE_STAFF"), new SimpleGrantedAuthority("PERM_PRODUCT_VIEW"),
                new SimpleGrantedAuthority("PERM_CATALOG_ENRICH_REVIEW"));
        var translator = user("translator").authorities(new SimpleGrantedAuthority("ROLE_STAFF"), new SimpleGrantedAuthority("PERM_PRODUCT_VIEW"),
                new SimpleGrantedAuthority("PERM_TRANSLATION_EDIT"));
        var customer = user("customer").authorities(new SimpleGrantedAuthority("ROLE_CUSTOMER"));
        String body = "{\"attributes\":[{\"attributeCode\":\"fit\",\"valueCodes\":[\"slim\"]}]}";

        mvc.perform(get("/api/v1/admin/catalog/products/{id}/attributes", p).with(viewer)).andExpect(status().isOk());
        mvc.perform(get("/api/v1/admin/catalog/products/{id}/attributes", p).with(customer)).andExpect(status().isForbidden());
        mvc.perform(put("/api/v1/admin/catalog/products/{id}/attributes", p).with(viewer)
                .contentType("application/json").content(body)).andExpect(status().isForbidden());
        mvc.perform(put("/api/v1/admin/catalog/products/{id}/attributes", p).with(editor)
                .contentType("application/json").content(body)).andExpect(status().isForbidden());
        mvc.perform(put("/api/v1/admin/catalog/products/{id}/attributes", p).with(translator)
                .contentType("application/json").content(body)).andExpect(status().isForbidden());
        mvc.perform(put("/api/v1/admin/catalog/products/{id}/attributes", p).with(reviewer)
                .contentType("application/json").content(body)).andExpect(status().isOk());
        mvc.perform(post("/api/v1/admin/catalog/translations/enqueue-all").with(viewer)).andExpect(status().isForbidden());
        mvc.perform(post("/api/v1/admin/catalog/translations/enqueue-all").with(editor)).andExpect(status().isForbidden());
        mvc.perform(post("/api/v1/admin/catalog/translations/enqueue-all").with(reviewer)).andExpect(status().isForbidden());
        mvc.perform(post("/api/v1/admin/catalog/translations/enqueue-all").with(translator)).andExpect(status().isOk());
        String chart = "{\"brandId\":" + brandId + ",\"categoryId\":" + categoryId + ",\"rows\":[{\"sizeLabel\":\"M\",\"chestCm\":90}]}";
        mvc.perform(post("/api/v1/admin/size-charts").with(viewer).contentType("application/json").content(chart))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/v1/admin/size-charts").with(editor).contentType("application/json").content(chart))
                .andExpect(status().isCreated());
    }
}
