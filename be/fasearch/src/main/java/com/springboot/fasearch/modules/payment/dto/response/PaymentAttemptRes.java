package com.springboot.fasearch.modules.payment.dto.response;

import java.math.BigDecimal;
import java.time.LocalDateTime;

import com.springboot.fasearch.modules.payment.entity.PaymentAttemptStatus;
import com.springboot.fasearch.modules.payment.entity.PaymentProvider;
import com.springboot.fasearch.modules.payment.entity.PaymentPurpose;

import lombok.Builder;
import lombok.Getter;

@Getter
@Builder
public class PaymentAttemptRes {
    private Long id;
    private Long orderId;
    private PaymentPurpose purpose;
    private Long sourcingQuoteId;
    private Long sourcingRequestId;
    private String sourcingRequestCode;
    private PaymentProvider provider;
    private PaymentAttemptStatus status;
    private BigDecimal amount;
    private String currency;
    private String providerReference;
    private String checkoutUrl;
    private LocalDateTime createdAt;
    private LocalDateTime expiresAt;
}
