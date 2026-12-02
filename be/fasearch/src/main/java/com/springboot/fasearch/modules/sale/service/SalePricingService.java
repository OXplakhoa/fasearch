package com.springboot.fasearch.modules.sale.service;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.sale.dto.SalePriced;
import com.springboot.fasearch.modules.sale.dto.SaleView;
import com.springboot.fasearch.modules.sale.entity.SaleCampaignItem;
import com.springboot.fasearch.modules.sale.repository.SaleCampaignItemRepository;

import lombok.RequiredArgsConstructor;

/**
 * Single source of truth for sale prices. A product is on sale only while its campaign is active and inside its
 * window and, for limited items, while enough units remain for the quantity being bought. Otherwise the regular
 * price applies.
 */
@Service
@RequiredArgsConstructor
public class SalePricingService {
    public static final ZoneId STORE_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");

    private final SaleCampaignItemRepository items;
    private final com.springboot.fasearch.modules.sale.repository.SaleCampaignRepository campaigns;

    /** A sale that applies to a purchase: the claimed item row plus the price to charge. */
    public record AppliedSale(Long itemId, BigDecimal salePrice, BigDecimal originalPrice, Integer remaining, OffsetDateTime endsAt) {
    }

    // ---- display ----

    @Transactional(readOnly = true)
    public Map<Long, SaleView> views(Map<Long, BigDecimal> priceByProduct, boolean includeSoldOut) {
        return views(priceByProduct, null, includeSoldOut);
    }

    private Map<Long, SaleView> views(Map<Long, BigDecimal> priceByProduct, Long campaignId, boolean includeSoldOut) {
        if (priceByProduct.isEmpty()) return Map.of();
        Map<Long, SaleView> best = new HashMap<>();
        for (SaleCampaignItem item : items.findLive(priceByProduct.keySet(), campaignId, Instant.now())) {
            BigDecimal original = priceByProduct.get(item.getProductId());
            BigDecimal price = item.priceFor(original);
            if (price == null) continue;
            boolean soldOut = item.remaining() != null && item.remaining() <= 0;
            if (soldOut && !includeSoldOut) continue;
            SaleView view = view(item, original, price, soldOut);
            SaleView current = best.get(item.getProductId());
            if (current == null || (current.soldOut() && !soldOut)
                    || (current.soldOut() == soldOut && view.salePrice().compareTo(current.salePrice()) < 0)) {
                best.put(item.getProductId(), view);
            }
        }
        return best;
    }

    private SaleView view(SaleCampaignItem item, BigDecimal original, BigDecimal price, boolean soldOut) {
        int percent = original.signum() <= 0 ? 0
                : original.subtract(price).multiply(BigDecimal.valueOf(100)).divide(original, 0, java.math.RoundingMode.HALF_UP).intValue();
        return new SaleView(item.getId(), item.getCampaign().getSlug(), original, price, Math.max(percent, 1),
                item.getCampaign().getEndsAt().atZone(STORE_ZONE).toOffsetDateTime(), item.getQuota(), item.remaining(), soldOut);
    }

    @Transactional(readOnly = true)
    public void overlay(Collection<? extends SalePriced> products, boolean includeSoldOut) {
        overlay(products, null, includeSoldOut);
    }

    @Transactional(readOnly = true)
    public void overlay(Collection<? extends SalePriced> products, Long campaignId, boolean includeSoldOut) {
        Map<Long, BigDecimal> prices = new HashMap<>();
        for (SalePriced p : products) {
            if (p.getId() != null && p.getPrice() != null) prices.put(p.getId(), p.getPrice());
        }
        Map<Long, SaleView> views = views(prices, campaignId, includeSoldOut);
        if (views.isEmpty()) return;
        for (SalePriced p : products) {
            SaleView v = views.get(p.getId());
            if (v != null) p.applySale(v);
        }
    }

    public void overlay(SalePriced product) {
        if (product != null) overlay(List.of(product), false);
    }

    // ---- purchase ----

    /**
     * Sales that apply to a purchase, by product. {@code qtyByProduct} is the total quantity bought per product
     * across variants; a limited item applies only if all of it can be served.
     */
    @Transactional(readOnly = true)
    public Map<Long, AppliedSale> resolve(Map<Long, BigDecimal> priceByProduct, Map<Long, Integer> qtyByProduct) {
        if (priceByProduct.isEmpty()) return Map.of();
        Map<Long, AppliedSale> applied = new HashMap<>();
        for (SaleCampaignItem item : items.findLive(priceByProduct.keySet(), null, Instant.now())) {
            BigDecimal original = priceByProduct.get(item.getProductId());
            BigDecimal price = item.priceFor(original);
            if (price == null) continue;
            int qty = qtyByProduct.getOrDefault(item.getProductId(), 1);
            Integer remaining = item.remaining();
            if (remaining != null && remaining < qty) continue;
            AppliedSale current = applied.get(item.getProductId());
            if (current == null || price.compareTo(current.salePrice()) < 0) {
                applied.put(item.getProductId(), new AppliedSale(item.getId(), price, original, remaining,
                        item.getCampaign().getEndsAt().atZone(STORE_ZONE).toOffsetDateTime()));
            }
        }
        return applied;
    }

