package com.springboot.fasearch.modules.order;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.order.client.GoogleMapsClient;
import com.springboot.fasearch.modules.order.service.impl.ShippingServiceImpl;
import com.springboot.fasearch.modules.order.service.interfaces.ShippingService.PinAreaMatch;
class ShippingServiceTest {
    private ShippingServiceImpl service(GoogleMapsClient maps) {
        return new ShippingServiceImpl(maps,10.8070354,106.6287031,1.3,3,7,15,15000,25000,35000,3000,150000);
    }
    @Test void estimateNearFarAndCap() {
        var maps=mock(GoogleMapsClient.class); when(maps.distance(anyDouble(),anyDouble(),anyDouble(),anyDouble())).thenReturn(null); var service=service(maps);
        var near=service.quote(10.8070354,106.6287031);
        assertThat(near.getMethod()).isEqualTo("estimate");
        assertThat(near.getShippingFee()).isEqualByComparingTo("15000");
        assertThat(service.quote(10.95,106.7).getShippingFee()).isGreaterThan(near.getShippingFee());
        assertThat(service.quote(21.03,105.85).getShippingFee()).isEqualByComparingTo("150000");
    }
    @Test void routeTiersAtBoundaries() {
        var maps=mock(GoogleMapsClient.class); var service=service(maps);
        double[] distances={3,3.001,7,7.001,15,15.001};
        String[] fees={"15000","25000","25000","35000","35000","38000"};
        for(int i=0;i<distances.length;i++) {
            when(maps.distance(anyDouble(),anyDouble(),anyDouble(),anyDouble())).thenReturn(distances[i]);
            assertThat(service.quote(10.8,106.6).getShippingFee()).isEqualByComparingTo(fees[i]);
            assertThat(service.quote(10.8,106.6).getMethod()).isEqualTo("google");
        }
    }
    @Test void invalidPairsRejected() {
        assertThatThrownBy(()->ShippingServiceImpl.validateCoordinates(10d,null)).isInstanceOf(AppException.class);
        assertThatThrownBy(()->ShippingServiceImpl.validateCoordinates(Double.NaN,0d)).isInstanceOf(AppException.class);
        assertThatThrownBy(()->ShippingServiceImpl.validateCoordinates(0d,181d)).isInstanceOf(AppException.class);
    }
    @Test void pinMustBeNearTheChosenWardAndFiveKmBoundaryIsEnforced() {
        var maps=mock(GoogleMapsClient.class); when(maps.enabled()).thenReturn(true);
        when(maps.geocodeWard(anyString())).thenReturn(Optional.of(new GoogleMapsClient.Location(10.97,106.49,"Củ Chi","id")));
        var service=service(maps);
        // ~1.56 km away -> MATCHED; warehouse ~23 km away -> MISMATCHED
        assertThat(service.matchPinToArea("Thành phố Hồ Chí Minh","Xã Củ Chi",10.98,106.50)).isEqualTo(PinAreaMatch.MATCHED);
        assertThat(service.matchPinToArea("Thành phố Hồ Chí Minh","Xã Củ Chi",10.8070354,106.6287031)).isEqualTo(PinAreaMatch.MISMATCHED);
        // Exactly ~4.95 km north vs ~5.05 km north
        double latInside=10.97 + (4.95 / 111.195);
        double latOutside=10.97 + (5.05 / 111.195);
        assertThat(service.matchPinToArea("Thành phố Hồ Chí Minh","Xã Củ Chi",latInside,106.49)).isEqualTo(PinAreaMatch.MATCHED);
        assertThat(service.matchPinToArea("Thành phố Hồ Chí Minh","Xã Củ Chi",latOutside,106.49)).isEqualTo(PinAreaMatch.MISMATCHED);
        verify(maps,times(1)).geocodeWard("Xã Củ Chi, Thành phố Hồ Chí Minh, Việt Nam");
    }
    @Test void anUnlocatableWardReturnsUnknownAndCachesMissForRetryWindow() {
        var maps=mock(GoogleMapsClient.class); when(maps.enabled()).thenReturn(true);
        when(maps.geocodeWard("Xã Củ Chi, Thành phố Hồ Chí Minh, Việt Nam"))
                .thenThrow(new AppException(ErrorCode.MAPS_UNAVAILABLE));
        when(maps.geocodeWard("Phường Mới, Thành phố Hồ Chí Minh, Việt Nam"))
                .thenReturn(Optional.empty());
        var service=service(maps);
        assertThat(service.matchPinToArea("Thành phố Hồ Chí Minh","Xã Củ Chi",10.8,106.6)).isEqualTo(PinAreaMatch.UNKNOWN);
        assertThat(service.matchPinToArea("Thành phố Hồ Chí Minh","Xã Củ Chi",10.8,106.6)).isEqualTo(PinAreaMatch.UNKNOWN);
        assertThat(service.matchPinToArea("Thành phố Hồ Chí Minh","Phường Mới",10.8,106.6)).isEqualTo(PinAreaMatch.UNKNOWN);
        assertThat(service.matchPinToArea("Thành phố Hồ Chí Minh","Phường Mới",10.8,106.6)).isEqualTo(PinAreaMatch.UNKNOWN);
        verify(maps,times(1)).geocodeWard("Xã Củ Chi, Thành phố Hồ Chí Minh, Việt Nam");
        verify(maps,times(1)).geocodeWard("Phường Mới, Thành phố Hồ Chí Minh, Việt Nam");
    }
    @Test void disabledMapsReturnsUnknownWithoutGeocoding() {
        var maps=mock(GoogleMapsClient.class); when(maps.enabled()).thenReturn(false);
        var service=service(maps);
        assertThat(service.matchPinToArea("Thành phố Hồ Chí Minh","Phường Bến Thành",10.8,106.6)).isEqualTo(PinAreaMatch.UNKNOWN);
        verify(maps,never()).geocodeWard(anyString());
    }
    @Test void wardCacheKeyCanonicalizesWhitespaceCaseAndUnicodeNormalization() {
        var maps=mock(GoogleMapsClient.class); when(maps.enabled()).thenReturn(true);
        when(maps.geocodeWard(anyString())).thenReturn(Optional.of(new GoogleMapsClient.Location(10.772,106.698,"Bến Thành","id")));
        var service=service(maps);
        assertThat(service.matchPinToArea("Thành phố Hồ Chí Minh","Phường Bến Thành",10.772,106.698)).isEqualTo(PinAreaMatch.MATCHED);
        assertThat(service.matchPinToArea("  THÀNH PHỐ  HỒ CHÍ MINH ","PHƯỜNG\tBẾN  THÀNH",10.772,106.698)).isEqualTo(PinAreaMatch.MATCHED);
        // NFD decomposed form of "Phường Bến Thành"
        String nfdWard="Phu\u031b\u01a1\u0300ng Be\u0302\u0301n Tha\u0300nh";
        assertThat(service.matchPinToArea("Thành phố Hồ Chí Minh",nfdWard,10.772,106.698)).isEqualTo(PinAreaMatch.MATCHED);
        verify(maps,times(1)).geocodeWard(anyString());
        assertThat(ShippingServiceImpl.wardCacheKey("Thành phố Hồ Chí Minh","Xã Thanh An"))
                .isNotEqualTo(ShippingServiceImpl.wardCacheKey("Thành phố Hồ Chí Minh","Xã Thạnh An"));
    }
    @Test void wardCacheEvictsLeastRecentlyUsedEntriesWhenOverLimit() {
        var maps=mock(GoogleMapsClient.class); when(maps.enabled()).thenReturn(true);
        when(maps.geocodeWard(anyString())).thenReturn(Optional.of(new GoogleMapsClient.Location(10.8,106.6,"Ward","id")));
        var service=service(maps);
        int limit=ShippingServiceImpl.MAX_WARD_CACHE_ENTRIES;
        for(int i=0;i<=limit;i++) {
            assertThat(service.matchPinToArea("Thành phố Hồ Chí Minh","Phường " + i,10.8,106.6)).isEqualTo(PinAreaMatch.MATCHED);
        }
        // Entry "Phường 0" was evicted as oldest when entry #limit was inserted; entry #limit stays cached.
        assertThat(service.matchPinToArea("Thành phố Hồ Chí Minh","Phường " + limit,10.8,106.6)).isEqualTo(PinAreaMatch.MATCHED);
        verify(maps,times(1)).geocodeWard("Phường " + limit + ", Thành phố Hồ Chí Minh, Việt Nam");
        assertThat(service.matchPinToArea("Thành phố Hồ Chí Minh","Phường 0",10.8,106.6)).isEqualTo(PinAreaMatch.MATCHED);
        verify(maps,times(2)).geocodeWard("Phường 0, Thành phố Hồ Chí Minh, Việt Nam");
    }

