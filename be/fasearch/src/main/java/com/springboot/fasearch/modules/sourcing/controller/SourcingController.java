package com.springboot.fasearch.modules.sourcing.controller;

import java.util.concurrent.TimeUnit;

import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import com.springboot.fasearch.modules.payment.dto.response.ProviderCheckoutRes;
import com.springboot.fasearch.modules.product.service.interfaces.ImageData;
import com.springboot.fasearch.modules.sourcing.dto.SourcingCloseReq;
import com.springboot.fasearch.modules.sourcing.dto.SourcingDepositAcceptReq;
import com.springboot.fasearch.modules.sourcing.dto.SourcingMessageCreateReq;
import com.springboot.fasearch.modules.sourcing.dto.SourcingQuoteDeclineReq;
import com.springboot.fasearch.modules.sourcing.dto.SourcingRequestCreateReq;
import com.springboot.fasearch.modules.sourcing.dto.SourcingResponses.SourcingImageUploadRes;
import com.springboot.fasearch.modules.sourcing.dto.SourcingResponses.SourcingMessageRes;
import com.springboot.fasearch.modules.sourcing.dto.SourcingResponses.SourcingRequestDetailRes;
import com.springboot.fasearch.modules.sourcing.dto.SourcingResponses.SourcingRequestSummaryRes;
import com.springboot.fasearch.modules.sourcing.entity.SourcingRequestStatus;
import com.springboot.fasearch.modules.sourcing.service.SourcingImageService;
import com.springboot.fasearch.modules.sourcing.service.SourcingService;
import com.springboot.fasearch.shared.ApiResponse;
import com.springboot.fasearch.shared.PageResponse;

import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/v1/sourcing")
@RequiredArgsConstructor
@SecurityRequirement(name = "BearerAuth")
public class SourcingController {

    private final SourcingService sourcingService;
    private final SourcingImageService imageService;
    private final com.springboot.fasearch.modules.auth.service.impl.InMemoryRateLimiter rateLimiter;

    @PostMapping(value = "/images", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasRole('CUSTOMER') or hasAuthority('PERM_SOURCING_HANDLE') or hasAuthority('PERM_QUOTE_APPROVE')")
    public ApiResponse<SourcingImageUploadRes> uploadImage(@RequestParam("file") MultipartFile file) {
        // Decoding images is the most expensive thing a customer can trigger: cap uploads per account per hour.
        rateLimiter.check("sourcing-upload:" + com.springboot.fasearch.security.SecurityUtils.getCurrentUsername()
                .orElse("anonymous"), 60);
        String imageUrl = imageService.uploadImage(file);
        return ApiResponse.success(201, "Tải ảnh thành công", new SourcingImageUploadRes(imageUrl));
    }

    @GetMapping("/images/{fileName}")
    @PreAuthorize("hasRole('CUSTOMER') or hasAuthority('PERM_SOURCING_HANDLE') or hasAuthority('PERM_QUOTE_APPROVE') or hasAuthority('PERM_ORDER_VIEW')")
    public ResponseEntity<byte[]> serveImage(@PathVariable String fileName) {
        ImageData data = imageService.serveImage(fileName);
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(data.contentType()))
                .cacheControl(CacheControl.maxAge(30, TimeUnit.DAYS).cachePrivate())
                .header("X-Content-Type-Options", "nosniff")
                .body(data.bytes());
    }

    @PostMapping("/requests")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasRole('CUSTOMER')")
    public ApiResponse<SourcingRequestDetailRes> createRequest(@Valid @RequestBody SourcingRequestCreateReq req) {
        return ApiResponse.success(201, "Gửi yêu cầu tìm hàng thành công", sourcingService.createRequest(req));
    }

    @GetMapping("/requests")
    @PreAuthorize("hasRole('CUSTOMER')")
    public ApiResponse<PageResponse<SourcingRequestSummaryRes>> listMyRequests(
            @RequestParam(required = false) SourcingRequestStatus status,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size) {
        return ApiResponse.success(200, "Lấy danh sách yêu cầu tìm hàng thành công",
                sourcingService.listCustomerRequests(status, page, size));
    }

    @GetMapping("/requests/{id}")
    @PreAuthorize("hasRole('CUSTOMER')")
    public ApiResponse<SourcingRequestDetailRes> getMyRequest(@PathVariable Long id) {
        return ApiResponse.success(200, "Lấy chi tiết yêu cầu tìm hàng thành công",
                sourcingService.getCustomerRequest(id));
    }

    @PostMapping("/requests/{id}/messages")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasRole('CUSTOMER')")
    public ApiResponse<SourcingMessageRes> postMyMessage(
            @PathVariable Long id, @Valid @RequestBody SourcingMessageCreateReq req) {
        return ApiResponse.success(201, "Gửi tin nhắn thành công",
                sourcingService.postCustomerMessage(id, req));
    }

    @PostMapping("/requests/{id}/cancel")
    @PreAuthorize("hasRole('CUSTOMER')")
    public ApiResponse<SourcingRequestDetailRes> cancelMyRequest(
            @PathVariable Long id, @Valid @RequestBody(required = false) SourcingCloseReq req) {
        return ApiResponse.success(200, "Đã hủy yêu cầu tìm hàng",
                sourcingService.cancelByCustomer(id, req));
    }

    @PostMapping("/requests/{id}/quotes/{quoteId}/accept")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasRole('CUSTOMER')")
    public ApiResponse<ProviderCheckoutRes> acceptQuoteAndPayDeposit(
            @PathVariable Long id,
            @PathVariable Long quoteId,
            @Valid @RequestBody(required = false) SourcingDepositAcceptReq req) {
        return ApiResponse.success(201, "Tạo phiên thanh toán đặt cọc thành công",
                sourcingService.acceptQuoteAndStartDeposit(id, quoteId, req));
    }

    @PostMapping("/requests/{id}/quotes/{quoteId}/decline")
    @PreAuthorize("hasRole('CUSTOMER')")
    public ApiResponse<SourcingRequestDetailRes> declineQuote(
            @PathVariable Long id,
            @PathVariable Long quoteId,
            @Valid @RequestBody(required = false) SourcingQuoteDeclineReq req) {
        return ApiResponse.success(200, "Đã từ chối báo giá",
                sourcingService.declineQuote(id, quoteId, req));
    }
}
