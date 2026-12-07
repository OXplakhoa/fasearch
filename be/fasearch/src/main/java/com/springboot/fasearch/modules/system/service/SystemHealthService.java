package com.springboot.fasearch.modules.system.service;

import static com.springboot.fasearch.modules.system.dto.response.SystemHealthRes.DetailCode.*;

import java.io.File;
import java.lang.management.ManagementFactory;
import java.lang.management.MemoryUsage;
import java.lang.management.OperatingSystemMXBean;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Locale;

import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.info.BuildProperties;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.springboot.fasearch.client.BrevoMailClient;
import com.springboot.fasearch.modules.payment.client.StripeCheckoutService;
import com.springboot.fasearch.modules.payment.client.VnpayCheckoutService;
import com.springboot.fasearch.modules.system.config.SystemBackupProperties;
import com.springboot.fasearch.modules.system.dto.response.SystemHealthRes;
import com.springboot.fasearch.modules.system.dto.response.SystemHealthRes.AppInfo;
import com.springboot.fasearch.modules.system.dto.response.SystemHealthRes.DiskMetrics;
import com.springboot.fasearch.modules.system.dto.response.SystemHealthRes.HostMetrics;
import com.springboot.fasearch.modules.system.dto.response.SystemHealthRes.IntegrationStatus;
import com.springboot.fasearch.modules.system.dto.response.SystemHealthRes.JvmMetrics;
import com.springboot.fasearch.modules.system.dto.response.SystemHealthRes.ServiceHealth;
import com.springboot.fasearch.modules.system.dto.response.SystemHealthRes.TechnicalCounts;

@Service
public class SystemHealthService {

    private static final ObjectMapper OBJECT_MAPPER = new ObjectMapper();
    private static final long CPU_SAMPLE_INTERVAL_NANOS = Duration.ofSeconds(1).toNanos();
    private static final Instant REPRODUCIBLE_BUILD_TIME = Instant.parse("1980-02-01T00:00:00Z");

    private Long lastCpuSampleNanos;
    private double lastCpuPercent = -1.0;

    private final SystemBackupProperties properties;
    private final JdbcTemplate jdbcTemplate;
    private final BrevoMailClient brevoMailClient;
    private final ObjectProvider<BuildProperties> buildPropertiesProvider;
    private final RestClient aiHealthClient;
    private final String stripeMode;
    private final String stripeSecretKey;
    private final String stripeSuccessUrl;
    private final String stripeCancelUrl;
    private final String vnpayEnv;
    private final String vnpayTmnCode;
    private final String vnpayHashSecret;
    private final String vnpayPayUrl;
    private final String vnpayReturnUrl;

    @Autowired
    public SystemHealthService(
            SystemBackupProperties properties,
            JdbcTemplate jdbcTemplate,
            BrevoMailClient brevoMailClient,
            ObjectProvider<BuildProperties> buildPropertiesProvider,
            @Value("${ai-service.base-url:http://localhost:8000}") String aiBaseUrl,
            @Value("${STRIPE_MODE:}") String stripeMode,
            @Value("${STRIPE_SECRET_KEY:}") String stripeSecretKey,
            @Value("${STRIPE_SUCCESS_URL:}") String stripeSuccessUrl,
            @Value("${STRIPE_CANCEL_URL:}") String stripeCancelUrl,
            @Value("${VNPAY_ENV:}") String vnpayEnv,
            @Value("${VNPAY_TMN_CODE:}") String vnpayTmnCode,
            @Value("${VNPAY_HASH_SECRET:}") String vnpayHashSecret,
            @Value("${VNPAY_PAY_URL:}") String vnpayPayUrl,
            @Value("${VNPAY_RETURN_URL:}") String vnpayReturnUrl) {
        this(properties, jdbcTemplate, brevoMailClient, buildPropertiesProvider,
                buildAiHealthClient(aiBaseUrl),
                stripeMode, stripeSecretKey, stripeSuccessUrl, stripeCancelUrl,
                vnpayEnv, vnpayTmnCode, vnpayHashSecret, vnpayPayUrl, vnpayReturnUrl);
    }

