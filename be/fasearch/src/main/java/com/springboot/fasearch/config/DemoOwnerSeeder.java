package com.springboot.fasearch.config;

import java.nio.charset.StandardCharsets;

import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/**
 * Tạo Chủ cửa hàng mẫu cho demo/dev. Mặc định TẮT: chỉ chạy khi {@code FASEARCH_SEED_DEMO_OWNER=true}
 * ({@code fasearch.seed.demo-owner}). Không đi qua Flyway nên bật sau trên DB đã có dữ liệu không dính
 * vấn đề thứ tự phiên bản; script idempotent và chỉ chèn khi tài khoản mẫu {@code admin} còn mật khẩu mẫu.
 */
@Slf4j
@Component
@RequiredArgsConstructor
@ConditionalOnProperty(prefix = "fasearch.seed", name = "demo-owner", havingValue = "true")
public class DemoOwnerSeeder implements ApplicationRunner {

    private final JdbcTemplate jdbc;

    @Override
    public void run(ApplicationArguments args) throws Exception {
        String sql = new ClassPathResource("db/seed-demo-owner/demo_owner.sql")
                .getContentAsString(StandardCharsets.UTF_8);
        int rows = jdbc.update(sql);
        log.info("Demo owner seeder: {} row(s) inserted", rows);
    }
}
