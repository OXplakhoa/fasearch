package com.springboot.fasearch.config;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;

import static org.mockito.Mockito.mock;

/** Chủ cửa hàng mẫu chỉ được seed khi bật rõ ràng (fasearch.seed.demo-owner / FASEARCH_SEED_DEMO_OWNER). */
class DemoOwnerSeederTest {

    @Configuration
    @Import(DemoOwnerSeeder.class)
    static class Cfg {
        @Bean JdbcTemplate jdbcTemplate() {
            return mock(JdbcTemplate.class);
        }
    }

    private final ApplicationContextRunner runner = new ApplicationContextRunner().withUserConfiguration(Cfg.class);

    @Test
    void notCreatedByDefaultOrWhenFalse() {
        runner.run(ctx -> assertThat(ctx).doesNotHaveBean(DemoOwnerSeeder.class));
        runner.withPropertyValues("fasearch.seed.demo-owner=false")
                .run(ctx -> assertThat(ctx).doesNotHaveBean(DemoOwnerSeeder.class));
    }

    @Test
    void createdOnlyWhenEnabled() {
        runner.withPropertyValues("fasearch.seed.demo-owner=true")
                .run(ctx -> assertThat(ctx).hasSingleBean(DemoOwnerSeeder.class));
    }

    @Test
    void scriptIsOutsideFlywayLocationsAndIdempotent() throws Exception {
        String sql = new org.springframework.core.io.ClassPathResource("db/seed-demo-owner/demo_owner.sql")
                .getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
        assertThat(sql).contains("NOT EXISTS");
        assertThat(new org.springframework.core.io.ClassPathResource("db/seed/V60_1__seed_demo_owner.sql").exists()).isFalse();
    }
}
