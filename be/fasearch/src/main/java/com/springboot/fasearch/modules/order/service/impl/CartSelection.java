package com.springboot.fasearch.modules.order.service.impl;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.order.entity.CartItem;
import com.springboot.fasearch.modules.product.entity.ProductVariant;
import com.springboot.fasearch.modules.product.repository.ProductVariantRepository;

/**
 * Resolves an optional subset of cart SKU IDs against the caller's cart.
 * An omitted list selects all purchasable cart lines for checkout. An explicit
 * empty list or a SKU outside the cart fails with 400. A selected hidden SKU
 * fails with 409 so checkout can refresh the cart.
 */
public final class CartSelection {

    public static final int MAX_SELECTED_ITEMS = 200;

    private CartSelection() {}

    public static void validateRaw(List<Long> selectedSkuIds) {
        if (selectedSkuIds == null) return;
        if (selectedSkuIds.isEmpty()) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Vui lòng chọn ít nhất một sản phẩm để thanh toán.");
        }
        if (selectedSkuIds.size() > MAX_SELECTED_ITEMS) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Danh sách sản phẩm đã chọn vượt quá giới hạn.");
        }
        for (Long skuId : selectedSkuIds) {
            if (skuId == null || skuId <= 0) {
                throw new AppException(ErrorCode.INVALID_REQUEST, "Mã sản phẩm đã chọn không hợp lệ.");
            }
        }
    }

    public static List<CartItem> select(List<CartItem> allItems, List<Long> selectedSkuIds) {
        validateRaw(selectedSkuIds);
        List<CartItem> source = allItems == null ? List.of() : allItems;
        if (selectedSkuIds == null) {
            List<CartItem> copy = new ArrayList<>(source);
            copy.sort(Comparator.comparing(item -> item.getId().getSkuId()));
            return copy;
        }
        Set<Long> requested = new LinkedHashSet<>(selectedSkuIds);
        Map<Long, CartItem> bySku = new LinkedHashMap<>();
        for (CartItem item : source) {
            bySku.put(item.getId().getSkuId(), item);
        }
        List<CartItem> chosen = new ArrayList<>(requested.size());
        for (Long skuId : requested) {
            CartItem found = bySku.get(skuId);
            if (found == null) {
                throw new AppException(ErrorCode.INVALID_REQUEST, "Một số sản phẩm đã chọn không có trong giỏ hàng.");
            }
            chosen.add(found);
        }
        chosen.sort(Comparator.comparing(item -> item.getId().getSkuId()));
        return chosen;
    }

    static List<ProductVariant> loadPurchasableVariants(ProductVariantRepository variants, List<CartItem> items) {
        if (items.isEmpty()) return List.of();
        return variants.findPurchasableByIdIn(items.stream().map(item -> item.getId().getSkuId()).toList());
    }

    static List<CartItem> selectPurchasable(ProductVariantRepository variants, List<CartItem> allItems,
            List<Long> selectedSkuIds) {
        List<CartItem> selected = select(allItems, selectedSkuIds);
        Set<Long> purchasableIds = loadPurchasableVariants(variants, selected).stream()
                .map(ProductVariant::getId).collect(Collectors.toSet());
        List<CartItem> purchasable = selected.stream()
                .filter(item -> purchasableIds.contains(item.getId().getSkuId())).toList();
        if (selectedSkuIds != null && purchasable.size() != selected.size()) {
            throw new AppException(ErrorCode.CART_SKU_UNAVAILABLE);
        }
        return purchasable;
    }

    public static String canonical(List<Long> selectedSkuIds) {
        if (selectedSkuIds == null) return "";
        return selectedSkuIds.stream()
                .filter(id -> id != null && id > 0)
                .distinct()
                .sorted()
                .map(String::valueOf)
                .collect(Collectors.joining(","));
    }
}
