package com.springboot.fasearch.modules.order;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

import org.junit.jupiter.api.Test;

import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.order.entity.CartItem;
import com.springboot.fasearch.modules.order.entity.CartItemId;
import com.springboot.fasearch.modules.order.service.impl.CartSelection;

class CartSelectionTest {

    private CartItem item(long skuId, int qty) {
        return CartItem.builder()
                .id(new CartItemId(1L, skuId))
                .quantity(qty)
                .build();
    }

    @Test
    void nullSelectionReturnsSortedWholeCart() {
        List<CartItem> all = List.of(item(30L, 1), item(10L, 2));
        List<CartItem> chosen = CartSelection.select(all, null);
        assertThat(chosen).extracting(i -> i.getId().getSkuId()).containsExactly(10L, 30L);
    }

    @Test
    void subsetSelectionDeduplicatesSortsAndExcludesOthers() {
        List<CartItem> all = List.of(item(30L, 1), item(10L, 2), item(20L, 3));
        List<CartItem> chosen = CartSelection.select(all, List.of(30L, 10L, 30L));
        assertThat(chosen).extracting(i -> i.getId().getSkuId()).containsExactly(10L, 30L);
    }

    @Test
    void emptySelectionIsRejectedWith400() {
        List<CartItem> all = List.of(item(10L, 1));
        assertThatThrownBy(() -> CartSelection.select(all, List.of()))
                .isInstanceOf(AppException.class)
                .satisfies(ex -> assertThat(((AppException) ex).getErrorCode()).isEqualTo(ErrorCode.INVALID_REQUEST));
    }

    @Test
    void foreignOrMissingSkuIsRejectedWith400() {
        List<CartItem> all = List.of(item(10L, 1));
        assertThatThrownBy(() -> CartSelection.select(all, List.of(10L, 999L)))
                .isInstanceOf(AppException.class)
                .satisfies(ex -> assertThat(((AppException) ex).getErrorCode()).isEqualTo(ErrorCode.INVALID_REQUEST));
    }

    @Test
    void nullNegativeOrOversizedSelectionIsRejectedWith400() {
        List<CartItem> all = List.of(item(10L, 1));
        assertThatThrownBy(() -> CartSelection.select(all, Arrays.asList(10L, null)))
                .isInstanceOf(AppException.class)
                .satisfies(ex -> assertThat(((AppException) ex).getErrorCode()).isEqualTo(ErrorCode.INVALID_REQUEST));
        assertThatThrownBy(() -> CartSelection.select(all, List.of(0L)))
                .isInstanceOf(AppException.class)
                .satisfies(ex -> assertThat(((AppException) ex).getErrorCode()).isEqualTo(ErrorCode.INVALID_REQUEST));
        List<Long> tooMany = new ArrayList<>();
        for (long i = 1; i <= CartSelection.MAX_SELECTED_ITEMS + 1; i++) tooMany.add(i);
        assertThatThrownBy(() -> CartSelection.validateRaw(tooMany))
                .isInstanceOf(AppException.class)
                .satisfies(ex -> assertThat(((AppException) ex).getErrorCode()).isEqualTo(ErrorCode.INVALID_REQUEST));
    }

    @Test
    void canonicalNormalizesOrderAndDuplicates() {
        assertThat(CartSelection.canonical(null)).isEmpty();
        assertThat(CartSelection.canonical(List.of(30L, 10L, 30L, 20L))).isEqualTo("10,20,30");
    }
}
