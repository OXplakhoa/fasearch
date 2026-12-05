package com.springboot.fasearch.modules.order.service.impl;

import java.io.IOException;
import java.text.Normalizer;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.stream.Collectors;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.springboot.fasearch.common.search.SearchTextNormalizer;
import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.exception.FieldErrorDetail;

final class VietnamShippingAreas {
    static final String HO_CHI_MINH_CODE = "79";
    private static final String RESOURCE = "/shipping/vietnam-address.json";
    private static final Map<String, Province> PROVINCES = loadProvinces();

    private VietnamShippingAreas() {}

    static Province requireProvince(String name) {
        Province province = PROVINCES.get(normalize(name));
        if (province == null) {
            throw invalid("province", "Chọn tỉnh/thành phố.");
        }
        return province;
    }

    static boolean isHoChiMinh(String provinceName) {
        Province province = PROVINCES.get(normalize(provinceName));
        return province != null && HO_CHI_MINH_CODE.equals(province.code());
    }

    static AppException invalid(String field, String reason) {
        return new AppException(ErrorCode.INVALID_SHIPPING_ADDRESS, ErrorCode.INVALID_SHIPPING_ADDRESS.getMessage(),
                List.of(new FieldErrorDetail(field, reason)));
    }

    record Province(String code, String name, Map<String, String> wards) {
        String requireWard(String name) {
            String canonical = wards.get(normalizeWard(name));
            if (canonical == null) {
                throw invalid("ward", "Chọn phường/xã.");
            }
            return canonical;
        }

        void requireMatchingAddress(String address, String ward) {
            String[] parts = address == null ? new String[0] : address.split(",", -1);
            int size = parts.length;
            if (size < 3 || address.length() > 255
                    || String.join(",", Arrays.copyOf(parts, size - 2)).strip().length() < 5
                    || !normalizeWard(parts[size - 2]).equals(normalizeWard(ward))
                    || !equals(PROVINCES.get(normalize(parts[size - 1])))) {
                throw invalid("deliveryAddress", "Địa chỉ giao hàng chưa hợp lệ.");
            }
        }
    }

    private record SourceProvince(String code, String name, List<String> wards) {}

    private static Map<String, Province> loadProvinces() {
        Map<String, Province> provinces = new HashMap<>();
        try (var input = VietnamShippingAreas.class.getResourceAsStream(RESOURCE)) {
            if (input == null) throw new IllegalStateException("Missing shipping area resource " + RESOURCE);
            for (SourceProvince source : new ObjectMapper().readValue(input, SourceProvince[].class)) {
                var province = new Province(source.code(), source.name(), source.wards().stream()
                        .collect(Collectors.toUnmodifiableMap(
                                VietnamShippingAreas::normalizeWard,
                                ward -> ward,
                                (first, ignored) -> first)));
                String name = normalize(source.name());
                provinces.put(name, province);
                provinces.put(name.replaceFirst("^(tinh|thanh pho) ", ""), province);
                if (name.startsWith("thanh pho ")) provinces.put("tp " + name.substring("thanh pho ".length()), province);
                if (source.code().equals(HO_CHI_MINH_CODE)) {
                    provinces.put("hcm", province);
                    provinces.put("tp hcm", province);
                    provinces.put("tphcm", province);
                }
            }
        } catch (IOException error) {
            throw new IllegalStateException("Cannot read shipping areas from " + RESOURCE, error);
        }
        return Map.copyOf(provinces);
    }

    private static String normalize(String name) {
        if (name == null) return "";
        return SearchTextNormalizer.normalize(Normalizer.normalize(name, Normalizer.Form.NFC).replace('.', ' '));
    }

    private static String normalizeWard(String name) {
        if (name == null) return "";
        return Normalizer.normalize(name.strip().toLowerCase(Locale.ROOT), Normalizer.Form.NFC)
                .replaceAll("\\p{javaWhitespace}+", " ");
    }
}
