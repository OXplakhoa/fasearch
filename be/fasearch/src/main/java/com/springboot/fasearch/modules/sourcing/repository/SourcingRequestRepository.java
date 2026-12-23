package com.springboot.fasearch.modules.sourcing.repository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.springboot.fasearch.modules.sourcing.entity.SourcingRequest;
import com.springboot.fasearch.modules.sourcing.entity.SourcingRequestStatus;

import jakarta.persistence.LockModeType;

public interface SourcingRequestRepository extends JpaRepository<SourcingRequest, Long> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select r from SourcingRequest r where r.id = :id")
    Optional<SourcingRequest> findByIdForUpdate(@Param("id") Long id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select r from SourcingRequest r where r.id = :id and r.customer.id = :customerId")
    Optional<SourcingRequest> findOwnedByIdForUpdate(@Param("id") Long id, @Param("customerId") Long customerId);

    Optional<SourcingRequest> findByIdAndCustomer_Id(Long id, Long customerId);

    Page<SourcingRequest> findByCustomer_IdOrderByCreatedAtDescIdDesc(Long customerId, Pageable pageable);

    Page<SourcingRequest> findByCustomer_IdAndStatusOrderByCreatedAtDescIdDesc(
            Long customerId, SourcingRequestStatus status, Pageable pageable);

    @Query(value = """
            select r from SourcingRequest r
            left join fetch r.customer c
            where (:status is null or r.status = :status)
              and (:keyword is null or :keyword = '' or lower(r.requestCode) like lower(concat('%', :keyword, '%'))
                   or lower(r.description) like lower(concat('%', :keyword, '%')))
            order by r.createdAt desc, r.id desc
            """,
            countQuery = """
            select count(r) from SourcingRequest r
            where (:status is null or r.status = :status)
              and (:keyword is null or :keyword = '' or lower(r.requestCode) like lower(concat('%', :keyword, '%'))
                   or lower(r.description) like lower(concat('%', :keyword, '%')))
            """)
    Page<SourcingRequest> searchAdmin(
            @Param("status") SourcingRequestStatus status,
            @Param("keyword") String keyword,
            Pageable pageable);

    long countByRequestCodeStartingWith(String prefix);

    boolean existsByRequestCode(String requestCode);

    @Query("""
            select distinct q.request.id from SourcingQuote q
            where q.status = com.springboot.fasearch.modules.sourcing.entity.SourcingQuoteStatus.SENT
              and q.expiresAt is not null
              and q.expiresAt <= :now
            """)
    List<Long> findRequestIdsWithExpiredSentQuotes(@Param("now") Instant now);
}
