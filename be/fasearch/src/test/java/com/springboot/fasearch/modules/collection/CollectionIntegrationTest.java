package com.springboot.fasearch.modules.collection;

import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.hasItem;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class CollectionIntegrationTest {

    @DynamicPropertySource
    static void datasource(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> "jdbc:postgresql://" + env("DEMO_TEST_DB_HOST", "127.0.0.1") + ":"
                + env("DEMO_TEST_DB_PORT", "55440") + "/" + env("DEMO_TEST_DB_NAME", "fasearch_demo_integrated_20261030"));
        registry.add("spring.datasource.username", () -> env("DEMO_TEST_DB_USER", "fasearch"));
        registry.add("spring.datasource.password", () -> env("DEMO_TEST_DB_PASSWORD", ""));
        registry.add("spring.datasource.hikari.maximum-pool-size", () -> "3");
    }

    private static String env(String key, String fallback) {
        String value = System.getenv(key);
        return value == null || value.isBlank() ? fallback : value;
    }

    @Autowired private MockMvc mvc;
    @Autowired private JdbcTemplate jdbc;

    private long product(String name, String publication) {
        return jdbc.queryForObject("""
                insert into san_pham(ten_sp, gia_ban, trang_thai, publication_status, hinh_anh_sp)
                values (?, 100000, 'ACTIVE', ?, '/api/v1/products/images/test.jpg') returning ma_sp
                """, Long.class, name, publication);
    }

    private long collection(String slug, boolean active) {
        return jdbc.queryForObject("""
                insert into collection(slug, name_vi, name_en, season, active)
                values (?, 'Bộ sưu tập thử', 'Test collection', 'AUTUMN_WINTER', ?) returning id
                """, Long.class, slug, active);
    }

    private RequestPostProcessor admin() {
        return user("collection-admin").authorities(new SimpleGrantedAuthority("ROLE_ADMIN"),
                new SimpleGrantedAuthority("PERM_PRODUCT_EDIT"));
    }

    private RequestPostProcessor customer() {
        return user("collection-customer").authorities(new SimpleGrantedAuthority("ROLE_CUSTOMER"));
    }

    @Test
    void publicListAndDetailShowOnlyActivePublishedContent() throws Exception {
        long visible = product("Collection visible product", "PUBLISHED");
        long hidden = product("Collection hidden product", "UNPUBLISHED");
        long active = collection("test-active", true);
        long inactive = collection("test-inactive", false);
        long empty = collection("test-empty", true);
        for (long c : new long[] {active, inactive}) {
            jdbc.update("insert into collection_product(collection_id, product_id, sort_order) values (?, ?, 1), (?, ?, 2)",
                    c, visible, c, hidden);
        }

        mvc.perform(get("/api/v1/collections")).andExpect(status().isOk())
                .andExpect(jsonPath("$.result[?(@.slug == 'test-active')].productCount", hasItem(1)))
                .andExpect(jsonPath("$.result[?(@.slug == 'test-active')].previewImages[0]", hasItem("/api/v1/products/images/test.jpg")))
                .andExpect(jsonPath("$.result[*].slug", not(hasItem("test-inactive"))))
                .andExpect(jsonPath("$.result[*].slug", not(hasItem("test-empty"))));
        mvc.perform(get("/api/v1/collections/test-active")).andExpect(status().isOk())
                .andExpect(jsonPath("$.result.name").value("Bộ sưu tập thử"))
                .andExpect(jsonPath("$.result.nameEn").value("Test collection"));
        mvc.perform(get("/api/v1/collections/test-active/products")).andExpect(status().isOk())
                .andExpect(jsonPath("$.result.totalElements").value(1))
                .andExpect(jsonPath("$.result.content[0].id").value(visible));
        mvc.perform(get("/api/v1/collections/test-inactive")).andExpect(status().isNotFound());
        mvc.perform(get("/api/v1/collections/test-inactive/products")).andExpect(status().isNotFound());
        mvc.perform(get("/api/v1/collections/missing")).andExpect(status().isNotFound());
    }

    @Test
    void adminCrudRequiresStaffOrAdminAndValidates() throws Exception {
        String body = """
                {"slug":"admin-made","name":"Do quản trị","nameEn":"Admin made","season":"SPRING_SUMMER","sortOrder":3}
                """;
        mvc.perform(post("/api/v1/admin/collections").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isUnauthorized());
        mvc.perform(post("/api/v1/admin/collections").with(customer()).contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/v1/admin/collections").with(admin()).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"slug\":\"Bad Slug\",\"name\":\"x\",\"nameEn\":\"x\",\"season\":\"summer\"}"))
                .andExpect(status().isBadRequest());

        mvc.perform(post("/api/v1/admin/collections").with(admin()).contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isOk()).andExpect(jsonPath("$.result.slug").value("admin-made"))
                .andExpect(jsonPath("$.result.productCount").value(0));
        mvc.perform(post("/api/v1/admin/collections").with(admin()).contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isBadRequest());

        long id = jdbc.queryForObject("select id from collection where slug = 'admin-made'", Long.class);
        long p1 = product("Collection admin product 1", "PUBLISHED");
        long p2 = product("Collection admin product 2", "PUBLISHED");
        mvc.perform(put("/api/v1/admin/collections/{id}/products", id).with(admin()).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"productIds\":[" + p2 + "," + p1 + "]}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.result.productCount").value(2));
        mvc.perform(get("/api/v1/collections/admin-made/products"))
                .andExpect(jsonPath("$.result.content[0].id").value(p2))
                .andExpect(jsonPath("$.result.content", hasSize(2)));
        mvc.perform(put("/api/v1/admin/collections/{id}/products", id).with(admin()).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"productIds\":[" + p1 + ",999999999]}"))
                .andExpect(status().isBadRequest());
        mvc.perform(put("/api/v1/admin/collections/{id}", id).with(admin()).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"slug\":\"admin-made\",\"name\":\"Đổi tên\",\"nameEn\":\"Renamed\",\"season\":\"HOLIDAY\",\"active\":false}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.result.active").value(false));
        mvc.perform(get("/api/v1/collections/admin-made")).andExpect(status().isNotFound());
        mvc.perform(delete("/api/v1/admin/collections/{id}", id).with(admin())).andExpect(status().isOk());
        mvc.perform(delete("/api/v1/admin/collections/{id}", id).with(admin())).andExpect(status().isNotFound());
    }
}
