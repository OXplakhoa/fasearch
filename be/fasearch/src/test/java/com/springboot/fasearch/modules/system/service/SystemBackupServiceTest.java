package com.springboot.fasearch.modules.system.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermissions;
import java.time.Duration;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import com.springboot.fasearch.modules.system.config.SystemBackupProperties;
import com.springboot.fasearch.security.RestoreMaintenanceFilter;


class SystemBackupServiceTest {
    @TempDir Path root;

    @Test
    void storageRejectsWeakDirectoriesAndSymlinksAndPublishesPrivateFiles() throws Exception {
        Path unsafe = Files.createDirectory(root.resolve("unsafe"));
        Files.setPosixFilePermissions(unsafe, PosixFilePermissions.fromString("rwxr-xr-x"));
        assertThatThrownBy(() -> files(unsafe).prepare()).isInstanceOf(IOException.class);

        Path dir = files(root.resolve("safe")).prepare();
        assertThat(Files.getPosixFilePermissions(dir)).isEqualTo(PosixFilePermissions.fromString("rwx------"));
        Path temp = files(dir).temporaryFile();
        Path archive = files(dir).destination("archive.dump");
        Files.writeString(temp, "fixture");
        files(dir).publish(temp, archive);
        assertThat(Files.getPosixFilePermissions(archive)).isEqualTo(PosixFilePermissions.fromString("rw-------"));

        Files.createSymbolicLink(dir.resolve("link.dump"), archive);
        assertThatThrownBy(() -> files(dir).archive("link.dump")).isInstanceOf(IOException.class);
        Path linkedDir = Files.createSymbolicLink(root.resolve("linked"), dir);
        assertThatThrownBy(() -> files(linkedDir).prepare()).isInstanceOf(IOException.class);
    }

    @Test
    void maintenanceDrainsInFlightWorkAndUsesEachProviderRetryContract() throws Exception {
        var maintenance = new RestoreMaintenance(mock(RestoreControlStore.class));
        var filter = new RestoreMaintenanceFilter(maintenance);
        try (var pool = Executors.newSingleThreadExecutor()) {
            var inflight = maintenance.enter();
            var draining = pool.submit(() -> {
                maintenance.drain(Duration.ofSeconds(5));
                return true;
            });
            try {
                long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(3);
                while (!maintenance.isClosed() && System.nanoTime() < deadline) Thread.sleep(5);
                assertThat(maintenance.isClosed()).isTrue();
                assertThat(draining.isDone()).isFalse();
                assertThat(maintenance.enter()).isNull();
                var stripe = fencedResponse(filter, "POST", "/api/v1/payments/stripe/webhook");
                assertThat(stripe.getStatus()).isEqualTo(503);
                assertThat(stripe.getHeader("Retry-After")).isEqualTo("10");
                var vnpay = fencedResponse(filter, "GET", "/api/v1/payments/vnpay/ipn");
                assertThat(vnpay.getStatus()).isEqualTo(200);
                assertThat(vnpay.getContentAsString()).contains("\"RspCode\":\"99\"");
            } finally {
                inflight.close();
            }
            assertThat(draining.get(3, TimeUnit.SECONDS)).isTrue();
        }
        maintenance.reopen(null);
        assertThat(maintenance.isClosed()).isFalse();
    }

    private MockHttpServletResponse fencedResponse(RestoreMaintenanceFilter filter, String method, String path) throws Exception {
        var response = new MockHttpServletResponse();
        filter.doFilter(new MockHttpServletRequest(method, path), response, (request, res) -> {
            throw new AssertionError("Callback reached the application during restore");
        });
        return response;
    }

    private static BackupFiles files(Path path) {
        return new BackupFiles(new SystemBackupProperties(path.toString(), "/usr/bin/pg_dump", "/usr/bin/pg_restore",
                1, false, "0 0 3 * * *", 10, path.toString(), "", ""));
    }
}
