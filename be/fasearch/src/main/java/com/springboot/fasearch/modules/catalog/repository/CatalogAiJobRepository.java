package com.springboot.fasearch.modules.catalog.repository;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.springboot.fasearch.modules.catalog.entity.CatalogAiJob;
import com.springboot.fasearch.modules.catalog.entity.CatalogAiJobStatus;
import com.springboot.fasearch.modules.catalog.entity.CatalogAiJobType;

import jakarta.persistence.LockModeType;

public interface CatalogAiJobRepository extends JpaRepository<CatalogAiJob, Long> {

    Optional<CatalogAiJob> findByProductIdAndJobType(Long productId, CatalogAiJobType jobType);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select j from CatalogAiJob j where j.id = :id")
    Optional<CatalogAiJob> findByIdForUpdate(@Param("id") Long id);

    List<CatalogAiJob> findTop20ByStatusOrderByUpdatedAtAsc(CatalogAiJobStatus status);

    List<CatalogAiJob> findByProductIdOrderByJobTypeAsc(Long productId);

    long countByStatus(CatalogAiJobStatus status);
}
