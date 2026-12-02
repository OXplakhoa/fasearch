package com.springboot.fasearch.modules.system.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.info.BuildProperties;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.test.web.client.match.MockRestRequestMatchers;
import org.springframework.test.web.client.response.MockRestResponseCreators;
import org.springframework.web.client.RestClient;

import com.springboot.fasearch.client.BrevoMailClient;
import com.springboot.fasearch.modules.system.config.SystemBackupProperties;
import com.springboot.fasearch.modules.system.dto.response.SystemHealthRes;

class SystemHealthServiceTest {

    @TempDir
    Path tempDir;

    @Test
    void samplesCpuAfterWarmupAndPreservesMeasuredZero() {
        SystemHealthService service = new SystemHealthService(
                null, null, null, null, RestClient.create(), "", "", "", "", "", "", "", "", "");
        var os = mock(com.sun.management.OperatingSystemMXBean.class);
        when(os.getCpuLoad()).thenReturn(0.0, 0.2375, 0.0);
        long second = Duration.ofSeconds(1).toNanos();

        assertEquals(-1.0, service.sampleCpuPercent(os, 0));
        assertEquals(-1.0, service.sampleCpuPercent(os, second - 1));
        assertEquals(23.8, service.sampleCpuPercent(os, second));
        assertEquals(23.8, service.sampleCpuPercent(os, second + 1));
        assertEquals(0.0, service.sampleCpuPercent(os, 2 * second));
        verify(os, times(3)).getCpuLoad();
    }

    @Test
    void ignoresFixedReproducibleBuildTimeAndUsesRealMetadataWhenAvailable() {
        Instant placeholder = Instant.parse("1980-02-01T00:00:00Z");
        Instant builtAt = Instant.parse("2026-11-30T10:00:00Z");

        assertEquals("", SystemHealthService.resolveBuildTime("", placeholder));
        assertEquals("", SystemHealthService.resolveBuildTime("", null));
        assertEquals("", SystemHealthService.resolveBuildTime(placeholder.toString(), null));
        assertEquals(builtAt.toString(), SystemHealthService.resolveBuildTime(builtAt.toString(), placeholder));
        assertEquals(builtAt.toString(), SystemHealthService.resolveBuildTime("invalid", builtAt));
    }

    @Test
    @SuppressWarnings("unchecked")
    void reportsAllHealthyServicesAndNeverExposesKeys() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        when(jdbc.queryForObject("SELECT 1", Integer.class)).thenReturn(1);
        when(jdbc.query(anyString(), any(RowMapper.class))).thenReturn(List.of("53"));

        BrevoMailClient mailClient = mock(BrevoMailClient.class);
        when(mailClient.isBrevoMode()).thenReturn(true);
        when(mailClient.getMode()).thenReturn("brevo");

        ObjectProvider<BuildProperties> buildProvider = mock(ObjectProvider.class);

        RestClient.Builder builder = RestClient.builder().baseUrl("http://localhost:8024");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(MockRestRequestMatchers.requestTo("http://localhost:8024/internal/v1/health"))
                .andRespond(MockRestResponseCreators.withSuccess(
                        "{\"success\":true,\"data\":{\"collection\":\"fashion_items\",\"points\":1200}}",
                        org.springframework.http.MediaType.APPLICATION_JSON));

        SystemBackupProperties props = new SystemBackupProperties(
                tempDir.toString(), "/usr/bin/pg_dump", "/usr/bin/pg_restore", 7, false, "0 0 3 * * *", 600,
                tempDir.toString(), "1.2.3", "2026-11-30T10:00:00Z");

        SystemHealthService service = new SystemHealthService(
                props, jdbc, mailClient, buildProvider, builder.build(),
                "test", "sk_test_secret_must_never_leak", "https://fasearch.me/ok", "https://fasearch.me/cancel",
                "sandbox", "TMN123", "HASH_SECRET_NEVER_LEAK", "https://sandbox.vnpayment.vn", "https://fasearch.me/return");

        SystemHealthRes res = service.snapshot();

        assertEquals("1.2.3", res.app().version());
        assertEquals("53", res.app().flywayVersion());
        assertTrue(res.host().availableProcessors() >= 1);
        assertEquals(2, res.host().disks().size());
        assertEquals("UP", res.services().get(0).status());
        assertEquals("UP", res.services().get(1).status());
        assertEquals("UP", res.services().get(2).status());
        assertEquals(1200L, res.services().get(2).points());
        assertTrue(res.integrations().stream().allMatch(SystemHealthRes.IntegrationStatus::configured));

        String serialized = res.toString();
        assertFalse(serialized.contains("sk_test_secret_must_never_leak"));
        assertFalse(serialized.contains("HASH_SECRET_NEVER_LEAK"));
        assertFalse(serialized.contains(tempDir.toString()));
        server.verify();
    }

    @Test
    @SuppressWarnings("unchecked")
    void reportsAiUpAndQdrantDownWhenInternalHealthFailsButRootResponds() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        when(jdbc.queryForObject("SELECT 1", Integer.class)).thenReturn(1);
        when(jdbc.query(anyString(), any(RowMapper.class))).thenReturn(List.of("53"));

        BrevoMailClient mailClient = mock(BrevoMailClient.class);
        when(mailClient.isBrevoMode()).thenReturn(false);
        when(mailClient.getMode()).thenReturn("log");

        ObjectProvider<BuildProperties> buildProvider = mock(ObjectProvider.class);

        RestClient.Builder builder = RestClient.builder().baseUrl("http://localhost:8024");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(MockRestRequestMatchers.requestTo("http://localhost:8024/internal/v1/health"))
                .andRespond(MockRestResponseCreators.withStatus(HttpStatus.INTERNAL_SERVER_ERROR));
        server.expect(MockRestRequestMatchers.requestTo("http://localhost:8024/"))
                .andRespond(MockRestResponseCreators.withSuccess("{\"success\":true}", org.springframework.http.MediaType.APPLICATION_JSON));

        SystemBackupProperties props = new SystemBackupProperties(
                tempDir.toString(), "/usr/bin/pg_dump", "/usr/bin/pg_restore", 7, false, "0 0 3 * * *", 600,
                tempDir.toString(), "1.0.0", "");

        SystemHealthService service = new SystemHealthService(
                props, jdbc, mailClient, buildProvider, builder.build(),
                "live", "sk_live_placeholder", "https://local.invalid/ok", "https://local.invalid/cancel",
                "production", "fixture", "fixture", "https://local.invalid/pay", "https://local.invalid/return");

        SystemHealthRes res = service.snapshot();

        assertEquals("UP", res.services().get(1).status());
        assertEquals("DOWN", res.services().get(2).status());
        assertFalse(res.integrations().get(0).configured());
        assertFalse(res.integrations().get(1).configured());
        assertFalse(res.integrations().get(2).configured());
        server.verify();
    }
}
