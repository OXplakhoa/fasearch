package com.springboot.fasearch.modules.khuyenmai;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import com.springboot.fasearch.modules.khuyenmai.dto.response.CartQuoteResponse;
import com.springboot.fasearch.modules.khuyenmai.repository.KhuyenMaiRepository;
import com.springboot.fasearch.modules.khuyenmai.repository.MaGiamGiaRepository;
import com.springboot.fasearch.modules.khuyenmai.repository.VoucherUsageRepository;
import com.springboot.fasearch.modules.khuyenmai.service.impl.CheckoutBenefitServiceImpl;
import com.springboot.fasearch.modules.loyalty.service.interfaces.LoyaltyService;
import com.springboot.fasearch.modules.order.entity.CartItem;
import com.springboot.fasearch.modules.product.entity.Product;
import com.springboot.fasearch.modules.product.entity.ProductVariant;
import com.springboot.fasearch.modules.sale.service.SalePricingService;

@ExtendWith(MockitoExtension.class)
class CheckoutBenefitScaleTest {

    @Mock private KhuyenMaiRepository campaignRepository;
    @Mock private MaGiamGiaRepository codeRepository;
    @Mock private VoucherUsageRepository usageRepository;
    @Mock private LoyaltyService loyaltyService;
    @Mock private SalePricingService salePricing;
    @InjectMocks private CheckoutBenefitServiceImpl service;

    @Test
    void quoteUsesScaleTwoZeroForTierDiscountAmountWhenNoTierDiscountApplies() {
        Product product = Product.builder().id(1L).productName("Tee").price(new BigDecimal("100000.00")).build();
        ProductVariant variant = ProductVariant.builder().id(11L).product(product).build();
        CartItem item = CartItem.builder().variant(variant).quantity(1).build();

        when(salePricing.resolveCart(any())).thenReturn(Map.of());
        when(loyaltyService.pricingTier(null, false))
                .thenReturn(new LoyaltyService.PricingTier(null, BigDecimal.ZERO, null));
        when(loyaltyService.quote(eq(null), anyInt(), any(), any()))
                .thenReturn(new LoyaltyService.QuoteSnapshot(
                        0, BigDecimal.ZERO.setScale(2), Map.of(), 0, null, "DISABLED", null, null, null, null, null));

        CartQuoteResponse response = service.quote(List.of(item), null, null, 0);

        assertEquals(new BigDecimal("0.00"), response.getItems().getFirst().getTierDiscountAmount());
        assertEquals(2, response.getItems().getFirst().getTierDiscountAmount().scale());
    }
}
