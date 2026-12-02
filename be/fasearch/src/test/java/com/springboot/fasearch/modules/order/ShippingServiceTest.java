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
        when(maps.geocodeWard(anyString())).thenReturn(Optional.of(new GoogleMapsClient.Location(10.9,106.5,"Củ Chi","id")));
        var service=service(maps);
        // ~1.56 km away -> MATCHED; warehouse ~19.7 km away -> MISMATCHED
        assertThat(service.matchPinToArea("Thành phố Hồ Chí Minh","Xã Củ Chi",10.91,106.51)).isEqualTo(PinAreaMatch.MATCHED);
        assertThat(service.matchPinToArea("Thành phố Hồ Chí Minh","Xã Củ Chi",10.8070354,106.6287031)).isEqualTo(PinAreaMatch.MISMATCHED);
        // Exactly ~4.95 km north vs ~5.05 km north
        double latInside=10.9 + (4.95 / 111.195);
        double latOutside=10.9 + (5.05 / 111.195);
        assertThat(service.matchPinToArea("Thành phố Hồ Chí Minh","Xã Củ Chi",latInside,106.5)).isEqualTo(PinAreaMatch.MATCHED);
        assertThat(service.matchPinToArea("Thành phố Hồ Chí Minh","Xã Củ Chi",latOutside,106.5)).isEqualTo(PinAreaMatch.MISMATCHED);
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
}
