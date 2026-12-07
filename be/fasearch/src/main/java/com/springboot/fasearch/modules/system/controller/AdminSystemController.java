package com.springboot.fasearch.modules.system.controller;

import java.util.List;
import java.util.UUID;

import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.springboot.fasearch.modules.system.dto.request.RestoreBackupReq;
import com.springboot.fasearch.modules.system.dto.response.BackupItemRes;
import com.springboot.fasearch.modules.system.dto.response.RestoreStatusRes;
import com.springboot.fasearch.modules.system.dto.response.SystemHealthRes;
import com.springboot.fasearch.modules.system.service.SystemBackupService;
import com.springboot.fasearch.modules.system.service.SystemBackupService.BackupDownload;
import com.springboot.fasearch.modules.system.service.SystemHealthService;
import com.springboot.fasearch.shared.ApiResponse;

import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

@SecurityRequirement(name = "BearerAuth")
@RestController
@RequestMapping("/api/v1/admin/system")
@RequiredArgsConstructor
@PreAuthorize("hasRole('SYSTEM_ADMIN')")
public class AdminSystemController {

    private final SystemHealthService systemHealthService;
    private final SystemBackupService systemBackupService;

    @GetMapping("/health")
    public ResponseEntity<ApiResponse<SystemHealthRes>> health() {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(ApiResponse.success(200, "Đã tải tình trạng hệ thống.", systemHealthService.snapshot()));
    }

    @GetMapping("/backups")
    public ResponseEntity<ApiResponse<List<BackupItemRes>>> listBackups() {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(ApiResponse.success(200, "Đã tải danh sách sao lưu.", systemBackupService.listBackups()));
    }

    @PostMapping("/backups")
    public ResponseEntity<ApiResponse<BackupItemRes>> createBackup(@RequestHeader("Idempotency-Key") UUID key) {
        BackupItemRes accepted = systemBackupService.startManualBackup(key);
        return ResponseEntity.accepted()
                .cacheControl(CacheControl.noStore())
                .body(ApiResponse.success(202, "Đã tiếp nhận yêu cầu sao lưu.", accepted));
    }

    @GetMapping("/backups/{id}")
    public ResponseEntity<ApiResponse<BackupItemRes>> backupStatus(@PathVariable Long id) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(ApiResponse.success(200, "Đã tải trạng thái sao lưu.", systemBackupService.getBackup(id)));
    }

    @GetMapping("/backups/restore-status")
    public ResponseEntity<ApiResponse<RestoreStatusRes>> restoreStatus(@RequestParam UUID operationId) {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(ApiResponse.success(200, "Đã tải trạng thái khôi phục.", systemBackupService.getRestoreStatus(operationId)));
    }

    @GetMapping("/backups/{id}/download")
    public ResponseEntity<Resource> downloadBackup(@PathVariable Long id) {
        BackupDownload download = systemBackupService.openDownload(id);
        HttpHeaders headers = new HttpHeaders();
        headers.setContentDisposition(ContentDisposition.attachment().filename(download.fileName()).build());
        headers.setCacheControl(CacheControl.noStore());
        headers.set("X-Content-Type-Options", "nosniff");
        return ResponseEntity.ok()
                .headers(headers)
                .contentLength(download.sizeBytes())
                .contentType(MediaType.APPLICATION_OCTET_STREAM)
                .body(download.resource());
    }

    @PostMapping("/backups/{id}/restore")
    public ResponseEntity<ApiResponse<RestoreStatusRes>> restoreBackup(
            @PathVariable Long id,
            @RequestHeader("Idempotency-Key") UUID key,
            @Valid @RequestBody RestoreBackupReq req) {
        RestoreStatusRes started = systemBackupService.startRestore(id, req, key);
        return ResponseEntity.status(HttpStatus.ACCEPTED)
                .cacheControl(CacheControl.noStore())
                .body(ApiResponse.success(202, "Đã bắt đầu khôi phục cơ sở dữ liệu.", started));
    }

    @DeleteMapping("/backups/{id}")
    public ResponseEntity<ApiResponse<Void>> deleteBackup(@PathVariable Long id) {
        systemBackupService.deleteBackup(id);
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(ApiResponse.success(200, "Đã xóa bản sao lưu.", null));
    }
}
