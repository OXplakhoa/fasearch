package com.springboot.fasearch.modules.product;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasItems;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.Map;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.flyway.autoconfigure.FlywayMigrationStrategy;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.transaction.annotation.Transactional;

import jakarta.persistence.EntityManager;

@SpringBootTest
@org.springframework.test.context.TestPropertySource(properties = {
        "spring.datasource.url=jdbc:postgresql://${CATEGORY_TEST_DB_HOST:127.0.0.1}:${CATEGORY_TEST_DB_PORT:55463}/${CATEGORY_TEST_DB_NAME:fasearch_category_en_api}",
        "spring.datasource.username=${CATEGORY_TEST_DB_USER:fasearch}",
        "spring.datasource.password=${CATEGORY_TEST_DB_PASSWORD:}"
})
@AutoConfigureMockMvc
@Transactional
class CategoryEnglishIntegrationTest {

    private static final String CATEGORIES = "/api/v1/categories";
    private static final String PRODUCT = "V35 category test product";
    private static final String MIXED_CASE_NAME = "  ÁO ThuN nỮ  ";
    private static final String UNMAPPED_NAME = "Áo Hoodie";
    private static final Map<String, String> EXPECTED = Map.of(
            MIXED_CASE_NAME, "Women's T-shirts",
            "ÁO KHOÁC & HOODIE", "Jackets & Hoodies",
            "Áo sơ mi Nam", "Men's Shirts",
            "Quần Jean Trẻ Em", "Kids' Jeans",
            "Áo nỉ Cao Cấp", "Premium Sweatshirts",
            "Quần thể thao", "Joggers");

    @Autowired private JdbcTemplate jdbc;
    @Autowired private MockMvc mvc;
    @Autowired private EntityManager entityManager;

    @TestConfiguration(proxyBeanMethods = false)
    static class BeforeV35 {
        @Bean
        FlywayMigrationStrategy seedBeforeV35() {
            return flyway -> {
                if (flyway.info().current() == null) {
                    Flyway.configure().configuration(flyway.getConfiguration()).target("34").load().migrate();
                    JdbcTemplate jdbc = new JdbcTemplate(flyway.getConfiguration().getDataSource());
                    EXPECTED.keySet().forEach(name -> jdbc.update("insert into danh_muc(ten_danh_muc) values (?)", name));
                    jdbc.update("insert into danh_muc(ten_danh_muc) values (?)", UNMAPPED_NAME);
                    jdbc.update("""
                            insert into san_pham(ten_sp, gia_ban, ma_danh_muc, trang_thai)
                            select ?, 1, ma_danh_muc, 'ACTIVE' from danh_muc where ten_danh_muc = ?
                            """, PRODUCT, MIXED_CASE_NAME);
                }
                flyway.migrate();
            };
        }
    }

    @Test
    void migrationsSeedExistingNamesAndPublicApisExposeTheTranslation() throws Exception {
        EXPECTED.forEach((name, translation) -> assertThat(jdbc.queryForObject(
                "select ten_danh_muc_en from danh_muc where ten_danh_muc = ?", String.class, name)).isEqualTo(translation));
        long categoryId = categoryId(MIXED_CASE_NAME);
        long productId = jdbc.queryForObject("select ma_sp from san_pham where ten_sp = ?", Long.class, PRODUCT);

        mvc.perform(get(CATEGORIES)).andExpect(status().isOk())
                .andExpect(jsonPath("$.result[*].categoryNameEn", hasItems("Women's T-shirts", "Kids' Jeans")));
        mvc.perform(get(CATEGORIES + "/{id}", categoryId)).andExpect(status().isOk())
                .andExpect(jsonPath("$.result.categoryName").value(MIXED_CASE_NAME))
                .andExpect(jsonPath("$.result.categoryNameEn").value("Women's T-shirts"));
        mvc.perform(get(CATEGORIES + "/{id}", categoryId(UNMAPPED_NAME))).andExpect(status().isOk())
                .andExpect(jsonPath("$.result.categoryNameEn").value(nullValue()));
        mvc.perform(get(CATEGORIES + "/with-counts")).andExpect(status().isOk())
                .andExpect(jsonPath("$.result[?(@.id == %d)].categoryNameEn".formatted(categoryId), hasItem("Women's T-shirts")))
                .andExpect(jsonPath("$.result[?(@.id == %d)].productCount".formatted(categoryId), hasItem(1)));
        mvc.perform(get("/api/v1/products").param("categoryId", String.valueOf(categoryId))).andExpect(status().isOk())
                .andExpect(jsonPath("$.result.content[0].categoryNameEn").value("Women's T-shirts"));
        mvc.perform(get("/api/v1/products/{id}", productId)).andExpect(status().isOk())
                .andExpect(jsonPath("$.result.categoryNameEn").value("Women's T-shirts"));
    }

    @Test
    void adminCanSetPreserveAndClearTheOptionalEnglishName() throws Exception {
        String name = "Danh mục kiểm chứng V35";
        mvc.perform(post(CATEGORIES).with(categoryAdmin()).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"categoryName":"Danh mục kiểm chứng V35", "categoryNameEn":"  Kids' Jeans  "}
                                """))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.result.categoryNameEn").value("Kids' Jeans"));

        long id = categoryId(name);
        String rename = "{\"categoryName\":\"%s\"".formatted(name);
        update(id, rename + "}")
                .andExpect(status().isOk()).andExpect(jsonPath("$.result.categoryNameEn").value("Kids' Jeans"));
        String maxLengthName = "a".repeat(255);
        update(id, rename + ",\"categoryNameEn\":\"  %s  \"}".formatted(maxLengthName))
                .andExpect(status().isOk()).andExpect(jsonPath("$.result.categoryNameEn").value(maxLengthName));
        update(id, rename + ",\"categoryNameEn\":\"%sa\"}".formatted(maxLengthName))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.errors[0].field").value("categoryNameEn"));
        update(id, rename + ",\"categoryNameEn\":\"  \"}")
                .andExpect(status().isOk()).andExpect(jsonPath("$.result.categoryNameEn").value(nullValue()));
        update(id, rename + ",\"categoryNameEn\":\"New name\"}")
                .andExpect(status().isOk()).andExpect(jsonPath("$.result.categoryNameEn").value("New name"));
        update(id, rename + ",\"categoryNameEn\":null}")
                .andExpect(status().isOk()).andExpect(jsonPath("$.result.categoryNameEn").value(nullValue()));
        entityManager.flush();
        assertThat(jdbc.queryForObject("select ten_danh_muc_en from danh_muc where ma_danh_muc = ?", String.class, id)).isNull();
    }

    private long categoryId(String name) {
        return jdbc.queryForObject("select ma_danh_muc from danh_muc where ten_danh_muc = ?", Long.class, name);
    }

    private ResultActions update(long id, String json) throws Exception {
        return mvc.perform(patch(CATEGORIES + "/{id}", id).with(categoryAdmin())
                .contentType(MediaType.APPLICATION_JSON).content(json));
    }

    private RequestPostProcessor categoryAdmin() {
        return user("category-admin").authorities(new SimpleGrantedAuthority("ROLE_ADMIN"),
                new SimpleGrantedAuthority("PERM_CATEGORY_MANAGE"));
    }
}
