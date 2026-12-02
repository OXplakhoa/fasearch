package com.springboot.fasearch.modules.sale;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Set;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.InOrder;

import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.order.entity.OrderDetail;
import com.springboot.fasearch.modules.product.entity.Product;
import com.springboot.fasearch.modules.product.entity.ProductVariant;
import com.springboot.fasearch.modules.sale.repository.SaleCampaignItemRepository;
import com.springboot.fasearch.modules.sale.repository.SaleCampaignRepository;
import com.springboot.fasearch.modules.sale.service.SalePricingService;

class SalePricingServiceTest {

    private SaleCampaignItemRepository items;
    private SaleCampaignRepository campaigns;
    private SalePricingService service;

    @BeforeEach
    void setUp() {
        items = mock(SaleCampaignItemRepository.class);
        campaigns = mock(SaleCampaignRepository.class);
        service = new SalePricingService(items, campaigns);
    }

    private static OrderDetail line(Long saleItemId, BigDecimal regularPrice, BigDecimal surcharge,
            BigDecimal unitPrice, int qty) {
        Product product = Product.builder().id(1L).price(regularPrice).build();
        ProductVariant variant = ProductVariant.builder().id(10L).product(product).additionalPrice(surcharge).build();
        return OrderDetail.builder()
                .variant(variant)
                .saleItemId(saleItemId)
                .unitPrice(unitPrice)
                .quantity(qty)
                .build();
    }

    @Test
    void claimPricedLinesPreservesExpectedPricePerSkuLineNotLastLineWins() {
        OrderDetail staleFirstLine = line(50L, new BigDecimal("200000"), BigDecimal.ZERO, new BigDecimal("170000"), 1);
        OrderDetail currentSecondLine = line(50L, new BigDecimal("200000"), BigDecimal.ZERO, new BigDecimal("180000"), 2);

        when(items.claimAtPrice(eq(50L), eq(1), any(Instant.class), eq(new BigDecimal("170000")), eq(new BigDecimal("200000"))))
                .thenReturn(0);
        when(items.claimAtPrice(eq(50L), eq(2), any(Instant.class), eq(new BigDecimal("180000")), eq(new BigDecimal("200000"))))
                .thenReturn(1);

        AppException ex = assertThrows(AppException.class,
                () -> service.claimPricedLines(List.of(staleFirstLine, currentSecondLine)));
        assertEquals(ErrorCode.QUOTE_CHANGED, ex.getErrorCode());
        verify(campaigns).lockForSaleClaims(Set.of(50L));
        verify(items).claimAtPrice(eq(50L), eq(1), any(Instant.class), eq(new BigDecimal("170000")), eq(new BigDecimal("200000")));
    }

    @Test
    void claimPricedLinesSubtractsVariantSurchargePerLineAndOrdersBySaleItemId() {
        OrderDetail nonSale = line(null, new BigDecimal("200000"), BigDecimal.ZERO, new BigDecimal("200000"), 1);
        OrderDetail item20SkuA = line(20L, new BigDecimal("300000"), null, new BigDecimal("240000"), 1);
        OrderDetail item20SkuB = line(20L, new BigDecimal("300000"), new BigDecimal("15000"), new BigDecimal("255000"), 3);
        OrderDetail item5 = line(5L, new BigDecimal("150000"), new BigDecimal("5000"), new BigDecimal("125000"), 2);

        when(items.claimAtPrice(any(), anyInt(), any(Instant.class), any(), any())).thenReturn(1);

        service.claimPricedLines(List.of(nonSale, item20SkuA, item20SkuB, item5));

        InOrder order = inOrder(campaigns, items);
        order.verify(campaigns).lockForSaleClaims(Set.of(5L, 20L));
        order.verify(items).lockForSaleClaims(Set.of(5L, 20L));
        order.verify(items).claimAtPrice(eq(5L), eq(2), any(Instant.class), eq(new BigDecimal("120000")), eq(new BigDecimal("150000")));
        order.verify(items).claimAtPrice(eq(20L), eq(1), any(Instant.class), eq(new BigDecimal("240000")), eq(new BigDecimal("300000")));
        order.verify(items).claimAtPrice(eq(20L), eq(3), any(Instant.class), eq(new BigDecimal("240000")), eq(new BigDecimal("300000")));
    }

    @Test
    void claimPricedLinesDoesNothingWhenNoLineHasSaleItemId() {
        OrderDetail regular = line(null, new BigDecimal("200000"), BigDecimal.ZERO, new BigDecimal("200000"), 2);
        service.claimPricedLines(List.of(regular));
        verifyNoInteractions(campaigns, items);
    }
}