    private static final String HCM="Thành phố Hồ Chí Minh";
    private GoogleMapsClient wardMaps(double lat,double lng,Double routeKm) {
        var maps=mock(GoogleMapsClient.class); when(maps.enabled()).thenReturn(true);
        when(maps.geocodeWard(anyString())).thenReturn(Optional.of(new GoogleMapsClient.Location(lat,lng,"Ward","id")));
        when(maps.distance(anyDouble(),anyDouble(),anyDouble(),anyDouble())).thenReturn(routeKm);
        return maps;
    }
    @Test void aNearWardIsPricedByTheRouteToItsCentre() {
        var near=service(wardMaps(10.80,106.63,2.4)).quoteWard(HCM,"Phường Tây Thạnh").orElseThrow();
        assertThat(near.getShippingFee()).isEqualByComparingTo("15000");
        assertThat(near.getMethod()).isEqualTo("ward-estimate");
        assertThat(near.getDistanceKm()).isEqualTo(2.4);
        var middle=service(wardMaps(10.82,106.66,6.2)).quoteWard(HCM,"Phường Tân Sơn Nhất").orElseThrow();
        assertThat(middle.getShippingFee()).isEqualByComparingTo("25000");
    }
    @Test void aDisabledMapsClientNeverPricesAWardEstimate() {
        var maps=wardMaps(10.80,106.63,2.4); when(maps.enabled()).thenReturn(false);
        assertThat(service(maps).quoteWard(HCM,"Phường Tây Thạnh")).isEmpty();
        verify(maps,never()).distance(anyDouble(),anyDouble(),anyDouble(),anyDouble());
    }
    @Test void aVungTauWardAtRoadDistanceHitsTheCap() {
        var maps=wardMaps(10.349,107.084,107.3);
        var far=service(maps).quoteWard(HCM,"Phường Vũng Tàu").orElseThrow();
        assertThat(far.getShippingFee()).isEqualByComparingTo("150000");
        assertThat(far.getBaseFee()).isEqualByComparingTo("150000");
        assertThat(far.getDistanceKm()).isEqualTo(107.3);
        verify(maps).distance(10.8070354,106.6287031,10.349,107.084);
    }
    @Test void aFailedRouteFallsBackToTheRoadFactorEstimate() {
        var maps=wardMaps(10.349,107.084,null);
        var far=service(maps).quoteWard(HCM,"Phường Vũng Tàu").orElseThrow();
        double expected=ShippingServiceImpl.haversine(10.8070354,106.6287031,10.349,107.084)*1.3;
        assertThat(far.getDistanceKm()).isCloseTo(expected, within(0.001));
        assertThat(far.getShippingFee()).isEqualByComparingTo("150000");
        assertThat(far.getMethod()).isEqualTo("ward-estimate");
    }
    @Test void anUnlocatableWardHasNoEstimate() {
        var maps=mock(GoogleMapsClient.class); when(maps.enabled()).thenReturn(true);
        when(maps.geocodeWard(anyString())).thenThrow(new AppException(ErrorCode.MAPS_UNAVAILABLE));
        var service=service(maps);
        assertThat(service.quoteWard(HCM,"Xã Củ Chi")).isEmpty();
        assertThat(service.quoteWard(HCM,"Xã Củ Chi")).isEmpty();
        verify(maps,times(1)).geocodeWard(anyString());
        verify(maps,never()).distance(anyDouble(),anyDouble(),anyDouble(),anyDouble());
    }
    @Test void disabledMapsHasNoEstimateAndCallsNothing() {
        var maps=mock(GoogleMapsClient.class); when(maps.enabled()).thenReturn(false);
        assertThat(service(maps).quoteWard(HCM,"Phường Bến Thành")).isEmpty();
        verify(maps,never()).geocodeWard(anyString());
        verify(maps,never()).distance(anyDouble(),anyDouble(),anyDouble(),anyDouble());
    }
    @Test void theWardRouteIsCachedSoRepeatedQuotesAgreeWithoutCallingGoogleAgain() {
        var maps=wardMaps(10.349,107.084,107.3);
        var service=service(maps);
        var first=service.quoteWard(HCM,"Phường Vũng Tàu").orElseThrow();
        when(maps.distance(anyDouble(),anyDouble(),anyDouble(),anyDouble())).thenReturn(3.0);
        var second=service.quoteWard("  THÀNH PHỐ HỒ CHÍ MINH ","Phường  Vũng Tàu").orElseThrow();
        assertThat(second.getShippingFee()).isEqualByComparingTo(first.getShippingFee());
        assertThat(second.getDistanceKm()).isEqualTo(first.getDistanceKm());
        // Each call returns a fresh response so the caller's weight surcharge never leaks into the cache.
        assertThat(second).isNotSameAs(first);
        verify(maps,times(1)).geocodeWard(anyString());
        verify(maps,times(1)).distance(anyDouble(),anyDouble(),anyDouble(),anyDouble());
        // A pin check for the same ward reuses the cached centre.
        service.matchPinToArea(HCM,"Phường Vũng Tàu",10.35,107.08);
        verify(maps,times(1)).geocodeWard(anyString());
    }
    @Test void aFallbackEstimateIsAlsoCachedWithinTheRetryWindow() {
        var maps=wardMaps(10.349,107.084,null);
        var service=service(maps);
        var first=service.quoteWard(HCM,"Phường Vũng Tàu").orElseThrow();
        var second=service.quoteWard(HCM,"Phường Vũng Tàu").orElseThrow();
        assertThat(second.getDistanceKm()).isEqualTo(first.getDistanceKm());
        verify(maps,times(1)).distance(anyDouble(),anyDouble(),anyDouble(),anyDouble());
    }

