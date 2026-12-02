package com.springboot.fasearch.modules.order.service.impl;

import java.io.IOException;

import com.fasterxml.jackson.databind.ObjectMapper;

final class HoChiMinhShippingBoundary {
    private static final String RESOURCE = "/shipping/ho-chi-minh-boundary.geojson";
    private static final double[][][] RINGS = loadRings();

    private HoChiMinhShippingBoundary() {}

    static boolean contains(double latitude, double longitude) {
        if (!insideRing(RINGS[0], latitude, longitude)) return false;
        for (int i = 1; i < RINGS.length; i++) {
            if (insideRing(RINGS[i], latitude, longitude)) return false;
        }
        return true;
    }

    private static boolean insideRing(double[][] ring, double latitude, double longitude) {
        boolean inside = false;
        // GeoJSON uses [longitude, latitude]. Count crossings of a ray pointing east.
        for (int i = 1; i < ring.length; i++) {
            double[] start = ring[i - 1];
            double[] end = ring[i];
            if ((start[1] > latitude) == (end[1] > latitude)) continue;
            double intersection = start[0] + (end[0] - start[0]) * (latitude - start[1]) / (end[1] - start[1]);
            if (longitude < intersection) inside = !inside;
        }
        return inside;
    }

    private static double[][][] loadRings() {
        try (var input = HoChiMinhShippingBoundary.class.getResourceAsStream(RESOURCE)) {
            if (input == null) throw new IllegalStateException("Missing shipping boundary " + RESOURCE);
            var mapper = new ObjectMapper();
            var geometry = mapper.readTree(input);
            if (!"Polygon".equals(geometry.path("type").asText()) || geometry.path("coordinates").isEmpty()) {
                throw new IllegalStateException("Expected a GeoJSON Polygon in " + RESOURCE);
            }
            return mapper.treeToValue(geometry.get("coordinates"), double[][][].class);
        } catch (IOException error) {
            throw new IllegalStateException("Cannot read shipping boundary " + RESOURCE, error);
        }
    }
}
