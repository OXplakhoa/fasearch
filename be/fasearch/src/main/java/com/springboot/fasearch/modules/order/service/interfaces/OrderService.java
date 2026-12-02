package com.springboot.fasearch.modules.order.service.interfaces;

import java.time.LocalDate;


import org.springframework.data.domain.Pageable;

import com.springboot.fasearch.common.enums.OrderStatus;
import com.springboot.fasearch.modules.order.dto.request.CheckoutReq;
import com.springboot.fasearch.modules.khuyenmai.dto.request.CartQuoteRequest;
import com.springboot.fasearch.modules.khuyenmai.dto.response.CartQuoteResponse;
import com.springboot.fasearch.modules.order.dto.request.OrderCancelReq;
import com.springboot.fasearch.modules.order.dto.request.OrderStatusUpdateReq;
import com.springboot.fasearch.modules.order.dto.request.PosDraftOrderReq;
import com.springboot.fasearch.modules.order.dto.request.ShippingFeeCalcReq;
import com.springboot.fasearch.modules.order.dto.response.OrderDetailRes;
import com.springboot.fasearch.modules.order.dto.response.OrderRes;
import com.springboot.fasearch.modules.order.dto.response.PosCustomerRes;
import com.springboot.fasearch.modules.order.dto.response.ShippingFeeRes;
import com.springboot.fasearch.shared.PageResponse;

public interface OrderService {

    OrderRes checkout(CheckoutReq req);

    PageResponse<OrderRes> getOrders(
            Pageable pageable,
            OrderStatus status,
            String orderCode,
            String customerPhone,
            LocalDate startDate,
            LocalDate endDate,
            String keyword,
            Long customerId);

    default PageResponse<OrderRes> getOrders(
            Pageable pageable,
            OrderStatus status,
            String orderCode,
            String customerPhone,
            LocalDate startDate,
            LocalDate endDate,
            String keyword) {
        return getOrders(pageable, status, orderCode, customerPhone, startDate, endDate, keyword, null);
    }

    OrderDetailRes getOrderById(Long id);

    OrderDetailRes updateOrderStatus(Long id, OrderStatusUpdateReq req);

    OrderDetailRes cancelOrder(Long id, OrderCancelReq req);

    OrderDetailRes createPosDraftOrder(PosDraftOrderReq req);

    CartQuoteResponse quotePosOrder(Long orderId, CartQuoteRequest req);

    PageResponse<OrderDetailRes> getPosDraftOrders(int page);

    OrderDetailRes getPosDraft(Long id);

    OrderDetailRes getPosReceipt(Long id);

    OrderDetailRes cancelPosDraft(Long id, OrderCancelReq req);

    PosCustomerRes findPosCustomer(String phone);

    ShippingFeeRes calculateShippingFee(ShippingFeeCalcReq req);
}
