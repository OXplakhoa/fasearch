package com.springboot.fasearch.modules.system.controller;

import static org.hamcrest.Matchers.containsString;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import com.springboot.fasearch.config.SecurityConfig;
import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.exception.GlobalExceptionHandler;
import com.springboot.fasearch.modules.auth.repository.AccountRepository;
import com.springboot.fasearch.modules.system.dto.response.BackupItemRes;
import com.springboot.fasearch.modules.system.dto.response.RestoreStatusRes;
import com.springboot.fasearch.modules.system.dto.response.SystemHealthRes;
import com.springboot.fasearch.modules.system.entity.BackupKind;
import com.springboot.fasearch.modules.system.entity.BackupStatus;
import com.springboot.fasearch.modules.system.service.SystemBackupService;
import com.springboot.fasearch.modules.system.service.SystemBackupService.BackupDownload;
import com.springboot.fasearch.modules.system.service.SystemHealthService;
import com.springboot.fasearch.security.CustomAccessDeniedHandler;
import com.springboot.fasearch.security.DemoReadOnlyFilter;
import com.springboot.fasearch.security.JwtAuthenticationEntryPoint;
import com.springboot.fasearch.security.JwtAuthenticationFilter;
import com.springboot.fasearch.security.JwtProvider;
import com.springboot.fasearch.security.RestoreMaintenanceFilter;
import com.springboot.fasearch.security.RolePermissionResolver;
import com.springboot.fasearch.security.SecurityUtils;
import com.springboot.fasearch.security.TestAuthorities;

@WebMvcTest(controllers = { AdminSystemController.class, RestoreProgressController.class })
@Import({ SecurityConfig.class, JwtAuthenticationFilter.class, DemoReadOnlyFilter.class,
        JwtAuthenticationEntryPoint.class, CustomAccessDeniedHandler.class, GlobalExceptionHandler.class })
class AdminSystemControllerWebTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean private JwtProvider jwtProvider;
    @MockitoBean private AccountRepository accountRepository;
    @MockitoBean private RolePermissionResolver rolePermissionResolver;
    @MockitoBean private SystemHealthService systemHealthService;
    @MockitoBean private SystemBackupService systemBackupService;

    private static List<GrantedAuthority> demoAdmin() {
        List<GrantedAuthority> list = new ArrayList<>(TestAuthorities.systemAdmin());
        list.add(new SimpleGrantedAuthority(SecurityUtils.DEMO_AUTHORITY));
        return list;
    }

    @Test
    void rejectsStaffAndCustomerWith403() throws Exception {
        for (String role : List.of("STAFF", "CUSTOMER")) {
            mockMvc.perform(get("/api/v1/admin/system/health").with(user("u").authorities(TestAuthorities.forRole(role))))
                    .andExpect(status().isForbidden());
            mockMvc.perform(get("/api/v1/admin/system/backups").with(user("u").authorities(TestAuthorities.forRole(role))))
                    .andExpect(status().isForbidden());
            mockMvc.perform(post("/api/v1/admin/system/backups").with(user("u").authorities(TestAuthorities.forRole(role))))
                    .andExpect(status().isForbidden());
        }
    }

    @Test
    void allowsAdminToReadHealthListDownloadRestoreAndDelete() throws Exception {
        SystemHealthRes health = new SystemHealthRes(
                Instant.now(),
                new SystemHealthRes.HostMetrics(12.5, 0.42, 4, 2000L, 8000L, 25.0, List.of()),
                new SystemHealthRes.JvmMetrics(100L, 200L, 512L, 19.5, 120L, "21"),
                new SystemHealthRes.AppInfo("0.0.1", "2026-11-30", "53"),
                List.of(new SystemHealthRes.ServiceHealth("postgresql", "UP", 3L, SystemHealthRes.DetailCode.PROBE_OK)),
                List.of(new SystemHealthRes.IntegrationStatus("email", "Brevo", false, "log")));
        when(systemHealthService.snapshot()).thenReturn(health);

        BackupItemRes item = new BackupItemRes(1L, "fasearch-manual-1.dump", Instant.now(), Instant.now(),
                1024L, "admin", BackupKind.MANUAL, BackupStatus.COMPLETED, null, true, true);
        when(systemBackupService.listBackups()).thenReturn(List.of(item));
        when(systemBackupService.startManualBackup(any(UUID.class))).thenReturn(item);
        when(systemBackupService.openDownload(1L))
                .thenReturn(new BackupDownload("fasearch-manual-1.dump", new ByteArrayResource("DUMP".getBytes(StandardCharsets.UTF_8)), 4L));
        when(systemBackupService.startRestore(eq(1L), any(), any(UUID.class)))
                .thenReturn(new RestoreStatusRes(RestoreStatusRes.State.RUNNING, UUID.randomUUID(), 1L, "fasearch-manual-1.dump", null, null, RestoreStatusRes.Phase.DRAINING, Instant.now(), null, null, List.of(), 0));

        mockMvc.perform(get("/api/v1/admin/system/health").with(user("admin").authorities(TestAuthorities.systemAdmin())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.result.app.flywayVersion").value("53"));

        mockMvc.perform(get("/api/v1/admin/system/backups").with(user("admin").authorities(TestAuthorities.systemAdmin())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.result[0].fileName").value("fasearch-manual-1.dump"));

        mockMvc.perform(post("/api/v1/admin/system/backups").header("Idempotency-Key", UUID.randomUUID().toString())
                        .with(user("admin").authorities(TestAuthorities.systemAdmin())))
                .andExpect(status().isAccepted());

        mockMvc.perform(get("/api/v1/admin/system/backups/1/download").with(user("admin").authorities(TestAuthorities.systemAdmin())))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Disposition", "attachment; filename=\"fasearch-manual-1.dump\""));

        mockMvc.perform(post("/api/v1/admin/system/backups/1/restore").header("Idempotency-Key", UUID.randomUUID().toString())
                        .with(user("admin").authorities(TestAuthorities.systemAdmin()))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"password\":\"pass\",\"confirmText\":\"RESTORE\"}"))
                .andExpect(status().isAccepted());

        mockMvc.perform(delete("/api/v1/admin/system/backups/1").with(user("admin").authorities(TestAuthorities.systemAdmin())))
                .andExpect(status().isOk());
    }

    @Test
    void demoAdminCanReadHealthAndListButBlockedOnDownloadAndWrites() throws Exception {
        when(systemHealthService.snapshot()).thenReturn(new SystemHealthRes(
                Instant.now(),
                new SystemHealthRes.HostMetrics(0, 0, 1, 0, 0, 0, List.of()),
                new SystemHealthRes.JvmMetrics(0, 0, 0, 0, 0, "21"),
                new SystemHealthRes.AppInfo("0.0.1", "", "53"),
                List.of(),
                List.of()));
        when(systemBackupService.listBackups()).thenReturn(List.of());

        mockMvc.perform(get("/api/v1/admin/system/health").with(user("demo_admin").authorities(demoAdmin())))
                .andExpect(status().isOk());
        mockMvc.perform(get("/api/v1/admin/system/backups").with(user("demo_admin").authorities(demoAdmin())))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/v1/admin/system/backups/restore-status").param("operationId", UUID.randomUUID().toString())
                        .with(user("demo_admin").authorities(demoAdmin())))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.errorCode").value("DEMO_READ_ONLY"));
        mockMvc.perform(get("/api/v1/admin/system/backups/1").with(user("demo_admin").authorities(demoAdmin())))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/v1/admin/system/backups/1/download").with(user("demo_admin").authorities(demoAdmin())))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.errorCode").value("DEMO_READ_ONLY"));

        mockMvc.perform(post("/api/v1/admin/system/backups").with(user("demo_admin").authorities(demoAdmin())))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.errorCode").value("DEMO_READ_ONLY"));

        mockMvc.perform(post("/api/v1/admin/system/backups/1/restore").header("Idempotency-Key", UUID.randomUUID().toString())
                        .with(user("demo_admin").authorities(demoAdmin()))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"password\":\"pass\",\"confirmText\":\"RESTORE\"}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.errorCode").value("DEMO_READ_ONLY"));

        mockMvc.perform(delete("/api/v1/admin/system/backups/1").with(user("demo_admin").authorities(demoAdmin())))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.errorCode").value("DEMO_READ_ONLY"));
    }

    @Test
    void restoreProgressEnforcesStatusKeyRejectsAuthorizationAndOnlyAllowsGet() throws Exception {
        UUID validKey = UUID.randomUUID();
        UUID unknownKey = UUID.randomUUID();
        RestoreStatusRes progress = new RestoreStatusRes(
                RestoreStatusRes.State.RUNNING, UUID.randomUUID(), 1L, "fasearch-manual-1.dump",
                null, null, RestoreStatusRes.Phase.RESTORING_DATABASE, Instant.now(), null, null, List.of(), 0);
        when(systemBackupService.getRestoreProgress(validKey)).thenReturn(progress);
        when(systemBackupService.getRestoreProgress(unknownKey)).thenThrow(new AppException(ErrorCode.RESOURCE_NOT_FOUND));

        mockMvc.perform(get(RestoreMaintenanceFilter.PROGRESS_PATH).header("X-Restore-Status-Key", validKey.toString()))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, containsString("no-store")))
                .andExpect(jsonPath("$.result.state").value("RUNNING"));

        mockMvc.perform(get(RestoreMaintenanceFilter.PROGRESS_PATH))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(get(RestoreMaintenanceFilter.PROGRESS_PATH).header("X-Restore-Status-Key", unknownKey.toString()))
                .andExpect(status().isNotFound());

        mockMvc.perform(get(RestoreMaintenanceFilter.PROGRESS_PATH)
                        .header("X-Restore-Status-Key", validKey.toString())
                        .header(HttpHeaders.AUTHORIZATION, "Bearer demo-token"))
                .andExpect(status().isForbidden());

        verifyNoInteractions(jwtProvider, accountRepository);

        mockMvc.perform(post(RestoreMaintenanceFilter.PROGRESS_PATH).header("X-Restore-Status-Key", validKey.toString()))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(post(RestoreMaintenanceFilter.PROGRESS_PATH).with(user("staff").authorities(TestAuthorities.staffDefaults())))
                .andExpect(status().isForbidden());
        mockMvc.perform(delete(RestoreMaintenanceFilter.PROGRESS_PATH).with(user("customer").authorities(TestAuthorities.customer())))
                .andExpect(status().isForbidden());
    }
}
