package com.springboot.fasearch.modules.sale.repository;

import java.time.Instant;
import java.util.Collection;
import java.util.List;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.springboot.fasearch.modules.product.entity.Product;
import jakarta.persistence.LockModeType;
import com.springboot.fasearch.modules.sale.entity.SaleCampaignItem;

public interface SaleCampaignItemRepository extends JpaRepository<SaleCampaignItem, Long> {

    /** Items of campaigns inside their window right now; sold-out rows are included so callers can show them. */
    @Query("select i from SaleCampaignItem i join fetch i.campaign c where i.productId in :productIds"
            + " and (:campaignId is null or c.id = :campaignId)"
            + " and i.status = 'ACTIVE' and c.active = true and c.archived = false and c.startsAt <= :now and c.endsAt > :now")
    List<SaleCampaignItem> findLive(@Param("productIds") Collection<Long> productIds,
            @Param("campaignId") Long campaignId, @Param("now") Instant now);

    List<SaleCampaignItem> findByCampaign_IdOrderBySortOrderAscIdAsc(Long campaignId);

    /**
     * Lock item rows in ID order after locking the campaign. Claims use the same order.
     * The {@code sold} counters read here stay stable until the caller commits.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select i from SaleCampaignItem i where i.campaign.id = :campaignId order by i.id asc")
    List<SaleCampaignItem> lockByCampaignId(@Param("campaignId") Long campaignId);

    @Query(value = """
            select id from sale_campaign_item
            where id in (:itemIds)
            order by id for no key update
            """, nativeQuery = true)
    List<Long> lockForSaleClaims(@Param("itemIds") Collection<Long> itemIds);

    @Query("select i.productId from SaleCampaignItem i where i.campaign.id = :campaignId")
    List<Long> findProductIds(@Param("campaignId") Long campaignId);

    @Query(value = "select p from Product p join SaleCampaignItem i on i.productId = p.id"
            + " left join fetch p.category left join fetch p.brand where i.campaign.id = :campaignId and i.status = 'ACTIVE'"
            + " and (:categoryId is null or p.category.id = :categoryId)"
            + " and p.publicationStatus = com.springboot.fasearch.modules.publish.entity.PublicationStatus.PUBLISHED"
            + " order by i.sortOrder asc, p.id asc",
            countQuery = "select count(p) from Product p, SaleCampaignItem i where i.campaign.id = :campaignId"
            + " and i.productId = p.id and i.status = 'ACTIVE' and (:categoryId is null or p.category.id = :categoryId)"
            + " and p.publicationStatus = com.springboot.fasearch.modules.publish.entity.PublicationStatus.PUBLISHED")
    Page<Product> findPublishedProducts(@Param("campaignId") Long campaignId, @Param("categoryId") Long categoryId, Pageable pageable);

    /** (categoryId, count) of published products in the campaign. */
    @Query("select p.category.id, count(p) from Product p, SaleCampaignItem i where i.campaign.id = :campaignId"
            + " and i.productId = p.id and i.status = 'ACTIVE' and p.category is not null"
            + " and p.publicationStatus = com.springboot.fasearch.modules.publish.entity.PublicationStatus.PUBLISHED"
            + " group by p.category.id")
    List<Object[]> countByCategory(@Param("campaignId") Long campaignId);

    @Query(value = "select exists (select 1 from ct_don_hang d join sale_campaign_item i on i.id = d.sale_item_id where i.campaign_id = :campaignId)", nativeQuery = true)
    boolean hasOrderReferences(@Param("campaignId") Long campaignId);

    @Query("select count(p) from Product p where p.id in :ids")
    long countExistingProducts(@Param("ids") Collection<Long> ids);

    /**
     * Atomically take {@code qty} units from a limited item while its campaign is live. Returns 0 when the
     * quota would be exceeded or the campaign is no longer in its window. Unlimited items always succeed.
     */
    @Modifying(flushAutomatically = true, clearAutomatically = false)
    @Query(value = "update sale_campaign_item i set sold = i.sold + :qty where i.id = :id"
            + " and i.status = 'ACTIVE' and (i.quota is null or i.sold + :qty <= i.quota)"
            + " and exists (select 1 from sale_campaign c where c.id = i.campaign_id and c.active and not c.archived"
            + " and c.starts_at <= :now and c.ends_at > :now)", nativeQuery = true)
    int claim(@Param("id") Long id, @Param("qty") int qty, @Param("now") Instant now);

    @Modifying(flushAutomatically = true, clearAutomatically = false)
    @Query(value = """
            update sale_campaign_item i set sold = i.sold + :qty
            where i.id = :id and i.status = 'ACTIVE' and (i.quota is null or i.sold + :qty <= i.quota)
              and :expectedPrice = coalesce(i.sale_price,
                  greatest(1000, round(round(:regularPrice * (100 - i.percent_off) / 100, 2) / 1000) * 1000))
              and exists (select 1 from sale_campaign c where c.id = i.campaign_id and c.active and not c.archived
                  and c.starts_at <= :now and c.ends_at > :now)
            """, nativeQuery = true)
    int claimAtPrice(Long id, int qty, Instant now, java.math.BigDecimal expectedPrice, java.math.BigDecimal regularPrice);

    @Modifying(flushAutomatically = true, clearAutomatically = false)
    @Query(value = "update sale_campaign_item set sold = greatest(sold - :qty, 0) where id = :id", nativeQuery = true)
    int restore(@Param("id") Long id, @Param("qty") int qty);
}
