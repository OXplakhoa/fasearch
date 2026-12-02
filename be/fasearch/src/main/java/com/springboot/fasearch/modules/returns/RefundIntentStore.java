package com.springboot.fasearch.modules.returns;

import java.math.BigDecimal;
import java.util.UUID;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;

import lombok.RequiredArgsConstructor;

@Component
@RequiredArgsConstructor
public class RefundIntentStore {
    private final JdbcTemplate db;

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void begin(UUID key, long orderId, BigDecimal amount) {
        db.update("""
                INSERT INTO fasearch_system.refund_intent (request_key, order_id, amount)
                VALUES (?, ?, ?) ON CONFLICT DO NOTHING
                """, key, orderId, amount);
        if (!Boolean.TRUE.equals(db.queryForObject("""
                SELECT EXISTS (SELECT FROM fasearch_system.refund_intent
                    WHERE request_key = ? AND order_id = ? AND amount = ? AND completed_at IS NULL)
                """, Boolean.class, key, orderId, amount))) {
            throw new AppException(ErrorCode.DATA_CONFLICT);
        }
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void complete(UUID key) {
        if (db.update("""
                UPDATE fasearch_system.refund_intent SET completed_at = clock_timestamp()
                WHERE request_key = ? AND completed_at IS NULL
                """, key) != 1) {
            throw new AppException(ErrorCode.DATA_CONFLICT);
        }
    }
}
