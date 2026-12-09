package com.springboot.fasearch.modules.sourcing.service;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.auth.repository.AccountRepository;
import com.springboot.fasearch.modules.payment.client.StripeCheckoutService;
import com.springboot.fasearch.modules.payment.entity.PaymentAttempt;
import com.springboot.fasearch.modules.payment.entity.PaymentAttemptStatus;
import com.springboot.fasearch.modules.payment.entity.PaymentPurpose;
import com.springboot.fasearch.modules.payment.entity.PaymentProvider;
import com.springboot.fasearch.modules.payment.repository.PaymentAttemptRepository;
import com.springboot.fasearch.security.SecurityUtils;

import lombok.extern.slf4j.Slf4j;

/**
 * Refund path for a paid Stripe deposit that could not become an Order (attempt REVIEW_REQUIRED).
 * Idempotent: one row per attempt in sourcing_deposit_refund, and the Stripe refund is reconciled by
 * its metadata key, so repeating the call (or retrying after a provider timeout) never refunds twice.
 * The Stripe call runs outside any DB transaction.
 */
@Slf4j
@Service
public class SourcingDepositRefundService {

    public record DepositAttemptRes(
            Long attemptId, Long quoteId, Integer quoteVersion, PaymentAttemptStatus status,
            BigDecimal amountVnd, LocalDateTime createdAt, String refundStatus) {}

    private final PaymentAttemptRepository attemptRepository;
    private final StripeCheckoutService stripe;
    private final AccountRepository accountRepository;
    private final JdbcTemplate db;
    private final TransactionTemplate tx;

    public SourcingDepositRefundService(
            PaymentAttemptRepository attemptRepository, StripeCheckoutService stripe,
            AccountRepository accountRepository, JdbcTemplate db, PlatformTransactionManager manager) {
        this.attemptRepository = attemptRepository;
        this.stripe = stripe;
        this.accountRepository = accountRepository;
        this.db = db;
        this.tx = new TransactionTemplate(manager);
    }

    public List<DepositAttemptRes> listForRequest(Long requestId) {
        return tx.execute(s -> attemptRepository.findBySourcingQuote_Request_Id(requestId).stream()
                .filter(a -> a.getStatus() == PaymentAttemptStatus.REVIEW_REQUIRED
                        || a.getStatus() == PaymentAttemptStatus.REFUNDED)
                .map(a -> toRes(a, refundStatus(a.getId())))
                .toList());
    }

    public DepositAttemptRes refund(Long attemptId, String reason) {
        Long actor = SecurityUtils.getCurrentUsername()
                .flatMap(accountRepository::findByUsername).map(a -> a.getId()).orElse(null);
        record Prepared(String sessionId, BigDecimal amount, boolean alreadyDone, DepositAttemptRes current) {}
        Prepared prepared = tx.execute(s -> {
            PaymentAttempt a = attemptRepository.findByIdForUpdate(attemptId)
                    .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy lần thanh toán."));
            if (a.getPaymentPurpose() != PaymentPurpose.SOURCING_DEPOSIT
                    || a.getProvider() != PaymentProvider.STRIPE || a.getSourcingQuote() == null) {
                throw new AppException(ErrorCode.INVALID_REQUEST, "Đây không phải lần thanh toán đặt cọc tìm hàng.");
            }
            if (a.getStatus() == PaymentAttemptStatus.REFUNDED) {
                return new Prepared(null, a.getAmount(), true, toRes(a, "REFUNDED"));
            }
            if (a.getStatus() != PaymentAttemptStatus.REVIEW_REQUIRED) {
                throw new AppException(ErrorCode.INVALID_REQUEST, "Chỉ hoàn cọc cho lần thanh toán đang chờ xử lý thủ công.");
            }
            String session = a.getProviderSessionId();
            if (session == null || session.isBlank()) {
                throw new AppException(ErrorCode.INVALID_REQUEST, "Thiếu mã phiên Stripe của lần thanh toán.");
            }
            db.update("""
                    INSERT INTO sourcing_deposit_refund (attempt_id, quote_id, request_id, amount_vnd, status, reason, requested_by_account_id)
                    VALUES (?, ?, ?, ?, 'PENDING', ?, ?)
                    ON CONFLICT (attempt_id) DO NOTHING
                    """, a.getId(), a.getSourcingQuote().getId(), a.getSourcingQuote().getRequest().getId(),
                    a.getAmount(), reason == null || reason.isBlank() ? null : reason.trim(), actor);
            return new Prepared(session, a.getAmount(), false, null);
        });
        if (prepared.alreadyDone()) {
            return prepared.current();
        }
        String refundId = stripe.refundSession(
                prepared.sessionId(), prepared.amount(), prepared.amount(), "sdep-" + attemptId);
        return tx.execute(s -> {
            PaymentAttempt a = attemptRepository.findByIdForUpdate(attemptId).orElseThrow();
            db.update("""
                    UPDATE sourcing_deposit_refund SET status = 'REFUNDED', provider_refund_id = ?, refunded_at = NOW()
                    WHERE attempt_id = ?
                    """, refundId, attemptId);
            a.setStatus(PaymentAttemptStatus.REFUNDED);
            a.setUpdatedAt(LocalDateTime.now());
            attemptRepository.save(a);
            return toRes(a, "REFUNDED");
        });
    }

    private String refundStatus(Long attemptId) {
        return db.queryForList("SELECT status FROM sourcing_deposit_refund WHERE attempt_id = ?", String.class, attemptId)
                .stream().findFirst().orElse(null);
    }

    private static DepositAttemptRes toRes(PaymentAttempt a, String refundStatus) {
        return new DepositAttemptRes(
                a.getId(),
                a.getSourcingQuote() == null ? null : a.getSourcingQuote().getId(),
                a.getSourcingQuote() == null ? null : a.getSourcingQuote().getVersionNo(),
                a.getStatus(), a.getAmount(), a.getCreatedAt(), refundStatus);
    }
}