    SystemHealthService(
            SystemBackupProperties properties,
            JdbcTemplate jdbcTemplate,
            BrevoMailClient brevoMailClient,
            ObjectProvider<BuildProperties> buildPropertiesProvider,
            RestClient aiHealthClient,
            String stripeMode,
            String stripeSecretKey,
            String stripeSuccessUrl,
            String stripeCancelUrl,
            String vnpayEnv,
            String vnpayTmnCode,
            String vnpayHashSecret,
            String vnpayPayUrl,
            String vnpayReturnUrl) {
        this.properties = properties;
        this.jdbcTemplate = jdbcTemplate;
        this.brevoMailClient = brevoMailClient;
        this.buildPropertiesProvider = buildPropertiesProvider;
        this.aiHealthClient = aiHealthClient;
        this.stripeMode = nonNull(stripeMode);
        this.stripeSecretKey = nonNull(stripeSecretKey);
        this.stripeSuccessUrl = nonNull(stripeSuccessUrl);
        this.stripeCancelUrl = nonNull(stripeCancelUrl);
        this.vnpayEnv = nonNull(vnpayEnv);
        this.vnpayTmnCode = nonNull(vnpayTmnCode);
        this.vnpayHashSecret = nonNull(vnpayHashSecret);
        this.vnpayPayUrl = nonNull(vnpayPayUrl);
        this.vnpayReturnUrl = nonNull(vnpayReturnUrl);
    }

    private static RestClient buildAiHealthClient(String aiBaseUrl) {
        String base = (aiBaseUrl == null || aiBaseUrl.isBlank()) ? "http://localhost:8000" : aiBaseUrl.trim();
        if (base.endsWith("/")) {
            base = base.substring(0, base.length() - 1);
        }
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout((int) Duration.ofSeconds(2).toMillis());
        factory.setReadTimeout((int) Duration.ofSeconds(3).toMillis());
        return RestClient.builder().baseUrl(base).requestFactory(factory).build();
    }

    public SystemHealthRes snapshot() {
        HostMetrics host = collectHostMetrics();
        JvmMetrics jvm = collectJvmMetrics();
        ServiceHealth pgHealth = checkPostgres();
        List<ServiceHealth> aiAndQdrant = checkAiAndQdrant();
        boolean dbUp = "UP".equals(pgHealth.status());
        AppInfo app = collectAppInfo(dbUp);

        List<ServiceHealth> services = List.of(pgHealth, aiAndQdrant.get(0), aiAndQdrant.get(1));
        List<IntegrationStatus> integrations = collectIntegrations();
        TechnicalCounts technicalCounts = collectTechnicalCounts(dbUp);

        return new SystemHealthRes(Instant.now(), host, jvm, app, services, integrations, technicalCounts);
    }

    private HostMetrics collectHostMetrics() {
        OperatingSystemMXBean baseOs = ManagementFactory.getOperatingSystemMXBean();
        int processors = Math.max(1, baseOs.getAvailableProcessors());
        double systemLoad = baseOs.getSystemLoadAverage();
        double cpuPercent = -1.0;
        long ramTotal = 0L;
        long ramFree = 0L;

        if (baseOs instanceof com.sun.management.OperatingSystemMXBean sunOs) {
            cpuPercent = sampleCpuPercent(sunOs, System.nanoTime());
            ramTotal = Math.max(0L, sunOs.getTotalMemorySize());
            ramFree = Math.max(0L, sunOs.getFreeMemorySize());
        }

        long ramUsed = Math.max(0L, ramTotal - ramFree);
        double ramUsedPercent = ramTotal > 0 ? round1((double) ramUsed * 100.0 / ramTotal) : 0.0;

        List<DiskMetrics> disks = List.of(
                measureDisk("backup", "Thư mục sao lưu", properties.getBackupDir()),
                measureDisk("data", "Thư mục dữ liệu", properties.getDataDir()));

        return new HostMetrics(cpuPercent, systemLoad >= 0 ? round2(systemLoad) : -1.0, processors,
                ramUsed, ramTotal, ramUsedPercent, disks);
    }

