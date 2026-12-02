package com.springboot.fasearch.modules.sale;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;

import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.product.mapper.ProductMapper;
import com.springboot.fasearch.modules.product.repository.ProductRepository;
import com.springboot.fasearch.modules.sale.dto.SaleItemsReq;
import com.springboot.fasearch.modules.sale.entity.SaleCampaign;
import com.springboot.fasearch.modules.sale.entity.SaleCampaignItem;
import com.springboot.fasearch.modules.sale.repository.SaleCampaignItemRepository;
import com.springboot.fasearch.modules.sale.repository.SaleCampaignRepository;
import com.springboot.fasearch.modules.sale.service.SalePricingService;
import com.springboot.fasearch.modules.sale.service.SaleCampaignService;

class SaleCampaignServiceTest {
    private SaleCampaignRepository campaigns;
    private SaleCampaignItemRepository items;
    private SaleCampaignService service;
    private SaleCampaign campaign;

    @BeforeEach
    void setUp() {
        campaigns = mock(SaleCampaignRepository.class);
        items = mock(SaleCampaignItemRepository.class);
        service = new SaleCampaignService(campaigns, items, mock(ProductRepository.class), mock(ProductMapper.class),
                mock(SalePricingService.class));
        campaign = new SaleCampaign();
        campaign.setSlug("unit");
        campaign.setNameVi("Thử");
        campaign.setNameEn("Test");
        campaign.setStartsAt(Instant.now().minusSeconds(60));
        campaign.setEndsAt(Instant.now().plusSeconds(3600));
        when(campaigns.findById(7L)).thenReturn(Optional.of(campaign));
        when(campaigns.lockById(7L)).thenReturn(Optional.of(campaign));
        when(campaigns.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(items.countExistingProducts(anyCollection())).thenReturn(1L);
        when(items.lockByCampaignId(7L)).thenReturn(List.of());
    }

    private static SaleItemsReq request(Integer quota) {
        SaleItemsReq.Item item = new SaleItemsReq.Item();
        item.setProductId(11L);
        item.setPercentOff(20);
        item.setQuota(quota);
        SaleItemsReq req = new SaleItemsReq();
        req.setItems(List.of(item));
        return req;
    }

    @Test
    void statusFollowsTheHalfOpenWindow() {
        Instant start = Instant.parse("2026-11-20T00:00:00Z");
        Instant end = Instant.parse("2026-11-30T00:00:00Z");
        campaign.setStartsAt(start);
        campaign.setEndsAt(end);
        assertThat(SaleCampaignService.statusOf(campaign, start.minusMillis(1))).isEqualTo("UPCOMING");
        assertThat(SaleCampaignService.statusOf(campaign, start)).isEqualTo("LIVE");
        assertThat(SaleCampaignService.statusOf(campaign, end.minusMillis(1))).isEqualTo("LIVE");
        assertThat(SaleCampaignService.statusOf(campaign, end)).isEqualTo("ENDED");
        assertThat(SaleCampaignService.statusOf(campaign, end.plusMillis(1))).isEqualTo("ENDED");
    }

    @Test
    void quotaBelowTheLockedSoldCounterIsABusinessError() {
        SaleCampaignItem row = new SaleCampaignItem();
        row.setProductId(11L);
        org.springframework.test.util.ReflectionTestUtils.setField(row, "sold", 3);
        when(items.lockByCampaignId(7L)).thenReturn(List.of(row));

        assertThatThrownBy(() -> service.replaceItems(7L, request(2)))
                .isInstanceOfSatisfying(AppException.class, e -> {
                    assertThat(e.getErrorCode()).isEqualTo(ErrorCode.INVALID_REQUEST);
                    assertThat(e.getMessage()).contains("Số suất");
                });
        verify(items, never()).save(any());
        verify(items, never()).delete(any());
    }

    @Test
    void soldCheckViolationFromTheDatabaseIsMappedToTheSameBusinessError() {
        doThrow(new DataIntegrityViolationException("could not execute statement",
                new RuntimeException("ERROR: new row for relation \"sale_campaign_item\" violates check constraint \"ck_sale_item_sold\"")))
                .when(items).flush();

        assertThatThrownBy(() -> service.replaceItems(7L, request(2)))
                .isInstanceOfSatisfying(AppException.class, e -> {
                    assertThat(e.getErrorCode()).isEqualTo(ErrorCode.INVALID_REQUEST);
                    assertThat(e.getMessage()).contains("Số suất");
                });
    }

    @Test
    void otherIntegrityViolationsAreNotDisguised() {
        DataIntegrityViolationException other = new DataIntegrityViolationException("duplicate key",
                new RuntimeException("violates unique constraint \"uq_sale_item_campaign_product\""));
        doThrow(other).when(items).flush();

        assertThatThrownBy(() -> service.replaceItems(7L, request(2))).isSameAs(other);
    }

    @Test
    void campaignRowIsLockedBeforeItsItemsAndBeforeWriting() {
        service.replaceItems(7L, request(2));
        var locks = inOrder(campaigns, items);
        locks.verify(campaigns).lockById(7L);
        locks.verify(items).lockByCampaignId(7L);
        locks.verify(items).save(any());
    }
    @Test
    void removingAndReaddingPreservesIdentityAndSold() {
        SaleCampaignItem row = new SaleCampaignItem();
        row.setProductId(11L);
        org.springframework.test.util.ReflectionTestUtils.setField(row, "id", 42L);
        org.springframework.test.util.ReflectionTestUtils.setField(row, "sold", 3);
        when(items.lockByCampaignId(7L)).thenReturn(List.of(row));
        SaleItemsReq empty = new SaleItemsReq();
        empty.setItems(List.of());
        service.replaceItems(7L, empty);
        assertThat(row.getStatus()).isEqualTo("RETIRED");
        verify(items, never()).delete(any());
        service.replaceItems(7L, request(5));
        assertThat(row.getStatus()).isEqualTo("ACTIVE");
        assertThat(row.getId()).isEqualTo(42L);
        assertThat(row.getSold()).isEqualTo(3);
    }

    @Test
    void deletingWithSalesArchivesAndRetiresItems() {
        SaleCampaignItem row = new SaleCampaignItem();
        org.springframework.test.util.ReflectionTestUtils.setField(row, "sold", 1);
        when(items.lockByCampaignId(7L)).thenReturn(List.of(row));
        service.delete(7L);
        assertThat(campaign.getArchived()).isTrue();
        assertThat(campaign.getActive()).isFalse();
        assertThat(row.getStatus()).isEqualTo("RETIRED");
        verify(campaigns, never()).delete(campaign);
    }

    @Test
    void deletingWithZeroSoldButOrderReferencesStillArchives() {
        when(items.hasOrderReferences(7L)).thenReturn(true);
        service.delete(7L);
        assertThat(campaign.getArchived()).isTrue();
        verify(campaigns, never()).delete(campaign);
    }

}
