package com.springboot.fasearch.modules.order.service.impl;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.TreeMap;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.inventory.entity.Inventory;
import com.springboot.fasearch.modules.inventory.repository.InventoryRepository;
import com.springboot.fasearch.modules.khuyenmai.dto.request.CartQuoteRequest;
import com.springboot.fasearch.modules.khuyenmai.dto.response.CartQuoteResponse;
import com.springboot.fasearch.modules.khuyenmai.service.interfaces.CheckoutBenefitService;
import com.springboot.fasearch.modules.loyalty.service.interfaces.LoyaltyService;
import com.springboot.fasearch.modules.order.dto.request.CartItemReq;
import com.springboot.fasearch.modules.order.dto.request.CartItemUpdateReq;
import com.springboot.fasearch.modules.order.dto.response.CartItemRes;
import com.springboot.fasearch.modules.order.dto.response.CartItemRes.UnavailableReason;
import com.springboot.fasearch.modules.order.dto.response.CartRes;
import com.springboot.fasearch.modules.order.entity.Cart;
import com.springboot.fasearch.modules.order.entity.CartItem;
import com.springboot.fasearch.modules.order.entity.CartItemId;
import com.springboot.fasearch.modules.order.repository.CartItemRepository;
import com.springboot.fasearch.modules.order.repository.CartRepository;
import com.springboot.fasearch.modules.order.service.interfaces.CartService;
import com.springboot.fasearch.modules.product.entity.Product;
import com.springboot.fasearch.modules.product.entity.ProductVariant;
import com.springboot.fasearch.modules.product.repository.ProductVariantRepository;
import com.springboot.fasearch.modules.sale.service.SalePricingService;
import com.springboot.fasearch.modules.user.entity.Customer;
import com.springboot.fasearch.modules.user.repository.UserRepository;
import com.springboot.fasearch.security.SecurityUtils;
import com.springboot.fasearch.shared.history.HistoryNameLookup;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class CartServiceImpl implements CartService {

    private final CartRepository cartRepository;
    private final CartItemRepository cartItemRepository;
    private final UserRepository userRepository;
    private final ProductVariantRepository productVariantRepository;
    private final InventoryRepository inventoryRepository;
    private final CheckoutBenefitService checkoutBenefitService;
    private final SalePricingService salePricing;
    private final HistoryNameLookup historyNames;

    private Customer getCurrentCustomer() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated()) {
            throw new AppException(ErrorCode.UNAUTHENTICATED);
        }
        String username = auth.getName();
        return userRepository.findByAccount_Username(username)
                .orElseThrow(() -> new AppException(ErrorCode.CUSTOMER_NOT_FOUND));
    }

    private Cart getOrCreateCart(Customer customer) {
        return cartRepository.findByCustomerIdForUpdate(customer.getId())
                .orElseGet(() -> cartRepository.save(Cart.builder()
                        .customer(customer)
                        .totalItems(0)
                        .build()));
    }

    private CartRes buildCartResponse(Cart cart) {
        List<CartItem> items = cartItemRepository.findById_CartId(cart.getId());
        Map<Long, ProductVariant> purchasable = CartSelection.loadPurchasableVariants(productVariantRepository, items)
                .stream().collect(Collectors.toMap(ProductVariant::getId, Function.identity()));
        List<CartItem> purchasableItems = items.stream()
                .filter(item -> purchasable.containsKey(item.getId().getSkuId())).toList();
        var sales = salePricing.resolveCart(purchasableItems);
        var snapshots = historyNames.bySkuIds(items.stream().map(item -> item.getId().getSkuId())
                .filter(skuId -> !purchasable.containsKey(skuId)).toList());
        Map<Long, Integer> stockBySku = new HashMap<>();
        if (!purchasable.isEmpty()) {
            for (Inventory inv : inventoryRepository.findByVariantIdIn(purchasable.keySet())) {
                stockBySku.put(inv.getVariant().getId(), inv.getAvailableStock() == null ? 0 : inv.getAvailableStock());
            }
        }

        List<CartItemRes> itemResponses = new ArrayList<>();
        BigDecimal subTotal = BigDecimal.ZERO;
        int totalQuantity = 0;

        for (CartItem item : items) {
            Long skuId = item.getId().getSkuId();
            totalQuantity += item.getQuantity();
            ProductVariant variant = purchasable.get(skuId);
            if (variant == null) {
                var snapshot = historyNames.of(snapshots, skuId);
                itemResponses.add(CartItemRes.builder()
                        .skuId(skuId)
                        .productName(snapshot.productName())
                        .color(snapshot.color())
                        .size(snapshot.size())
                        .barcode(snapshot.barcode())
                        .imageUrl(snapshot.imageUrl())
                        .quantity(item.getQuantity())
                        .unitPrice(BigDecimal.ZERO)
                        .totalPrice(BigDecimal.ZERO)
                        .availableStock(0)
                        .available(false)
                        .unavailableReason(UnavailableReason.HIDDEN)
                        .build());
                continue;
            }
            Product product = variant.getProduct();

            var sale = sales.get(product.getId());
            BigDecimal basePrice = sale == null ? product.getPrice() : sale.salePrice();
            BigDecimal additionalPrice = variant.getAdditionalPrice() != null ? variant.getAdditionalPrice() : BigDecimal.ZERO;
            BigDecimal unitPrice = basePrice.add(additionalPrice);
            BigDecimal totalPrice = unitPrice.multiply(BigDecimal.valueOf(item.getQuantity()));
            int availableStock = Math.max(0, stockBySku.getOrDefault(skuId, 0));

            subTotal = subTotal.add(totalPrice);

            itemResponses.add(CartItemRes.builder()
                    .skuId(variant.getId())
                    .productName(product.getProductName())
                    .color(variant.getColor())
                    .size(variant.getSize())
                    .barcode(variant.getBarcode())
                    .imageUrl(product.getImageUrl())
                    .unitPrice(unitPrice)
                    .originalUnitPrice(sale == null ? null : product.getPrice().add(additionalPrice))
                    .saleEndsAt(sale == null ? null : sale.endsAt())
                    .quantity(item.getQuantity())
                    .totalPrice(totalPrice)
                    .availableStock(availableStock)
                    .available(availableStock > 0)
                    .build());
        }

        cart.setTotalItems(totalQuantity);
        cartRepository.save(cart);

        return CartRes.builder()
                .cartId(cart.getId())
                .totalItems(totalQuantity)
                .subTotal(subTotal)
                .items(itemResponses)
                .build();
    }

    @Override
    @Transactional
    public CartRes getMyCart() {
        Customer customer = getCurrentCustomer();
        if (SecurityUtils.isDemoAccount()) {
            // Use the customer ID as the key for the empty response, without creating a shared cart.
            return CartRes.builder().cartId(customer.getId()).totalItems(0)
                    .subTotal(BigDecimal.ZERO).items(List.of()).build();
        }
        Cart cart = getOrCreateCart(customer);
        return buildCartResponse(cart);
    }

    @Override
    @Transactional(readOnly = true)
    public CartQuoteResponse quote(CartQuoteRequest request) {
        CartSelection.validateRaw(request.getSelectedSkuIds());
        if (SecurityUtils.isDemoAccount()) {
            if (request.getSelectedSkuIds() != null || LoyaltyService.parsePoints(request.getRedeemedPoints()) != 0) {
                throw new AppException(ErrorCode.INVALID_REQUEST);
            }
            return checkoutBenefitService.quote(demoQuoteItems(request.getDemoItems()), null,
                    request.getVoucherCode(), 0);
        }
        if (request.getDemoItems() != null) throw new AppException(ErrorCode.INVALID_REQUEST);
        Customer customer = getCurrentCustomer();
        Cart cart = cartRepository.findByCustomerId(customer.getId())
                .orElseThrow(() -> new com.springboot.fasearch.exception.AppException(
                        com.springboot.fasearch.exception.ErrorCode.CART_EMPTY));
        List<CartItem> selectedItems = CartSelection.selectPurchasable(productVariantRepository,
                cartItemRepository.findById_CartId(cart.getId()), request.getSelectedSkuIds());
        return checkoutBenefitService.quote(selectedItems, customer.getId(),
                request.getVoucherCode(), LoyaltyService.parsePoints(request.getRedeemedPoints()));
    }

    @Override
    @Transactional(readOnly = true)
    public long selectedUnitCount(List<Long> selectedSkuIds, List<CartQuoteRequest.DemoItem> demoItems) {
        CartSelection.validateRaw(selectedSkuIds);
        if (SecurityUtils.isDemoAccount()) {
            if (selectedSkuIds != null) throw new AppException(ErrorCode.INVALID_REQUEST);
            return demoQuoteItems(demoItems).stream().mapToLong(CartItem::getQuantity).sum();
        }
        if (demoItems != null) throw new AppException(ErrorCode.INVALID_REQUEST);
        Cart cart = cartRepository.findByCustomerId(getCurrentCustomer().getId())
                .orElseThrow(() -> new AppException(ErrorCode.CART_EMPTY));
        return CartSelection.selectPurchasable(productVariantRepository,
                cartItemRepository.findById_CartId(cart.getId()), selectedSkuIds)
                .stream().mapToLong(CartItem::getQuantity).sum();
    }

    private List<CartItem> demoQuoteItems(List<CartQuoteRequest.DemoItem> requested) {
        if (requested == null || requested.isEmpty()) throw new AppException(ErrorCode.CART_EMPTY);
        if (requested.size() > CartSelection.MAX_SELECTED_ITEMS) throw new AppException(ErrorCode.INVALID_REQUEST);

        Map<Long, Integer> quantities = new TreeMap<>();
        for (var line : requested) {
            if (line == null || line.skuId() == null || line.skuId() <= 0 || line.quantity() == null
                    || line.quantity() < 1 || line.quantity() > 999
                    || quantities.putIfAbsent(line.skuId(), line.quantity()) != null) {
                throw new AppException(ErrorCode.INVALID_REQUEST);
            }
        }

        var variants = productVariantRepository.findPurchasableByIdIn(quantities.keySet());
        if (variants.size() != quantities.size()) throw new AppException(ErrorCode.CART_SKU_UNAVAILABLE);

        var available = new HashMap<Long, Integer>();
        for (var inventory : inventoryRepository.findByVariantIdIn(quantities.keySet())) {
            available.put(inventory.getVariant().getId(), inventory.getAvailableStock());
        }
        return variants.stream().sorted(java.util.Comparator.comparing(ProductVariant::getId)).map(variant -> {
            int quantity = quantities.get(variant.getId());
            Integer stock = available.get(variant.getId());
            if (stock == null || stock < quantity) throw new AppException(ErrorCode.INSUFFICIENT_STOCK);
            return CartItem.builder().variant(variant).quantity(quantity).build();
        }).toList();
    }

    @Override
    @Transactional
    public CartRes addItemToCart(CartItemReq req) {
        Customer customer = getCurrentCustomer();
        Cart cart = getOrCreateCart(customer);

        Long skuId = req.getSkuId();
        List<ProductVariant> variants = productVariantRepository.findPurchasableByIdIn(List.of(skuId));
        if (variants.isEmpty()) {
            if (!productVariantRepository.existsForPublishedProductIncludingHidden(skuId)) {
                throw new AppException(ErrorCode.VARIANT_NOT_FOUND);
            }
            if (!Boolean.TRUE.equals(req.getRetainUnavailable())) {
                throw new AppException(ErrorCode.CART_SKU_UNAVAILABLE);
            }
            cartItemRepository.retainUnavailableLine(cart.getId(), skuId, req.getQuantity());
            return buildCartResponse(cart);
        }
        ProductVariant variant = variants.getFirst();

        Inventory inventory = inventoryRepository.findByVariantId(variant.getId())
                .orElseThrow(() -> new AppException(ErrorCode.INSUFFICIENT_STOCK));

        CartItemId cartItemId = new CartItemId(cart.getId(), variant.getId());
        CartItem cartItem = cartItemRepository.findById(cartItemId).orElse(null);

        int currentQty = cartItem != null ? cartItem.getQuantity() : 0;
        int targetQty = currentQty + req.getQuantity();

        if (inventory.getAvailableStock() < targetQty) {
            throw new AppException(ErrorCode.INSUFFICIENT_STOCK);
        }

        if (cartItem != null) {
            cartItem.setQuantity(targetQty);
            cartItemRepository.save(cartItem);
        } else {
            CartItem newItem = CartItem.builder()
                    .id(cartItemId)
                    .cart(cart)
                    .variant(variant)
                    .quantity(targetQty)
                    .build();
            cartItemRepository.save(newItem);
        }

        return buildCartResponse(cart);
    }

    @Override
    @Transactional
    public CartRes updateItemQuantity(Long skuId, CartItemUpdateReq req) {
        Customer customer = getCurrentCustomer();
        Cart cart = getOrCreateCart(customer);

        CartItemId cartItemId = new CartItemId(cart.getId(), skuId);
        CartItem cartItem = cartItemRepository.findById(cartItemId)
                .orElseThrow(() -> new AppException(ErrorCode.CART_ITEM_NOT_FOUND));
        if (productVariantRepository.findPurchasableByIdIn(List.of(skuId)).isEmpty()) {
            throw new AppException(ErrorCode.CART_SKU_UNAVAILABLE);
        }

        Inventory inventory = inventoryRepository.findByVariantId(skuId)
                .orElseThrow(() -> new AppException(ErrorCode.INSUFFICIENT_STOCK));

        if (inventory.getAvailableStock() < req.getQuantity()) {
            throw new AppException(ErrorCode.INSUFFICIENT_STOCK);
        }

        cartItem.setQuantity(req.getQuantity());
        cartItemRepository.save(cartItem);

        return buildCartResponse(cart);
    }

    @Override
    @Transactional
    public CartRes removeItemFromCart(Long skuId) {
        Customer customer = getCurrentCustomer();
        Cart cart = getOrCreateCart(customer);

        CartItemId cartItemId = new CartItemId(cart.getId(), skuId);
        if (cartItemRepository.deleteLine(cartItemId) == 0) {
            throw new AppException(ErrorCode.CART_ITEM_NOT_FOUND);
        }

        return buildCartResponse(cart);
    }

    @Override
    @Transactional
    public void clearCart() {
        Customer customer = getCurrentCustomer();
        Cart cart = getOrCreateCart(customer);

        cartItemRepository.deleteAllByCartId(cart.getId());
        cart.setTotalItems(0);
        cartRepository.save(cart);
    }
}