    /** Sales that apply to the given cart lines (variant quantities are pooled per product). */
    @Transactional(readOnly = true)
    public Map<Long, AppliedSale> resolveCart(Collection<com.springboot.fasearch.modules.order.entity.CartItem> cartItems) {
        Map<Long, BigDecimal> prices = new HashMap<>();
        Map<Long, Integer> qty = new HashMap<>();
        for (com.springboot.fasearch.modules.order.entity.CartItem item : cartItems) {
            com.springboot.fasearch.modules.product.entity.Product product = item.getVariant().getProduct();
            prices.put(product.getId(), product.getPrice());
            qty.merge(product.getId(), item.getQuantity(), Integer::sum);
        }
        return resolve(prices, qty);
    }

    /**
     * Re-price counter (POS) lines at the live sale state: sets each line's unit price and {@code saleItemId} (cleared
     * when no sale applies) and returns the units to claim per sale item. Nothing is claimed here.
     */
    @Transactional(readOnly = true)
    public Map<Long, Integer> repriceLines(Collection<com.springboot.fasearch.modules.order.entity.OrderDetail> lines) {
        Map<Long, BigDecimal> prices = new HashMap<>();
        Map<Long, Integer> qty = new HashMap<>();
        for (var line : lines) {
            var product = line.getVariant().getProduct();
            prices.put(product.getId(), product.getPrice());
            qty.merge(product.getId(), line.getQuantity(), Integer::sum);
        }
        Map<Long, AppliedSale> sales = resolve(prices, qty);
        Map<Long, Integer> units = new HashMap<>();
        for (var line : lines) {
            var variant = line.getVariant();
            AppliedSale sale = sales.get(variant.getProduct().getId());
            BigDecimal surcharge = variant.getAdditionalPrice() == null ? BigDecimal.ZERO : variant.getAdditionalPrice();
            line.setUnitPrice((sale == null ? variant.getProduct().getPrice() : sale.salePrice()).add(surcharge));
            line.setSaleItemId(sale == null ? null : sale.itemId());
            if (sale != null) units.merge(sale.itemId(), line.getQuantity(), Integer::sum);
        }
        return units;
    }

    /** Units still on sale per item id; items with no limit are absent. */
    @Transactional(readOnly = true)
    public Map<Long, Integer> remainingByItem(Collection<Long> itemIds) {
        Map<Long, Integer> out = new HashMap<>();
        if (itemIds.isEmpty()) return out;
        for (SaleCampaignItem item : items.findAllById(itemIds)) {
            if (item.remaining() != null) out.put(item.getId(), item.remaining());
        }
        return out;
    }

    /**
     * Take the units of every applied sale. Rows are claimed in id order; when any claim fails (quota taken by a
     * concurrent order or the window closed) the caller's transaction must be abandoned.
     */
    @Transactional
    public void claim(Map<Long, Integer> qtyByItem) {
        if (qtyByItem.isEmpty()) return;
        var ordered = new TreeMap<>(qtyByItem);
        Instant now = lockForClaim(ordered.keySet());
        for (Map.Entry<Long, Integer> e : ordered.entrySet()) {
            if (items.claim(e.getKey(), e.getValue(), now) == 0) {
                throw new AppException(ErrorCode.QUOTE_CHANGED, "Giá khuyến mãi đã thay đổi; hãy yêu cầu báo giá mới.");
            }
        }
    }

    private record Claim(int quantity, BigDecimal expectedPrice, BigDecimal regularPrice) {}

    @Transactional
    public void claimPricedLines(Collection<com.springboot.fasearch.modules.order.entity.OrderDetail> lines) {
        Map<Long, List<Claim>> claims = new TreeMap<>();
        for (var line : lines) {
            if (line.getSaleItemId() == null) continue;
            var variant = line.getVariant();
            BigDecimal surcharge = variant.getAdditionalPrice() == null ? BigDecimal.ZERO : variant.getAdditionalPrice();
            Claim claim = new Claim(line.getQuantity(), line.getUnitPrice().subtract(surcharge),
                    variant.getProduct().getPrice());
            claims.computeIfAbsent(line.getSaleItemId(), id -> new ArrayList<>()).add(claim);
        }
        if (claims.isEmpty()) return;
        Instant now = lockForClaim(claims.keySet());
        for (var entry : claims.entrySet()) {
            for (Claim claim : entry.getValue()) {
                if (items.claimAtPrice(entry.getKey(), claim.quantity(), now, claim.expectedPrice(), claim.regularPrice()) == 0) {
                    throw new AppException(ErrorCode.QUOTE_CHANGED, "Giá khuyến mãi đã thay đổi; hãy yêu cầu báo giá mới.");
                }
            }
        }
    }

    private Instant lockForClaim(Collection<Long> itemIds) {
        campaigns.lockForSaleClaims(itemIds);
        items.lockForSaleClaims(itemIds);
        return Instant.now();
    }

    @Transactional
    public void restore(Map<Long, Integer> qtyByItem) {
        for (Map.Entry<Long, Integer> e : new TreeMap<>(qtyByItem).entrySet()) {
            items.restore(e.getKey(), e.getValue());
        }
    }
}
