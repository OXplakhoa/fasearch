package com.springboot.fasearch.modules.sale.repository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.springboot.fasearch.modules.sale.entity.SaleCampaign;

public interface SaleCampaignRepository extends JpaRepository<SaleCampaign, Long>,
        org.springframework.data.jpa.repository.JpaSpecificationExecutor<SaleCampaign> {
    Optional<SaleCampaign> findBySlugAndActiveTrueAndArchivedFalse(String slug);

    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("select c from SaleCampaign c where c.id = :id")
    Optional<SaleCampaign> lockById(@Param("id") Long id);

    @Query(value = """
            select c.id from sale_campaign c
            where c.id in (select i.campaign_id from sale_campaign_item i where i.id in (:itemIds))
            order by c.id for share
            """, nativeQuery = true)
    List<Long> lockForSaleClaims(java.util.Collection<Long> itemIds);

    boolean existsBySlug(String slug);

    boolean existsBySlugAndIdNot(String slug, Long id);

    List<SaleCampaign> findAllByOrderByStartsAtDescIdDesc();

    /** Active campaigns that have not ended yet (running or upcoming), soonest first. */
    @Query("select c from SaleCampaign c where c.active = true and c.archived = false and c.endsAt > :now order by c.startsAt asc, c.id asc")
    List<SaleCampaign> findCurrentOrUpcoming(@Param("now") Instant now);
}