    synchronized double sampleCpuPercent(com.sun.management.OperatingSystemMXBean os, long nowNanos) {
        if (lastCpuSampleNanos == null || nowNanos - lastCpuSampleNanos >= CPU_SAMPLE_INTERVAL_NANOS) {
            double load = os.getCpuLoad();
            // The first MXBean reading has no previous sample to measure against.
            lastCpuPercent = lastCpuSampleNanos != null && load >= 0.0
                    ? round1(Math.min(100.0, load * 100.0)) : -1.0;
            lastCpuSampleNanos = nowNanos;
        }
        return lastCpuPercent;
    }

    private static DiskMetrics measureDisk(String key, String label, Path targetPath) {
        Path probe = existingPathOrRoot(targetPath);
        File f = probe.toFile();
        long total = Math.max(0L, f.getTotalSpace());
        long free = Math.max(0L, f.getUsableSpace());
        long used = Math.max(0L, total - free);
        double pct = total > 0 ? round1((double) used * 100.0 / total) : 0.0;
        return new DiskMetrics(key, label, used, total, free, pct);
    }

    private static Path existingPathOrRoot(Path path) {
        Path current = path == null ? Path.of(".").toAbsolutePath().normalize() : path.toAbsolutePath().normalize();
        while (current != null && !Files.exists(current)) {
            current = current.getParent();
        }
        return current != null ? current : Path.of(".").toAbsolutePath().normalize();
    }

    private JvmMetrics collectJvmMetrics() {
        MemoryUsage heap = ManagementFactory.getMemoryMXBean().getHeapMemoryUsage();
        long used = Math.max(0L, heap.getUsed());
        long committed = Math.max(0L, heap.getCommitted());
        long max = heap.getMax() > 0 ? heap.getMax() : committed;
        double pct = max > 0 ? round1((double) used * 100.0 / max) : 0.0;
        long uptimeSeconds = Math.max(0L, ManagementFactory.getRuntimeMXBean().getUptime() / 1000L);
        return new JvmMetrics(used, committed, max, pct, uptimeSeconds, System.getProperty("java.version", ""));
    }

    private AppInfo collectAppInfo(boolean dbUp) {
        BuildProperties bp = buildPropertiesProvider.getIfAvailable();
        String version = bp != null && bp.getVersion() != null ? bp.getVersion() : properties.getAppVersion();
        String buildTime = resolveBuildTime(properties.getBuildTime(), bp == null ? null : bp.getTime());
        String flywayVersion = "";
        if (dbUp) {
            try {
                List<String> rows = jdbcTemplate.query(
                        "SELECT version FROM flyway_schema_history WHERE success = true ORDER BY installed_rank DESC LIMIT 1",
                        (rs, n) -> rs.getString(1));
                if (!rows.isEmpty() && rows.getFirst() != null) {
                    flywayVersion = rows.getFirst();
                }
            } catch (Exception ignored) {
                flywayVersion = "";
            }
        }
        return new AppInfo(version, buildTime, flywayVersion);
    }

    static String resolveBuildTime(String configuredTime, Instant metadataTime) {
        if (!configuredTime.isBlank()) {
            try {
                Instant configured = Instant.parse(configuredTime);
                if (!REPRODUCIBLE_BUILD_TIME.equals(configured)) return configured.toString();
            } catch (DateTimeParseException ignored) {
                // Fall back to the generated build metadata.
            }
        }
        return metadataTime == null || REPRODUCIBLE_BUILD_TIME.equals(metadataTime) ? "" : metadataTime.toString();
    }

    private ServiceHealth checkPostgres() {
        long start = System.nanoTime();
        try {
            Integer ok = jdbcTemplate.queryForObject("SELECT 1", Integer.class);
            long latency = elapsedMs(start);
            if (ok != null && ok == 1) {
                return new ServiceHealth("postgresql", "UP", latency, PROBE_OK);
            }
            return new ServiceHealth("postgresql", "DOWN", latency, UNEXPECTED_PROBE);
        } catch (Exception e) {
            return new ServiceHealth("postgresql", "DOWN", elapsedMs(start), UNREACHABLE);
        }
    }

