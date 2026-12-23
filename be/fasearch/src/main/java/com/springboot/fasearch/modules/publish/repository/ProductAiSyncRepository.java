package com.springboot.fasearch.modules.publish.repository;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.springboot.fasearch.modules.publish.entity.AiSyncStatus;
import com.springboot.fasearch.modules.publish.entity.ProductAiSync;

import jakarta.persistence.LockModeType;

public interface ProductAiSyncRepository extends JpaRepository<ProductAiSync, Long> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select s from ProductAiSync s where s.productId = :productId")
    Optional<ProductAiSync> findByIdForUpdate(@Param("productId") Long productId);

    List<ProductAiSync> findByStatus(AiSyncStatus status);

    List<ProductAiSync> findTop20ByStatusOrderByUpdatedAtAsc(AiSyncStatus status);

    @Modifying(flushAutomatically = true, clearAutomatically = false)
    @Query(value = """
            INSERT INTO product_ai_sync (ma_sp, phien_ban, trang_thai, so_lan_thu, lan_cap_nhat_cuoi, loi_cuoi, operation)
            VALUES (:productId, :version, 'PENDING', 0, NOW(), NULL, :operation)
            ON CONFLICT (ma_sp) DO UPDATE
            SET phien_ban = CASE
                    WHEN EXCLUDED.phien_ban >= product_ai_sync.phien_ban THEN EXCLUDED.phien_ban
                    ELSE product_ai_sync.phien_ban
                END,
                operation = CASE
                    WHEN EXCLUDED.phien_ban >= product_ai_sync.phien_ban THEN EXCLUDED.operation
                    ELSE product_ai_sync.operation
                END,
                trang_thai = 'PENDING',
                loi_cuoi = NULL,
                lan_cap_nhat_cuoi = NOW()
            """, nativeQuery = true)
    void upsertJob(@Param("productId") Long productId,
                   @Param("version") Long version,
                   @Param("operation") String operation);

    @Modifying(flushAutomatically = true, clearAutomatically = false)
    @Query(value = """
            INSERT INTO product_ai_sync (ma_sp, phien_ban, trang_thai, so_lan_thu, lan_cap_nhat_cuoi, loi_cuoi, operation)
            VALUES (:productId, :version, 'PENDING', 0, NOW(), NULL, :operation)
            ON CONFLICT (ma_sp) DO UPDATE
            SET phien_ban = GREATEST(product_ai_sync.phien_ban, EXCLUDED.phien_ban),
                operation = EXCLUDED.operation,
                trang_thai = 'PENDING',
                loi_cuoi = NULL,
                lan_cap_nhat_cuoi = NOW()
            WHERE NOT (
                product_ai_sync.operation = EXCLUDED.operation
                AND product_ai_sync.trang_thai IN ('PENDING', 'RUNNING')
            )
            """, nativeQuery = true)
    int upsertIfNotInFlight(@Param("productId") Long productId,
                            @Param("version") Long version,
                            @Param("operation") String operation);
}
