package com.springboot.fasearch.modules.system.controller;

import java.util.UUID;

import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.system.dto.response.RestoreStatusRes;
import com.springboot.fasearch.modules.system.service.SystemBackupService;
import com.springboot.fasearch.security.RestoreMaintenanceFilter;
import com.springboot.fasearch.shared.ApiResponse;

import lombok.RequiredArgsConstructor;

@RestController
@RequiredArgsConstructor
class RestoreProgressController {
    private final SystemBackupService backups;

    @GetMapping(RestoreMaintenanceFilter.PROGRESS_PATH)
    ResponseEntity<ApiResponse<RestoreStatusRes>> progress(
            @RequestHeader(name = "X-Restore-Status-Key", required = false) UUID key,
            @RequestHeader(name = HttpHeaders.AUTHORIZATION, required = false) String authorization) {
        if (authorization != null) {
            throw new AppException(ErrorCode.FORBIDDEN);
        }
        if (key == null) {
            throw new AppException(ErrorCode.UNAUTHORIZED);
        }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(ApiResponse.success(200, "Đã tải trạng thái khôi phục.", backups.getRestoreProgress(key)));
    }
}
