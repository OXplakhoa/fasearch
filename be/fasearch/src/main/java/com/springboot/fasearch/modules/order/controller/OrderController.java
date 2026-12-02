package com.springboot.fasearch.modules.order.controller;

import java.time.LocalDate;

import org.springdoc.core.annotations.ParameterObject;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.web.PageableDefault;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.springboot.fasearch.common.enums.OrderStatus;
import com.springboot.fasearch.modules.order.dto.request.CheckoutReq;
import com.springboot.fasearch.modules.khuyenmai.dto.request.CartQuoteRequest;
import com.springboot.fasearch.modules.khuyenmai.dto.response.CartQuoteResponse;
import com.springboot.fasearch.modules.order.dto.request.OrderCancelReq;
import com.springboot.fasearch.modules.order.dto.request.OrderStatusUpdateReq;
import com.springboot.fasearch.modules.order.dto.request.PosDraftOrderReq;
import com.springboot.fasearch.modules.order.dto.request.ShippingFeeCalcReq;
import com.springboot.fasearch.modules.order.service.impl.OrderServiceImpl;
import com.springboot.fasearch.modules.order.dto.response.OrderDetailRes;
import com.springboot.fasearch.modules.order.dto.response.OrderRes;
import com.springboot.fasearch.modules.order.dto.response.PosCustomerRes;
import com.springboot.fasearch.modules.order.dto.response.ShippingFeeRes;
import com.springboot.fasearch.modules.order.service.interfaces.OrderService;
import com.springboot.fasearch.shared.ApiResponse;
import com.springboot.fasearch.shared.PageResponse;

import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/v1/orders")
@RequiredArgsConstructor
@SecurityRequirement(name = "BearerAuth")
public class OrderController {

    private final OrderService orderService;
    private final com.springboot.fasearch.modules.order.service.interfaces.CartService cartService;

    @PostMapping("/checkout")
    @PreAuthorize("hasRole('CUSTOMER')")
    public ResponseEntity<ApiResponse<OrderRes>> checkout(@Valid @RequestBody CheckoutReq req) {
        OrderRes result = orderService.checkout(req);
        int code = Boolean.TRUE.equals(result.getReplayed()) ? 200 : 201;
        return ResponseEntity.status(code).body(ApiResponse.success(code, "Tạo đơn hàng thành công", result));
    }

