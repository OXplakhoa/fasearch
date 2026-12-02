package com.springboot.fasearch.modules.khuyenmai.repository;

import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.springboot.fasearch.modules.khuyenmai.entity.VoucherUsage;

import jakarta.persistence.LockModeType;

public interface VoucherUsageRepository extends JpaRepository<VoucherUsage, Long> {
    @Query(value = """
            SELECT count(*)
            FROM su_dung_voucher u
            JOIN ma_giam_gia v ON v.ma_voucher = u.ma_voucher
            JOIN don_hang o ON o.ma_don_hang = u.ma_don_hang
            WHERE v.ma_km = :campaignId AND o.ma_kh = :customerId
                AND u.trang_thai IN ('HELD', 'CONSUMED')
            """, nativeQuery = true)
    long countCustomerUses(Long campaignId, Long customerId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select u from VoucherUsage u where u.orderId = :orderId")
    Optional<VoucherUsage> findByOrderIdForUpdate(@Param("orderId") Long orderId);
}
