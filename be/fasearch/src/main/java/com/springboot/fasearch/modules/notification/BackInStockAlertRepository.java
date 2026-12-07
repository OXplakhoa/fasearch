package com.springboot.fasearch.modules.notification;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface BackInStockAlertRepository extends JpaRepository<BackInStockAlert, Long> {

    @Query(value = """
            SELECT * FROM back_in_stock_alert
            WHERE sku_id = :skuId AND lower(email) = lower(:email)
              AND status IN ('PENDING_CONFIRM', 'ACTIVE')
            FOR UPDATE
            """, nativeQuery = true)
    Optional<BackInStockAlert> findOpenForUpdate(@Param("skuId") Long skuId, @Param("email") String email);

    @Query(value = """
            SELECT * FROM back_in_stock_alert
            WHERE confirm_token_hash = :hash AND status = 'PENDING_CONFIRM'
            FOR UPDATE
            """, nativeQuery = true)
    Optional<BackInStockAlert> findPendingByConfirmHashForUpdate(@Param("hash") String hash);

    @Query(value = """
            SELECT * FROM back_in_stock_alert
            WHERE unsubscribe_token = :token
            FOR UPDATE
            """, nativeQuery = true)
    Optional<BackInStockAlert> findByUnsubscribeTokenForUpdate(@Param("token") String token);

    @Query(value = """
            SELECT * FROM back_in_stock_alert
            WHERE account_id = :accountId
              AND (:productId IS NULL OR product_id = :productId)
            ORDER BY created_at DESC, id DESC
            """, nativeQuery = true)
    List<BackInStockAlert> findByAccountIdOrderByCreatedAtDesc(
            @Param("accountId") Long accountId,
            @Param("productId") Long productId);

    @Query(value = """
            SELECT sku_id, COUNT(*) FROM back_in_stock_alert
            WHERE sku_id IN (:skuIds) AND status = 'ACTIVE' AND expires_at > now()
            GROUP BY sku_id
            """, nativeQuery = true)
    List<Object[]> countActiveBySkuIdIn(@Param("skuIds") Collection<Long> skuIds);

    @Modifying
    @Query(value = """
            UPDATE back_in_stock_alert
            SET status = 'EXPIRED', confirm_token_hash = NULL, updated_at = now()
            WHERE status IN ('PENDING_CONFIRM', 'ACTIVE') AND expires_at <= now()
            """, nativeQuery = true)
    int expireOverdueAlerts();

    /** Most recent confirmation email time for this variant+email across all alert states. */
    @Query(value = """
            SELECT MAX(confirm_sent_at) FROM back_in_stock_alert
            WHERE sku_id = :skuId AND lower(email) = lower(:email)
            """, nativeQuery = true)
    java.time.OffsetDateTime findLatestConfirmSentAt(@Param("skuId") Long skuId, @Param("email") String email);
}
