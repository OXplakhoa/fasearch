package com.springboot.fasearch.modules.notification;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.springboot.fasearch.modules.notification.dto.request.BackInStockAlertSubscribeReq;
import com.springboot.fasearch.modules.notification.dto.request.BackInStockAlertTokenReq;
import com.springboot.fasearch.modules.notification.dto.response.BackInStockAlertRes;
import com.springboot.fasearch.shared.ApiResponse;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/v1/back-in-stock-alerts")
@RequiredArgsConstructor
public class BackInStockAlertController {

    private final BackInStockAlertService service;

    @PostMapping
    @ResponseStatus(HttpStatus.OK)
    public ApiResponse<BackInStockAlertRes> subscribe(
            @Valid @RequestBody BackInStockAlertSubscribeReq req,
            HttpServletRequest request) {
        return ApiResponse.success(200, "Đăng ký thông báo có hàng thành công.", service.subscribe(req, request));
    }

    @PostMapping("/confirm")
    @ResponseStatus(HttpStatus.OK)
    public ApiResponse<BackInStockAlertRes> confirm(@Valid @RequestBody BackInStockAlertTokenReq req) {
        return ApiResponse.success(200, "Xác nhận thông báo có hàng thành công.", service.confirm(req.getToken()));
    }

    @PostMapping("/unsubscribe")
    @ResponseStatus(HttpStatus.OK)
    public ApiResponse<BackInStockAlertRes> unsubscribe(@Valid @RequestBody BackInStockAlertTokenReq req) {
        return ApiResponse.success(200, "Đã hủy đăng ký thông báo có hàng.", service.unsubscribe(req.getToken()));
    }

    @GetMapping
    @PreAuthorize("hasRole('CUSTOMER')")
    @ResponseStatus(HttpStatus.OK)
    public ApiResponse<List<BackInStockAlertRes>> listMine(@RequestParam(required = false) Long productId) {
        return ApiResponse.success(200, "Lấy danh sách thông báo có hàng thành công.", service.listMine(productId));
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasRole('CUSTOMER')")
    @ResponseStatus(HttpStatus.OK)
    public ApiResponse<Boolean> cancelMine(@PathVariable Long id) {
        service.cancelMine(id);
        return ApiResponse.success(200, "Đã hủy thông báo có hàng.", true);
    }
}
