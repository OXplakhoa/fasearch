package com.springboot.fasearch.modules.system.dto.response;

import java.time.Instant;
import java.util.List;

public record SystemHealthRes(
        Instant checkedAt,
        HostMetrics host,
        JvmMetrics jvm,
        AppInfo app,
        List<ServiceHealth> services,
        List<IntegrationStatus> integrations,
        TechnicalCounts technicalCounts) {

    public SystemHealthRes(
            Instant checkedAt,
            HostMetrics host,
            JvmMetrics jvm,
            AppInfo app,
            List<ServiceHealth> services,
            List<IntegrationStatus> integrations) {
        this(checkedAt, host, jvm, app, services, integrations, new TechnicalCounts(0L, 0L, 0L));
    }

    public record TechnicalCounts(
            long failedPayments,
            long aiSyncPending,
            long aiSyncFailed) {
    }

    public record HostMetrics(
            double cpuLoadPercent,
            double systemLoadAverage,
            int availableProcessors,
            long ramUsedBytes,
            long ramTotalBytes,
            double ramUsedPercent,
            List<DiskMetrics> disks) {
    }

    public record DiskMetrics(
            String key,
            String label,
            long usedBytes,
            long totalBytes,
            long freeBytes,
            double usedPercent) {
    }

    public record JvmMetrics(
            long heapUsedBytes,
            long heapCommittedBytes,
            long heapMaxBytes,
            double heapUsedPercent,
            long uptimeSeconds,
            String javaVersion) {
    }

    public record AppInfo(
            String version,
            String buildTime,
            String flywayVersion) {
    }

    public record ServiceHealth(
            String name,
            String status,
            long latencyMs,
            DetailCode detailCode,
            Integer httpStatus,
            String collection,
            Long points) {
        public ServiceHealth(String name, String status, long latencyMs, DetailCode detailCode) {
            this(name, status, latencyMs, detailCode, null, null, null);
        }
    }

    public enum DetailCode {
        PROBE_OK, UNEXPECTED_PROBE, UNREACHABLE, HTTP_STATUS, QDRANT_COLLECTION, UNHEALTHY_PAYLOAD, AI_UNREACHABLE
    }

    public record IntegrationStatus(
            String name,
            String provider,
            boolean configured,
            String mode) {
    }
}
