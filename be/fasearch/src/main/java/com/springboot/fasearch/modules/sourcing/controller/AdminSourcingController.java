package com.springboot.fasearch.modules.sourcing.controller;

import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.springboot.fasearch.modules.sourcing.dto.SourcingCloseReq;
import com.springboot.fasearch.modules.sourcing.dto.SourcingMessageCreateReq;
import com.springboot.fasearch.modules.sourcing.dto.SourcingQuoteDraftReq;
import com.springboot.fasearch.modules.sourcing.dto.SourcingResponses.SourcingMessageRes;
import com.springboot.fasearch.modules.sourcing.dto.SourcingResponses.SourcingQuoteRes;
import com.springboot.fasearch.modules.sourcing.dto.SourcingResponses.SourcingRequestDetailRes;
import com.springboot.fasearch.modules.sourcing.dto.SourcingResponses.SourcingRequestSummaryRes;
import com.springboot.fasearch.modules.sourcing.dto.SourcingResponses.SourcingSettingsRes;
import com.springboot.fasearch.modules.sourcing.dto.SourcingSettingUpdateReq;
import com.springboot.fasearch.modules.sourcing.entity.SourcingRequestStatus;
import com.springboot.fasearch.modules.sourcing.service.SourcingService;
import com.springboot.fasearch.shared.ApiResponse;
import com.springboot.fasearch.shared.PageResponse;

import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/v1/admin/sourcing")
@RequiredArgsConstructor
@SecurityRequirement(name = "BearerAuth")
public class AdminSourcingController {

    private final SourcingService sourcingService;
    private final com.springboot.fasearch.modules.sourcing.service.SourcingDepositRefundService refundService;

    @GetMapping("/requests")
    @PreAuthorize("hasAnyAuthority('PERM_SOURCING_HANDLE', 'PERM_QUOTE_APPROVE')")
    public ApiResponse<PageResponse<SourcingRequestSummaryRes>> listRequests(
            @RequestParam(required = false) SourcingRequestStatus status,
            @RequestParam(required = false) String keyword,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.success(200, "Lấy danh sách yêu cầu tìm hàng thành công",
                sourcingService.listAdminRequests(status, keyword, page, size));
    }

    @GetMapping("/requests/{id}")
    @PreAuthorize("hasAnyAuthority('PERM_SOURCING_HANDLE', 'PERM_QUOTE_APPROVE')")
    public ApiResponse<SourcingRequestDetailRes> getRequest(@PathVariable Long id) {
        return ApiResponse.success(200, "Lấy chi tiết yêu cầu tìm hàng thành công",
                sourcingService.getAdminRequest(id));
    }

    @PostMapping("/requests/{id}/messages")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('PERM_SOURCING_HANDLE')")
    public ApiResponse<SourcingMessageRes> postMessage(
            @PathVariable Long id, @Valid @RequestBody SourcingMessageCreateReq req) {
        return ApiResponse.success(201, "Gửi tin nhắn thành công",
                sourcingService.postStaffMessage(id, req));
    }

    @PostMapping("/requests/{id}/close")
    @PreAuthorize("hasAuthority('PERM_SOURCING_HANDLE')")
    public ApiResponse<SourcingRequestDetailRes> closeRequest(
            @PathVariable Long id, @Valid @RequestBody(required = false) SourcingCloseReq req) {
        return ApiResponse.success(200, "Đã đóng yêu cầu tìm hàng",
                sourcingService.closeByStaff(id, req));
    }

    @PostMapping("/requests/{id}/mark-ordered")
    @PreAuthorize("hasAuthority('PERM_SOURCING_HANDLE')")
    public ApiResponse<SourcingRequestDetailRes> markOrdered(@PathVariable Long id) {
        return ApiResponse.success(200, "Đã cập nhật trạng thái đã đặt hàng",
                sourcingService.markOrdered(id));
    }

    @PostMapping("/requests/{id}/quotes")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('PERM_SOURCING_HANDLE')")
    public ApiResponse<SourcingQuoteRes> draftQuote(
            @PathVariable Long id, @Valid @RequestBody SourcingQuoteDraftReq req) {
        return ApiResponse.success(201, "Tạo nháp báo giá thành công",
                sourcingService.draftQuote(id, req));
    }

    @PutMapping("/quotes/{quoteId}")
    @PreAuthorize("hasAuthority('PERM_SOURCING_HANDLE')")
    public ApiResponse<SourcingQuoteRes> updateDraftQuote(
            @PathVariable Long quoteId, @Valid @RequestBody SourcingQuoteDraftReq req) {
        return ApiResponse.success(200, "Cập nhật nháp báo giá thành công",
                sourcingService.updateDraftQuote(quoteId, req));
    }

    @PostMapping("/quotes/{quoteId}/approve")
    @PreAuthorize("hasAuthority('PERM_QUOTE_APPROVE')")
    public ApiResponse<SourcingQuoteRes> approveQuote(
            @PathVariable Long quoteId,
            @Valid @RequestBody com.springboot.fasearch.modules.sourcing.dto.SourcingQuoteApproveReq req) {
        return ApiResponse.success(200, "Đã duyệt và gửi báo giá cho khách hàng",
                sourcingService.approveQuote(quoteId, req.getDraftRevision()));
    }

    @GetMapping("/requests/{id}/deposit-attempts")
    @PreAuthorize("hasAuthority('PERM_QUOTE_APPROVE')")
    public ApiResponse<java.util.List<com.springboot.fasearch.modules.sourcing.service.SourcingDepositRefundService.DepositAttemptRes>> depositAttempts(
            @PathVariable Long id) {
        return ApiResponse.success(200, "Lấy danh sách lần đặt cọc cần xử lý thành công",
                refundService.listForRequest(id));
    }

    @PostMapping("/deposit-attempts/{attemptId}/refund")
    @PreAuthorize("hasAuthority('PERM_QUOTE_APPROVE')")
    public ApiResponse<com.springboot.fasearch.modules.sourcing.service.SourcingDepositRefundService.DepositAttemptRes> refundDeposit(
            @PathVariable Long attemptId,
            @Valid @RequestBody(required = false) SourcingCloseReq req) {
        return ApiResponse.success(200, "Đã hoàn tiền đặt cọc",
                refundService.refund(attemptId, req == null ? null : req.getReason()));
    }

    @GetMapping("/settings")
    @PreAuthorize("hasAnyAuthority('PERM_SOURCING_HANDLE', 'PERM_QUOTE_APPROVE')")
    public ApiResponse<SourcingSettingsRes> getSettings() {
        return ApiResponse.success(200, "Lấy cấu hình đặt cọc thành công",
                sourcingService.getSettings());
    }

    @PutMapping("/settings")
    @PreAuthorize("hasRole('OWNER')")
    public ApiResponse<SourcingSettingsRes> updateSettings(@Valid @RequestBody SourcingSettingUpdateReq req) {
        return ApiResponse.success(200, "Cập nhật tỷ lệ đặt cọc thành công",
                sourcingService.updateDepositPercent(req.getDepositPercent()));
    }
}
