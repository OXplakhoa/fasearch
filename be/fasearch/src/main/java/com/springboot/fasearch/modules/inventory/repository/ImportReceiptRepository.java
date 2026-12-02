package com.springboot.fasearch.modules.inventory.repository;

import java.util.Optional;

import jakarta.persistence.LockModeType;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.springboot.fasearch.modules.inventory.entity.ImportReceipt;

public interface ImportReceiptRepository extends JpaRepository<ImportReceipt, Long>, JpaSpecificationExecutor<ImportReceipt> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select r from ImportReceipt r where r.id = :id")
    Optional<ImportReceipt> findByIdForUpdate(@Param("id") Long id);

    @Query(value = "select ma_phieu_nhap as id, coalesce(da_xoa, false) as deleted from phieu_nhap_kho where reverses_export_id = :id",
            nativeQuery = true)
    Optional<ReceiptReversal> findReversalOfExport(@Param("id") Long id);

    Optional<ImportReceipt> findByReceiptCode(String receiptCode);

    boolean existsByReceiptCode(String receiptCode);

    long countByReceiptCodeStartingWith(String prefix);
}