    @GetMapping
    @ResponseStatus(HttpStatus.OK)
    @PreAuthorize("hasRole('CUSTOMER') or hasAuthority('PERM_ORDER_VIEW')")
    public ApiResponse<PageResponse<OrderRes>> getOrders(
            @ParameterObject @PageableDefault(page = 0, size = 10, sort = "orderDate", direction = Sort.Direction.DESC) Pageable pageable,
            @RequestParam(required = false) OrderStatus status,
            @RequestParam(required = false) String orderCode,
            @RequestParam(required = false) String customerPhone,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate startDate,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate endDate,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) Long customerId) {
        PageResponse<OrderRes> result = orderService.getOrders(pageable, status, orderCode, customerPhone,
                startDate, endDate, keyword, customerId);
        return ApiResponse.success(200, "Lấy danh sách đơn hàng thành công", result);
    }

    @PostMapping("/pos/draft")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('PERM_POS_USE')")
    public ApiResponse<OrderDetailRes> createPosDraftOrder(@Valid @RequestBody PosDraftOrderReq req) {
        OrderDetailRes result = orderService.createPosDraftOrder(req);
        return ApiResponse.success(201, "Tạm lưu đơn hàng tại quầy POS thành công", result);
    }

    @PostMapping("/pos/{orderId}/quote")
    @PreAuthorize("hasAuthority('PERM_POS_USE')")
    public ResponseEntity<ApiResponse<CartQuoteResponse>> quotePosOrder(@PathVariable Long orderId,
            @Valid @RequestBody CartQuoteRequest req) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(
                ApiResponse.success(200, "POS quote calculated", orderService.quotePosOrder(orderId, req)));
    }

    @GetMapping("/pos/drafts")
    @ResponseStatus(HttpStatus.OK)
    @PreAuthorize("hasAuthority('PERM_POS_USE')")
    public ResponseEntity<ApiResponse<PageResponse<OrderDetailRes>>> getPosDraftOrders(
            @RequestParam(defaultValue = "0") int page) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(
                ApiResponse.success(200, "Lấy danh sách nháp POS thành công", orderService.getPosDraftOrders(page)));
    }

    @GetMapping("/pos/drafts/{id}")
    @PreAuthorize("hasAuthority('PERM_POS_USE')")
    public ResponseEntity<ApiResponse<OrderDetailRes>> getPosDraft(@PathVariable Long id) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(
                ApiResponse.success(200, "Lấy nháp POS thành công", orderService.getPosDraft(id)));
    }

    @PostMapping("/pos/drafts/{id}/cancel")
    @PreAuthorize("hasAuthority('PERM_POS_USE')")
    public ApiResponse<OrderDetailRes> cancelPosDraft(@PathVariable Long id, @Valid @RequestBody OrderCancelReq req) {
        return ApiResponse.success(200, "Đã hủy nháp POS", orderService.cancelPosDraft(id, req));
    }

    @GetMapping("/pos/receipts/{id}")
    @PreAuthorize("hasAuthority('PERM_POS_USE')")
    public ResponseEntity<ApiResponse<OrderDetailRes>> getPosReceipt(@PathVariable Long id) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(
                ApiResponse.success(200, "Lấy hóa đơn POS thành công", orderService.getPosReceipt(id)));
    }

    @GetMapping("/pos/customers")
    @PreAuthorize("hasAuthority('PERM_POS_USE')")
    public ResponseEntity<ApiResponse<PosCustomerRes>> findPosCustomer(@RequestParam String phone) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(
                ApiResponse.success(200, "Tìm khách POS thành công", orderService.findPosCustomer(phone)));
    }

    @PostMapping("/calculate-shipping-fee")
    @ResponseStatus(HttpStatus.OK)
    @PreAuthorize("hasRole('CUSTOMER')")
    public ApiResponse<ShippingFeeRes> calculateShippingFee(@Valid @RequestBody ShippingFeeCalcReq req) {
        boolean fromItems = req.getSelectedSkuIds() != null || req.getDemoItems() != null;
        boolean estimateOnly = Boolean.TRUE.equals(req.getEstimateOnly()) && !fromItems;
        long units = estimateOnly
                ? (req.getQuantity() != null ? req.getQuantity() : 1L)
                : cartService.selectedUnitCount(req.getSelectedSkuIds(), req.getDemoItems());
        // The client weight is never trusted: it is derived from the items, like placeOrder does.
        req.setTotalWeightGram((int) Math.min(Integer.MAX_VALUE, OrderServiceImpl.weightGram(units)));
        ShippingFeeRes result = orderService.calculateShippingFee(req);
        if (!estimateOnly) {
            CartQuoteRequest voucher = new CartQuoteRequest();
            voucher.setVoucherCode(req.getVoucherCode());
            voucher.setSelectedSkuIds(req.getSelectedSkuIds());
            voucher.setDemoItems(req.getDemoItems());
            CartQuoteResponse quote = cartService.quote(voucher);
            if (quote != null) {
                if (quote.isTierFreeShipping()) {
                    result.setTierName(quote.getTierName());
                    result.setTierDiscountPercent(quote.getTierDiscountPercent());
                    result.setTierShippingDiscount(result.getShippingFee());
                }
                if (quote.isTierFreeShipping() || Boolean.TRUE.equals(quote.getFreeShipping())) {
                    result.setShippingDiscount(result.getShippingFee());
                    result.setShippingFee(java.math.BigDecimal.ZERO);
                }
            }
        }
        return ApiResponse.success(200, "Tính phí vận chuyển thành công", result);
    }

    @GetMapping("/{id}")
    @ResponseStatus(HttpStatus.OK)
    @PreAuthorize("hasRole('CUSTOMER') or hasAuthority('PERM_ORDER_VIEW')")
    public ApiResponse<OrderDetailRes> getOrderById(@PathVariable Long id) {
        OrderDetailRes result = orderService.getOrderById(id);
        return ApiResponse.success(200, "Lấy chi tiết đơn hàng thành công", result);
    }

    @PatchMapping("/{id}/status")
    @ResponseStatus(HttpStatus.OK)
    @PreAuthorize("hasAuthority('PERM_ORDER_UPDATE_STATUS')")
    public ApiResponse<OrderDetailRes> updateOrderStatus(
            @PathVariable Long id,
            @Valid @RequestBody OrderStatusUpdateReq req) {
        OrderDetailRes result = orderService.updateOrderStatus(id, req);
        return ApiResponse.success(200, "Cập nhật trạng thái đơn hàng thành công", result);
    }

    @PostMapping("/{id}/cancel")
    @ResponseStatus(HttpStatus.OK)
    @PreAuthorize("hasRole('CUSTOMER') or hasAuthority('PERM_ORDER_CANCEL')")
    public ApiResponse<OrderDetailRes> cancelOrder(
            @PathVariable Long id,
            @Valid @RequestBody OrderCancelReq req) {
        OrderDetailRes result = orderService.cancelOrder(id, req);
        return ApiResponse.success(200, "Hủy đơn hàng thành công", result);
    }
}
