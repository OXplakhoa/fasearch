package com.springboot.fasearch.modules.inventory.repository;

import java.util.Optional;

import jakarta.persistence.LockModeType;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.springboot.fasearch.modules.inventory.entity.ExportReceipt;

public interface ExportReceiptRepository extends JpaRepository<ExportReceipt, Long>, JpaSpecificationExecutor<ExportReceipt> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select r from ExportReceipt r where r.id = :id")
    Optional<ExportReceipt> findByIdForUpdate(@Param("id") Long id);

    @Query(value = "select ma_phieu_xuat as id, coalesce(da_xoa, false) as deleted from phieu_xuat_kho where reverses_import_id = :id",
            nativeQuery = true)
    Optional<ReceiptReversal> findReversalOfImport(@Param("id") Long id);

    Optional<ExportReceipt> findByReceiptCode(String receiptCode);

    boolean existsByReceiptCode(String receiptCode);

    long countByReceiptCodeStartingWith(String prefix);
}
