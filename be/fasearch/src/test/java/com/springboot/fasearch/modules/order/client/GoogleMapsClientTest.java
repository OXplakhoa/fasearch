package com.springboot.fasearch.modules.order.client;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

class GoogleMapsClientTest {
    private static final ObjectMapper JSON = new ObjectMapper();

    @ParameterizedTest
    @ValueSource(strings = {
            "ward",
            "sublocality",
            "sublocality_level_1",
            "administrative_area_level_3",
            "administrative_area_level_4"
    })
    void geocodeWardAcceptsExactWardLevelResult(String wardType) throws Exception {
        var calls = new AtomicInteger();
        var client = stubClient("""
                {
                  "results": [{
                    "formatted_address": "Phường Bến Thành, Thành phố Hồ Chí Minh, Việt Nam",
                    "place_id": "place-ward",
                    "types": ["%s", "political"],
                    "geometry": { "location": { "lat": 10.772, "lng": 106.698 } }
                  }]
                }
                """.formatted(wardType), calls);

        var location = client.geocodeWard("Phường Bến Thành, Thành phố Hồ Chí Minh, Việt Nam");

        assertThat(location).isPresent();
        assertThat(location.get().latitude()).isEqualTo(10.772);
        assertThat(location.get().longitude()).isEqualTo(106.698);
        assertThat(location.get().placeId()).isEqualTo("place-ward");
        assertThat(calls.get()).isEqualTo(1);
    }

    @Test
    void geocodeWardIgnoresPartialMatchEvenWithWardType() throws Exception {
        var client = stubClient("""
                {
                  "results": [{
                    "formatted_address": "Thành phố Hồ Chí Minh, Việt Nam",
                    "place_id": "place-partial",
                    "partial_match": true,
                    "types": ["sublocality_level_1", "political"],
                    "geometry": { "location": { "lat": 10.8231, "lng": 106.6297 } }
                  }]
                }
                """, new AtomicInteger());

        assertThat(client.geocodeWard("Phường Mới, Thành phố Hồ Chí Minh, Việt Nam")).isEmpty();
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "locality",
            "administrative_area_level_1",
            "administrative_area_level_2",
            "country",
            "street_address"
    })
    void geocodeWardRejectsCityProvinceAndDistrictFallbacks(String fallbackType) throws Exception {
        var client = stubClient("""
                {
                  "results": [{
                    "formatted_address": "Thành phố Hồ Chí Minh, Việt Nam",
                    "place_id": "place-city",
                    "types": ["%s", "political"],
                    "geometry": { "location": { "lat": 10.8231, "lng": 106.6297 } }
                  }]
                }
                """.formatted(fallbackType), new AtomicInteger());

        assertThat(client.geocodeWard("Xã Mới, Thành phố Hồ Chí Minh, Việt Nam")).isEmpty();
    }

    @Test
    void geocodeWardSkipsPartialFirstEntryAndPicksValidWardEntry() throws Exception {
        var client = stubClient("""
                {
                  "results": [
                    {
                      "formatted_address": "Thành phố Hồ Chí Minh, Việt Nam",
                      "place_id": "place-city",
                      "partial_match": true,
                      "types": ["locality", "political"],
                      "geometry": { "location": { "lat": 10.8231, "lng": 106.6297 } }
                    },
                    {
                      "formatted_address": "Xã Củ Chi, Thành phố Hồ Chí Minh, Việt Nam",
                      "place_id": "place-cuchi",
                      "types": ["administrative_area_level_3", "political"],
                      "geometry": { "location": { "lat": 10.973, "lng": 106.493 } }
                    }
                  ]
                }
                """, new AtomicInteger());

        var location = client.geocodeWard("Xã Củ Chi, Thành phố Hồ Chí Minh, Việt Nam");

        assertThat(location).isPresent();
        assertThat(location.get().placeId()).isEqualTo("place-cuchi");
    }

    @Test
    void geocodeWardReturnsEmptyOnZeroResultsOrDisabledClient() throws Exception {
        var empty = stubClient("""
                { "results": [], "status": "ZERO_RESULTS" }
                """, new AtomicInteger());
        assertThat(empty.geocodeWard("Không Tồn Tại, Việt Nam")).isEmpty();

        var calls = new AtomicInteger();
        var disabled = new GoogleMapsClient() {
            @Override
            public boolean enabled() {
                return false;
            }

            @Override
            protected JsonNode call(String cacheKey, String url, Object body, String mask) {
                calls.incrementAndGet();
                throw new AssertionError("Disabled client must not call Google Maps");
            }
        };
        assertThat(disabled.geocodeWard("Phường Bến Thành, Thành phố Hồ Chí Minh, Việt Nam")).isEmpty();
        assertThat(calls.get()).isZero();
    }

    @Test
    void explicitlyDisabledClientIgnoresAnyConfiguredKey() {
        assertThat(new GoogleMapsClient(false).enabled()).isFalse();
        assertThat(new GoogleMapsClient(false).distance(10.8, 106.6, 10.9, 106.7)).isNull();
    }

    private static GoogleMapsClient stubClient(String payload, AtomicInteger calls) throws Exception {
        JsonNode node = JSON.readTree(payload);
        return new GoogleMapsClient() {
            @Override
            public boolean enabled() {
                return true;
            }

            @Override
            protected JsonNode call(String cacheKey, String url, Object body, String mask) {
                calls.incrementAndGet();
                return node;
            }
        };
    }
}
