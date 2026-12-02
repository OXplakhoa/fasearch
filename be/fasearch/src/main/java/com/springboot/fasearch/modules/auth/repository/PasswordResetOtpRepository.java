package com.springboot.fasearch.modules.auth.repository;

import java.time.LocalDateTime;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.springboot.fasearch.modules.auth.entity.PasswordResetOtp;

public interface PasswordResetOtpRepository extends JpaRepository<PasswordResetOtp, Long> {

    @Query(value = "SELECT LOCALTIMESTAMP", nativeQuery = true)
    LocalDateTime currentDbTime();

    @Query(value = "SELECT * FROM password_reset_otp "
            + "WHERE ma_tk = :accountId AND da_dung IS NULL AND het_han > LOCALTIMESTAMP "
            + "ORDER BY ma_otp DESC LIMIT 1 FOR UPDATE", nativeQuery = true)
    Optional<PasswordResetOtp> findActiveUnexpiredForUpdate(@Param("accountId") Long accountId);

    @Modifying
    @Query(value = "UPDATE password_reset_otp SET da_dung = LOCALTIMESTAMP "
            + "WHERE ma_tk = :accountId AND da_dung IS NULL AND het_han <= LOCALTIMESTAMP", nativeQuery = true)
    int expireStale(@Param("accountId") Long accountId);

    Optional<PasswordResetOtp> findTopByAccountIdAndUsedAtIsNullOrderByIdDesc(Long accountId);

    @Modifying
    @Query("UPDATE PasswordResetOtp o SET o.usedAt = :now "
            + "WHERE o.account.id = :accountId AND o.usedAt IS NULL")
    int invalidateActive(@Param("accountId") Long accountId, @Param("now") LocalDateTime now);
}
