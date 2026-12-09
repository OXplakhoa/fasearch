package com.springboot.fasearch.modules.order.dto.response;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

import com.springboot.fasearch.common.enums.OrderStatus;
import com.springboot.fasearch.common.enums.PaymentMethodType;
import com.springboot.fasearch.common.enums.PaymentStatus;
import com.springboot.fasearch.modules.order.entity.CheckoutPaymentMode;

import com.springboot.fasearch.modules.order.entity.FulfillmentStop;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class OrderDetailRes {

    private Long orderId;
    private String orderCode;
    private OrderStatus status;
    private OrderCustomerRes customer;
    private String deliveryAddress;
    private String note;
    private List<OrderStatusEventRes> statusHistory;
    private List<OrderItemRes> items;
    private String tierName;
    private BigDecimal tierDiscountPercent;
    private BigDecimal tierDiscount;
    private BigDecimal tierShippingDiscount;
    private BigDecimal subTotal;
    private BigDecimal discountAmount;
    private Integer redeemedPoints;
    private BigDecimal pointsDiscount;
    private Long loyaltyPolicyId;
    private Long loyaltyPolicyVersion;
    private BigDecimal redeemCurrencyPerPointSnapshot;
    private Integer earnedPoints;
    private Long voucherId;
    private String voucherCode;
    private String voucherCampaignName;
    private Long voucherCampaignVersion;
    private BigDecimal shippingFee;
    private BigDecimal totalAmount;
    /** VAT 10% already contained in totalAmount (shipping included). */
    private BigDecimal vatAmount;
    private BigDecimal paidAmount;
    private BigDecimal refundedAmount;
    private PaymentStatus paymentStatus;
    private PaymentMethodType paymentMethod;
    /** Payment mode locked at checkout (COD|STRIPE|VNPAY); null for legacy orders that accept any channel. */
    private CheckoutPaymentMode checkoutPaymentMode;
    private AdminActions adminActions;
    private FulfillmentStop fulfillmentStop;
    private Long fulfillmentRefundId;

    public record AdminActions(boolean collectCash, boolean complete, boolean dispatch,
            boolean reconcileCash, boolean cancel, FulfillmentStop stop) {}
    private LocalDateTime createdAt;
    private Double deliveryLatitude;
    private Double deliveryLongitude;
    private Double distanceKm;
    private String shippingMethod;
    private Long sourcingRequestId;
    private Long sourcingQuoteId;
    private BigDecimal depositPaidAmount;
    private BigDecimal remainingCodAmount;

}