    @Test void aWardCentreOutsideTheHcmBoundaryIsAMissNotARoute() {
        // "Phường An Phú" geocoded to Hà Nội: not a TP.HCM centre -> flat fallback, pin check UNKNOWN, retried later.
        var maps=wardMaps(21.03,105.85,1500.0);
        var service=service(maps);
        assertThat(service.quoteWard(HCM,"Phường An Phú")).isEmpty();
        assertThat(service.matchPinToArea(HCM,"Phường An Phú",10.80,106.75)).isEqualTo(PinAreaMatch.UNKNOWN);
        verify(maps,never()).distance(anyDouble(),anyDouble(),anyDouble(),anyDouble());
        verify(maps,times(1)).geocodeWard(anyString());
        // Other provinces are not held to the TP.HCM boundary.
        assertThat(service.matchPinToArea("Thành phố Hà Nội","Phường An Phú",21.03,105.85)).isEqualTo(PinAreaMatch.MATCHED);
    }
    @Test void aConcurrentFallbackNeverReplacesARoutedWardResult() throws Exception {
        var maps=mock(GoogleMapsClient.class); when(maps.enabled()).thenReturn(true);
        when(maps.geocodeWard(anyString())).thenReturn(Optional.of(new GoogleMapsClient.Location(10.349,107.084,"Ward","id")));
        var service=service(maps);
        var slowStarted=new java.util.concurrent.CountDownLatch(1);
        var routedStored=new java.util.concurrent.CountDownLatch(1);
        // Caller A's Routes call is slow and finally fails (fallback); caller B routes 107.3 km and stores it first.
        when(maps.distance(anyDouble(),anyDouble(),anyDouble(),anyDouble())).thenAnswer(call -> {
            if (slowStarted.getCount()==1) { slowStarted.countDown(); routedStored.await(5, java.util.concurrent.TimeUnit.SECONDS); return null; }
            return 107.3;
        });
        var slow=java.util.concurrent.CompletableFuture.supplyAsync(() -> service.quoteWard(HCM,"Phường Vũng Tàu").orElseThrow());
        assertThat(slowStarted.await(5, java.util.concurrent.TimeUnit.SECONDS)).isTrue();
        assertThat(service.quoteWard(HCM,"Phường Vũng Tàu").orElseThrow().getDistanceKm()).isEqualTo(107.3);
        routedStored.countDown();
        // The late fallback must not overwrite the routed entry; the slow caller also gets the routed price.
        assertThat(slow.get(5, java.util.concurrent.TimeUnit.SECONDS).getDistanceKm()).isEqualTo(107.3);
        assertThat(service.quoteWard(HCM,"Phường Vũng Tàu").orElseThrow().getDistanceKm()).isEqualTo(107.3);
        verify(maps,times(2)).distance(anyDouble(),anyDouble(),anyDouble(),anyDouble());
    }
    @Test void clearWardCachesForgetsCentresAndRoutes() {
        var maps=wardMaps(10.80,106.63,2.4);
        var service=service(maps);
        service.quoteWard(HCM,"Phường Tây Thạnh").orElseThrow();
        service.clearWardCaches();
        service.quoteWard(HCM,"Phường Tây Thạnh").orElseThrow();
        verify(maps,times(2)).geocodeWard(anyString());
        verify(maps,times(2)).distance(anyDouble(),anyDouble(),anyDouble(),anyDouble());
    }
}
