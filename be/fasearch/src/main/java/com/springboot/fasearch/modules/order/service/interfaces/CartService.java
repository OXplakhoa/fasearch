package com.springboot.fasearch.modules.order.service.interfaces;

import com.springboot.fasearch.modules.order.dto.request.CartItemReq;
import com.springboot.fasearch.modules.order.dto.request.CartItemUpdateReq;
import com.springboot.fasearch.modules.order.dto.response.CartRes;
import com.springboot.fasearch.modules.khuyenmai.dto.request.CartQuoteRequest;
import com.springboot.fasearch.modules.khuyenmai.dto.response.CartQuoteResponse;

public interface CartService {

    CartRes getMyCart();

    CartQuoteResponse quote(CartQuoteRequest request);

    /** Units that a quote or order for this selection would ship (demo lines, selected cart lines, or the whole cart). */
    long selectedUnitCount(java.util.List<Long> selectedSkuIds, java.util.List<CartQuoteRequest.DemoItem> demoItems);

    CartRes addItemToCart(CartItemReq req);

    CartRes updateItemQuantity(Long skuId, CartItemUpdateReq req);

    CartRes removeItemFromCart(Long skuId);

    void clearCart();
}
