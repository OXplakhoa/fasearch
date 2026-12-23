package com.springboot.fasearch.modules.sourcing.repository;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.springboot.fasearch.modules.sourcing.entity.SourcingQuote;
import com.springboot.fasearch.modules.sourcing.entity.SourcingQuoteStatus;

import jakarta.persistence.LockModeType;

public interface SourcingQuoteRepository extends JpaRepository<SourcingQuote, Long> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select q from SourcingQuote q join fetch q.request r where q.id = :id")
    Optional<SourcingQuote> findByIdForUpdate(@Param("id") Long id);

    @Query("""
            select distinct q from SourcingQuote q
            left join fetch q.photos
            where q.request.id = :requestId
            order by q.versionNo desc, q.id desc
            """)
    List<SourcingQuote> findByRequestIdWithPhotos(@Param("requestId") Long requestId);

    List<SourcingQuote> findByRequest_IdOrderByVersionNoDesc(Long requestId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("""
            select q from SourcingQuote q
            where q.request.id = :requestId and q.status = :status
            order by q.versionNo desc, q.id desc
            """)
    List<SourcingQuote> findByRequestIdAndStatusForUpdate(
            @Param("requestId") Long requestId, @Param("status") SourcingQuoteStatus status);

    @Query("select coalesce(max(q.versionNo), 0) from SourcingQuote q where q.request.id = :requestId")
    int findMaxVersionNo(@Param("requestId") Long requestId);
}