    private List<ServiceHealth> checkAiAndQdrant() {
        long start = System.nanoTime();
        try {
            String body = aiHealthClient.get()
                    .uri("/internal/v1/health")
                    .retrieve()
                    .body(String.class);
            long latency = elapsedMs(start);
            JsonNode root = body == null ? null : OBJECT_MAPPER.readTree(body);
            boolean success = root != null && root.path("success").asBoolean(false);
            if (success) {
                JsonNode data = root.path("data");
                String collection = data.path("collection").asText("");
                JsonNode pointsNode = data.path("points");
                return List.of(
                        new ServiceHealth("ai_search", "UP", latency, HTTP_STATUS, 200, null, null),
                        collection.isBlank() ? new ServiceHealth("qdrant", "UP", latency, PROBE_OK)
                                : new ServiceHealth("qdrant", "UP", latency, QDRANT_COLLECTION, null,
                                        collection, pointsNode.isIntegralNumber() ? pointsNode.asLong() : null));
            }
            return List.of(
                    new ServiceHealth("ai_search", "UP", latency, UNHEALTHY_PAYLOAD),
                    new ServiceHealth("qdrant", "DOWN", latency, UNHEALTHY_PAYLOAD));
        } catch (RestClientResponseException e) {
            long latency = elapsedMs(start);
            boolean aiRootUp = probeAiRoot();
            int code = e.getStatusCode().value();
            return List.of(
                    new ServiceHealth("ai_search", aiRootUp ? "UP" : "DOWN", latency, HTTP_STATUS, code, null, null),
                    new ServiceHealth("qdrant", "DOWN", latency, HTTP_STATUS, code, null, null));
        } catch (Exception e) {
            long latency = elapsedMs(start);
            return List.of(
                    new ServiceHealth("ai_search", "DOWN", latency, UNREACHABLE),
                    new ServiceHealth("qdrant", "DOWN", latency, AI_UNREACHABLE));
        }
    }

    private boolean probeAiRoot() {
        try {
            String root = aiHealthClient.get().uri("/").retrieve().body(String.class);
            return root != null;
        } catch (Exception e) {
            return false;
        }
    }

    private List<IntegrationStatus> collectIntegrations() {
        boolean emailConfigured = brevoMailClient.isBrevoMode();
        String emailMode = brevoMailClient.getMode();

        boolean stripeConfigured = StripeCheckoutService.configured(stripeMode, stripeSecretKey, stripeSuccessUrl, stripeCancelUrl);
        String stripeDisplayMode = stripeConfigured ? stripeMode.toLowerCase(Locale.ROOT) : "disabled";
        boolean vnpayConfigured = VnpayCheckoutService.configured(vnpayEnv, vnpayTmnCode, vnpayHashSecret, vnpayPayUrl, vnpayReturnUrl);
        String vnpayDisplayMode = vnpayConfigured ? vnpayEnv.toLowerCase(Locale.ROOT) : "disabled";

        return List.of(
                new IntegrationStatus("email", "Brevo", emailConfigured, emailMode),
                new IntegrationStatus("stripe", "Stripe", stripeConfigured, stripeDisplayMode),
                new IntegrationStatus("vnpay", "VNPay", vnpayConfigured, vnpayDisplayMode));
    }

    private TechnicalCounts collectTechnicalCounts(boolean dbUp) {
        if (!dbUp) {
            return new TechnicalCounts(0L, 0L, 0L);
        }
        long failedPayments = queryCount(
                "SELECT COUNT(*) FROM payment_attempt WHERE status IN ('FAILED', 'REVIEW_REQUIRED')");
        long aiSyncPending = queryCount(
                "SELECT COUNT(*) FROM product_ai_sync WHERE trang_thai = 'PENDING'");
        long aiSyncFailed = queryCount(
                "SELECT COUNT(*) FROM product_ai_sync WHERE trang_thai = 'FAILED'");
        return new TechnicalCounts(failedPayments, aiSyncPending, aiSyncFailed);
    }

    private long queryCount(String sql) {
        try {
            Long value = jdbcTemplate.queryForObject(sql, Long.class);
            return value == null ? 0L : Math.max(0L, value);
        } catch (Exception ignored) {
            return 0L;
        }
    }

    private static long elapsedMs(long startNano) {
        return Math.max(0L, (System.nanoTime() - startNano) / 1_000_000L);
    }

    private static double round1(double v) {
        return Math.round(v * 10.0) / 10.0;
    }

    private static double round2(double v) {
        return Math.round(v * 100.0) / 100.0;
    }

    private static String nonNull(String value) {
        return value == null ? "" : value.trim();
    }
}
