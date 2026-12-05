package com.springboot.fasearch.modules.order;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyDouble;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;

import com.springboot.fasearch.modules.khuyenmai.dto.request.CartQuoteRequest;
import com.springboot.fasearch.modules.khuyenmai.dto.response.CartQuoteResponse;

import com.springboot.fasearch.exception.GlobalExceptionHandler;
import com.springboot.fasearch.modules.order.controller.OrderController;
import com.springboot.fasearch.modules.order.dto.response.ShippingFeeRes;
import com.springboot.fasearch.modules.order.service.impl.OrderServiceImpl;
import com.springboot.fasearch.modules.order.service.interfaces.CartService;
import com.springboot.fasearch.modules.order.service.interfaces.ShippingService;
import com.springboot.fasearch.modules.order.service.interfaces.ShippingService.PinAreaMatch;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

@ExtendWith(MockitoExtension.class)
class ShippingQuoteAddressTest {

    @Mock
    private ShippingService shippingService;

    @InjectMocks
    private OrderServiceImpl orderService;

    @Mock
    private CartService cartService;

    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        lenient().when(shippingService.matchPinToArea(any(), any(), anyDouble(), anyDouble()))
                .thenReturn(PinAreaMatch.MATCHED);
        mvc = MockMvcBuilders.standaloneSetup(new OrderController(orderService, cartService))
                .setControllerAdvice(new GlobalExceptionHandler()).build();
    }

    @Test
    void wardAndLegacyDistrictUseTheSameProvinceAndWeightRates() throws Exception {
        quote("""
                "province": "Thành phố Hồ Chí Minh", "ward": "Phường Bến Thành", "quantity": 7, "estimateOnly": true
                """).andExpect(status().isOk())
                .andExpect(jsonPath("$.result.shippingFee").value(30000))
                .andExpect(jsonPath("$.result.method").value("flat"));

        quote("""
                "province": "TP. HCM", "district": "Quận 1", "quantity": 7, "estimateOnly": true
                """).andExpect(status().isOk())
                .andExpect(jsonPath("$.result.shippingFee").value(30000))
                .andExpect(jsonPath("$.result.method").value("flat"));
    }

    @Test
    void freeShippingChecksTheLocalDemoItems() throws Exception {
        when(cartService.selectedUnitCount(null, List.of(new CartQuoteRequest.DemoItem(31L, 2)))).thenReturn(2L);
        when(cartService.quote(argThat(request -> "FREESHIP".equals(request.getVoucherCode())
                && request.getSelectedSkuIds() == null
                && List.of(new CartQuoteRequest.DemoItem(31L, 2)).equals(request.getDemoItems()))))
                .thenReturn(CartQuoteResponse.builder().freeShipping(true).build());

        quote("""
                "province": "Thành phố Hồ Chí Minh", "ward": "Phường Bến Thành", "quantity": 2,
                "voucherCode": "FREESHIP", "demoItems": [{"skuId": 31, "quantity": 2}]
                """).andExpect(status().isOk())
                .andExpect(jsonPath("$.result.shippingFee").value(0))
                .andExpect(jsonPath("$.result.shippingDiscount").value(25000));
    }

    @Test
    void wholeCartQuoteEvaluatesTierFreeShippingEvenWhenQuantityIsSent() throws Exception {
        when(cartService.selectedUnitCount(null, null)).thenReturn(2L);
        when(cartService.quote(argThat(request -> request.getVoucherCode() == null
                && request.getSelectedSkuIds() == null
                && request.getDemoItems() == null)))
                .thenReturn(CartQuoteResponse.builder()
                        .tierName("Bạc")
                        .tierDiscountPercent(BigDecimal.valueOf(5))
                        .tierFreeShipping(true)
                        .build());

        quote("""
                "province": "Thành phố Hồ Chí Minh", "ward": "Phường Bến Thành", "quantity": 2
                """).andExpect(status().isOk())
                .andExpect(jsonPath("$.result.baseFee").value(25000))
                .andExpect(jsonPath("$.result.shippingFee").value(0))
                .andExpect(jsonPath("$.result.shippingDiscount").value(25000))
                .andExpect(jsonPath("$.result.tierShippingDiscount").value(25000))
                .andExpect(jsonPath("$.result.tierName").value("Bạc"))
                .andExpect(jsonPath("$.result.tierDiscountPercent").value(5));
    }

    @Test
    void tierFreeShippingAndFreeShipVoucherWaiveShippingOnceAndAttributeToTier() throws Exception {
        when(cartService.selectedUnitCount(List.of(101L), null)).thenReturn(2L);
        when(cartService.quote(argThat(request -> "FREESHIP".equals(request.getVoucherCode())
                && List.of(101L).equals(request.getSelectedSkuIds()))))
                .thenReturn(CartQuoteResponse.builder()
                        .tierName("Vàng")
                        .tierDiscountPercent(BigDecimal.TEN)
                        .tierFreeShipping(true)
                        .freeShipping(true)
                        .build());

        quote("""
                "province": "Thành phố Hồ Chí Minh", "ward": "Phường Bến Thành",
                "voucherCode": "FREESHIP", "selectedSkuIds": [101]
                """).andExpect(status().isOk())
                .andExpect(jsonPath("$.result.baseFee").value(25000))
                .andExpect(jsonPath("$.result.shippingFee").value(0))
                .andExpect(jsonPath("$.result.shippingDiscount").value(25000))
                .andExpect(jsonPath("$.result.tierShippingDiscount").value(25000))
                .andExpect(jsonPath("$.result.tierName").value("Vàng"));
    }

    @Test
    void estimateOnlySkipsCartLookupAndUsesQuantity() throws Exception {
        quote("""
                "province": "Thành phố Hồ Chí Minh", "ward": "Phường Bến Thành",
                "quantity": 7, "estimateOnly": true
                """).andExpect(status().isOk())
                .andExpect(jsonPath("$.result.shippingFee").value(30000));
        verifyNoInteractions(cartService);
    }

    @Test
    void rejectsMissingOrBlankSubdivision() throws Exception {
        invalidArea("ward", """
                "province": "Thành phố Hà Nội", "quantity": 1, "estimateOnly": true
                """);
        invalidArea("ward", """
                "province": "Thành phố Hà Nội", "ward": "  ", "district": "", "quantity": 1, "estimateOnly": true
                """);
    }

    @Test
    void rejectsUnknownProvinceAndWardsOutsideTheProvinceEvenWithAPin() throws Exception {
        invalidArea("province", """
                "province": "HCM Express", "district": "Quận 1", "quantity": 1, "estimateOnly": true
                """);
        invalidArea("ward", """
                "province": "Thành phố Hà Nội", "ward": "Phường Bến Thành", "district": "Hoàn Kiếm",
                "quantity": 1, "estimateOnly": true, "deliveryLatitude": 10.8, "deliveryLongitude": 106.6
                """);
        invalidArea("province", """
                "province": "—", "district": "—", "quantity": 1, "estimateOnly": true
                """);
        invalidArea("province", """
                "province": "—", "district": "—", "quantity": 1, "estimateOnly": true,
                "deliveryLatitude": 10.8, "deliveryLongitude": 106.6
                """);
    }

    @Test
    void aPinInHoChiMinhCityUsesDistanceForTheEntireQuote() throws Exception {
        distanceQuote(10.8, 106.6, 15000, "google");
        distanceQuote(10.82, 106.66, 25000, "estimate");

        quote("""
                "province": "Thành phố Hồ Chí Minh", "ward": "Phường Bến Thành", "quantity": 7, "estimateOnly": true,
                "deliveryLatitude": 10.8, "deliveryLongitude": 106.6
                """).andExpect(status().isOk())
                .andExpect(jsonPath("$.result.baseFee").value(20000))
                .andExpect(jsonPath("$.result.shippingFee").value(20000))
                .andExpect(jsonPath("$.result.method").value("google"))
                .andExpect(jsonPath("$.result.estimatedDays").value("1 - 3 ngày"));

        quote("""
                "province": "TP. HCM", "district": "Quận 1", "quantity": 7, "estimateOnly": true,
                "deliveryLatitude": 10.82, "deliveryLongitude": 106.66
                """).andExpect(status().isOk())
                .andExpect(jsonPath("$.result.shippingFee").value(30000))
                .andExpect(jsonPath("$.result.method").value("estimate"));
    }

    @Test
    void hoChiMinhCityRejectsAPinOutsideTheCityBeforeRouting() throws Exception {
        invalidArea("deliveryLatitude", """
                "province": "Thành phố Hồ Chí Minh", "ward": "Phường Bến Thành", "quantity": 1, "estimateOnly": true,
                "deliveryLatitude": 10.9447, "deliveryLongitude": 106.8243
                """);
        verifyNoInteractions(shippingService);
    }

    @Test
    void anotherProvinceUsesTheWinningRatesFeeAndDeliveryMetadata() throws Exception {
        distanceQuote(10.8, 106.6, 15000, "google");
        distanceQuote(10.82, 106.66, 35000, "google");
        distanceQuote(11.05, 106.6, 50000, "estimate");

        String address = """
                "province": "Tỉnh Cà Mau", "ward": "Phường Bạc Liêu", "quantity": 1, "estimateOnly": true,
                """;
        quote(address + """
                "deliveryLatitude": 10.8, "deliveryLongitude": 106.6
                """).andExpect(status().isOk())
                .andExpect(jsonPath("$.result.shippingFee").value(35000))
                .andExpect(jsonPath("$.result.baseFee").value(35000))
                .andExpect(jsonPath("$.result.method").value("flat"))
                .andExpect(jsonPath("$.result.distanceKm").isEmpty())
                .andExpect(jsonPath("$.result.estimatedDays").value("3 - 5 ngày"));
        quote(address + """
                "deliveryLatitude": 10.82, "deliveryLongitude": 106.66
                """).andExpect(status().isOk())
                .andExpect(jsonPath("$.result.method").value("flat"));
        quote(address + """
                "deliveryLatitude": 11.05, "deliveryLongitude": 106.6
                """).andExpect(status().isOk())
                .andExpect(jsonPath("$.result.shippingFee").value(50000))
                .andExpect(jsonPath("$.result.baseFee").value(50000))
                .andExpect(jsonPath("$.result.method").value("estimate"))
                .andExpect(jsonPath("$.result.distanceKm").isNumber())
                .andExpect(jsonPath("$.result.estimatedDays").value("1 - 3 ngày"));
    }

    @Test
    void aPinFarFromTheChosenWardFallsBackToTheNoPinRate() throws Exception {
        when(shippingService.matchPinToArea("Thành phố Hồ Chí Minh", "Xã Củ Chi", 10.8, 106.6))
                .thenReturn(PinAreaMatch.MISMATCHED);

        quote("""
                "province": "Thành phố Hồ Chí Minh", "ward": "Xã Củ Chi", "quantity": 1, "estimateOnly": true,
                "deliveryLatitude": 10.8, "deliveryLongitude": 106.6
                """).andExpect(status().isOk())
                .andExpect(jsonPath("$.result.shippingFee").value(25000))
                .andExpect(jsonPath("$.result.method").value("flat"));
        verify(shippingService, never()).quote(10.8, 106.6);
    }

    @Test
    void anUnlocatableWardInHoChiMinhCityNeverChargesLessThanTheNoPinRate() throws Exception {
        when(shippingService.matchPinToArea("Thành phố Hồ Chí Minh", "Xã Củ Chi", 10.8, 106.6))
                .thenReturn(PinAreaMatch.UNKNOWN);
        distanceQuote(10.8, 106.6, 15000, "google");

        // Near-warehouse pin (15,000đ) cannot undercut the 25,000đ HCM flat rate.
        quote("""
                "province": "Thành phố Hồ Chí Minh", "ward": "Xã Củ Chi", "quantity": 1, "estimateOnly": true,
                "deliveryLatitude": 10.8, "deliveryLongitude": 106.6
                """).andExpect(status().isOk())
                .andExpect(jsonPath("$.result.shippingFee").value(25000))
                .andExpect(jsonPath("$.result.baseFee").value(25000))
                .andExpect(jsonPath("$.result.method").value("flat"))
                .andExpect(jsonPath("$.result.distanceKm").isEmpty());

        // Heavy order: 7 items = 2.1 kg -> +5,000đ surcharge; distance 20,000đ vs flat 30,000đ -> 30,000đ flat.
        quote("""
                "province": "Thành phố Hồ Chí Minh", "ward": "Xã Củ Chi", "quantity": 7, "estimateOnly": true,
                "deliveryLatitude": 10.8, "deliveryLongitude": 106.6
                """).andExpect(status().isOk())
                .andExpect(jsonPath("$.result.shippingFee").value(30000))
                .andExpect(jsonPath("$.result.method").value("flat"));

        // Tie at 25,000đ picks flat (same as other provinces).
        when(shippingService.matchPinToArea("Thành phố Hồ Chí Minh", "Xã Củ Chi", 10.82, 106.66))
                .thenReturn(PinAreaMatch.UNKNOWN);
        distanceQuote(10.82, 106.66, 25000, "estimate");
        quote("""
                "province": "Thành phố Hồ Chí Minh", "ward": "Xã Củ Chi", "quantity": 1, "estimateOnly": true,
                "deliveryLatitude": 10.82, "deliveryLongitude": 106.66
                """).andExpect(status().isOk())
                .andExpect(jsonPath("$.result.shippingFee").value(25000))
                .andExpect(jsonPath("$.result.method").value("flat"));

        // Outer ward pin (150,000đ) exceeds flat 25,000đ -> charges 150,000đ.
        when(shippingService.matchPinToArea("Thành phố Hồ Chí Minh", "Xã Củ Chi", 10.97, 106.49))
                .thenReturn(PinAreaMatch.UNKNOWN);
        distanceQuote(10.97, 106.49, 150000, "estimate");
        quote("""
                "province": "Thành phố Hồ Chí Minh", "ward": "Xã Củ Chi", "quantity": 1, "estimateOnly": true,
                "deliveryLatitude": 10.97, "deliveryLongitude": 106.49
                """).andExpect(status().isOk())
                .andExpect(jsonPath("$.result.shippingFee").value(150000))
                .andExpect(jsonPath("$.result.method").value("estimate"));
    }

    @Test
    void canonicalDatasetWardNameIsPassedToAreaMatch() throws Exception {
        distanceQuote(10.772, 106.698, 25000, "google");
        quote("""
                "province": "hcm", "ward": "  PHƯỜNG   BẾN THÀNH ", "quantity": 1, "estimateOnly": true,
                "deliveryLatitude": 10.772, "deliveryLongitude": 106.698
                """).andExpect(status().isOk());
        verify(shippingService).matchPinToArea("Thành phố Hồ Chí Minh", "Phường Bến Thành", 10.772, 106.698);

        quote("""
                "province": "HCM", "ward": "Xã Tha\u0323nh An", "quantity": 1, "estimateOnly": true,
                "deliveryLatitude": 10.772, "deliveryLongitude": 106.698
                """).andExpect(status().isOk());
        verify(shippingService).matchPinToArea("Thành phố Hồ Chí Minh", "Xã Thạnh An", 10.772, 106.698);
    }

    @Test
    void theWeightSurchargeAppliesOnTopOfTheDistanceFee() throws Exception {
        distanceQuote(10.8, 106.6, 15000, "google");

        // 24 items = 7.2 kg: 5.2 kg over 2 kg is 11 steps of 5,000đ.
        quote("""
                "province": "Thành phố Hồ Chí Minh", "ward": "Phường Bến Thành", "quantity": 24, "estimateOnly": true,
                "deliveryLatitude": 10.8, "deliveryLongitude": 106.6
                """).andExpect(status().isOk())
                .andExpect(jsonPath("$.result.shippingFee").value(70000))
                .andExpect(jsonPath("$.result.baseFee").value(70000))
                .andExpect(jsonPath("$.result.method").value("google"));
    }

    @Test
    void theQuoteIgnoresTheClientWeight() throws Exception {
        quote("""
                "province": "Thành phố Hồ Chí Minh", "ward": "Phường Bến Thành", "quantity": 1, "estimateOnly": true,
                "totalWeightGram": 50000
                """).andExpect(status().isOk())
                .andExpect(jsonPath("$.result.shippingFee").value(25000));

        when(cartService.selectedUnitCount(null, List.of(new CartQuoteRequest.DemoItem(31L, 2)))).thenReturn(2L);
        when(cartService.quote(any())).thenReturn(CartQuoteResponse.builder().freeShipping(false).build());
        quote("""
                "province": "Thành phố Hồ Chí Minh", "ward": "Phường Bến Thành", "totalWeightGram": 99999,
                "demoItems": [{"skuId": 31, "quantity": 2}]
                """).andExpect(status().isOk())
                .andExpect(jsonPath("$.result.shippingFee").value(25000));
    }

    @Test
    void wardNamesKeepTheirAccents() throws Exception {
        quote("""
                "province": "HCM", "ward": "Xã Tha\u0323nh An", "quantity": 1, "estimateOnly": true
                """).andExpect(status().isOk())
                .andExpect(jsonPath("$.result.shippingFee").value(25000));
        invalidArea("ward", """
                "province": "HCM", "ward": "Xa Thanh An", "quantity": 1, "estimateOnly": true
                """);
    }

    @Test
    void noPinInHoChiMinhCityUsesTheWardRouteEstimatePlusWeight() throws Exception {
        wardQuote("Phường Vũng Tàu", 150000, 107.3);
        quote("""
                "province": "Thành phố Hồ Chí Minh", "ward": "Phường Vũng Tàu", "quantity": 1, "estimateOnly": true
                """).andExpect(status().isOk())
                .andExpect(jsonPath("$.result.shippingFee").value(150000))
                .andExpect(jsonPath("$.result.method").value("ward-estimate"))
                .andExpect(jsonPath("$.result.distanceKm").value(107.3));

        wardQuote("Phường Tây Thạnh", 15000, 2.4);
        // 7 items = 2.1 kg -> +5,000đ on top of the ward tier.
        quote("""
                "province": "HCM", "ward": "Phường Tây Thạnh", "quantity": 7, "estimateOnly": true
                """).andExpect(status().isOk())
                .andExpect(jsonPath("$.result.shippingFee").value(20000))
                .andExpect(jsonPath("$.result.baseFee").value(20000))
                .andExpect(jsonPath("$.result.method").value("ward-estimate"));
    }

    @Test
    void aPinFarFromTheWardUsesTheWardEstimate() throws Exception {
        when(shippingService.matchPinToArea("Thành phố Hồ Chí Minh", "Xã Củ Chi", 10.8, 106.6))
                .thenReturn(PinAreaMatch.MISMATCHED);
        wardQuote("Xã Củ Chi", 74000, 28.0);
        quote("""
                "province": "Thành phố Hồ Chí Minh", "ward": "Xã Củ Chi", "quantity": 1, "estimateOnly": true,
                "deliveryLatitude": 10.8, "deliveryLongitude": 106.6
                """).andExpect(status().isOk())
                .andExpect(jsonPath("$.result.shippingFee").value(74000))
                .andExpect(jsonPath("$.result.method").value("ward-estimate"));
        verify(shippingService, never()).quote(10.8, 106.6);
    }

    @Test
    void otherProvincesAndLegacyDistrictQuotesStayFlat() throws Exception {
        quote("""
                "province": "Thành phố Hà Nội", "ward": "Phường Hoàn Kiếm", "quantity": 1, "estimateOnly": true
                """).andExpect(status().isOk())
                .andExpect(jsonPath("$.result.shippingFee").value(30000))
                .andExpect(jsonPath("$.result.method").value("flat"));
        quote("""
                "province": "TP. HCM", "district": "Quận 1", "quantity": 1, "estimateOnly": true
                """).andExpect(status().isOk())
                .andExpect(jsonPath("$.result.shippingFee").value(25000))
                .andExpect(jsonPath("$.result.method").value("flat"));
        verify(shippingService, never()).quoteWard(any(), any());
    }

    private void wardQuote(String ward, int fee, double km) {
        BigDecimal amount = BigDecimal.valueOf(fee);
        when(shippingService.quoteWard("Thành phố Hồ Chí Minh", ward)).thenAnswer(call -> Optional.of(ShippingFeeRes.builder()
                .shippingFee(amount).baseFee(amount).shippingDiscount(BigDecimal.ZERO).method("ward-estimate")
                .distanceKm(km).estimatedDays("1 - 3 ngày").build()));
    }

    private void distanceQuote(double latitude, double longitude, int fee, String method) {
        BigDecimal amount = BigDecimal.valueOf(fee);
        when(shippingService.quote(latitude, longitude)).thenReturn(ShippingFeeRes.builder()
                .shippingFee(amount).baseFee(amount).method(method).distanceKm(4.0)
                .estimatedDays("1 - 3 ngày").build());
    }

    private void invalidArea(String field, String fields) throws Exception {
        quote(fields).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.code").value(4111))
                .andExpect(jsonPath("$.errorCode").value("INVALID_SHIPPING_ADDRESS"))
                .andExpect(jsonPath("$.errors[0].field").value(field));
    }

    private ResultActions quote(String fields) throws Exception {
        return mvc.perform(post("/api/v1/orders/calculate-shipping-fee")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{" + fields + "}"));
    }
}
