package com.springboot.fasearch.modules.payment.repository;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import jakarta.persistence.LockModeType;

import com.springboot.fasearch.modules.payment.entity.PaymentAttempt;
import com.springboot.fasearch.modules.payment.entity.PaymentAttemptStatus;
import com.springboot.fasearch.modules.payment.entity.PaymentProvider;

public interface PaymentAttemptRepository extends JpaRepository<PaymentAttempt, Long> {
    Optional<PaymentAttempt> findByProviderAndIdempotencyKey(PaymentProvider provider, String idempotencyKey);
    Optional<PaymentAttempt> findFirstByProviderAndOrder_IdAndIdempotencyKeyStartingWithOrderByIdDesc(
            PaymentProvider provider, Long orderId, String keyPrefix);
    long countByProviderAndOrder_IdAndIdempotencyKeyStartingWith(PaymentProvider provider, Long orderId, String keyPrefix);
    Optional<PaymentAttempt> findFirstByProviderAndSourcingQuote_IdAndIdempotencyKeyStartingWithOrderByIdDesc(
            PaymentProvider provider, Long quoteId, String keyPrefix);
    long countByProviderAndSourcingQuote_IdAndIdempotencyKeyStartingWith(
            PaymentProvider provider, Long quoteId, String keyPrefix);
    List<PaymentAttempt> findBySourcingQuote_Id(Long quoteId);
    List<PaymentAttempt> findBySourcingQuote_IdIn(java.util.Collection<Long> quoteIds);
    List<PaymentAttempt> findBySourcingQuote_Request_Id(Long requestId);
    Optional<PaymentAttempt> findByProviderAndProviderReference(PaymentProvider provider, String providerReference);
    List<PaymentAttempt> findByOrder_Id(Long orderId);
    boolean existsByOrder_Id(Long orderId);

    @Modifying
    @Query("UPDATE PaymentAttempt a SET a.status = :expired, a.updatedAt = :now WHERE a.id = :id AND a.provider = :provider AND a.status IN :open")
    int expireIfOpen(@Param("id") Long id, @Param("provider") PaymentProvider provider,
            @Param("open") java.util.Collection<PaymentAttemptStatus> open,
            @Param("expired") PaymentAttemptStatus expired, @Param("now") java.time.LocalDateTime now);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select a from PaymentAttempt a where a.id = :id")
    Optional<PaymentAttempt> findByIdForUpdate(@Param("id") Long id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select a from PaymentAttempt a where a.provider = :provider and a.providerReference = :reference")
    Optional<PaymentAttempt> findByProviderAndProviderReferenceForUpdate(@Param("provider") PaymentProvider provider, @Param("reference") String providerReference);
}
