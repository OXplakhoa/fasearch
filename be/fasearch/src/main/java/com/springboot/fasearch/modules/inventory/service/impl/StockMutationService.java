package com.springboot.fasearch.modules.inventory.service.impl;

import java.util.Collection;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.inventory.entity.Inventory;
import com.springboot.fasearch.modules.inventory.repository.InventoryRepository;
import com.springboot.fasearch.modules.notification.NotificationEvents;
import com.springboot.fasearch.modules.product.repository.ProductVariantRepository;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class StockMutationService {

    private final InventoryRepository inventoryRepository;
    private final ProductVariantRepository variantRepository;
    @Autowired(required = false)
    private ApplicationEventPublisher notificationEvents;

    enum MissingRow { REJECT, INITIALIZE, SKIP }

    record LockedStock(Map<Long, Inventory> rows, Set<Long> initialized) {
    }

    /** Applies one aggregate physical change per SKU while preserving existing reservations. */
    @Transactional(propagation = Propagation.MANDATORY)
    public Map<Long, Inventory> applyPhysicalChanges(Map<Long, Long> changes, boolean initializeMissing) {
        Map<Long, Inventory> locked = lockStock(changes.keySet(),
                initializeMissing ? MissingRow.INITIALIZE : MissingRow.REJECT).rows();
        locked.forEach((skuId, stock) -> {
            int previousAvailable = stock.getAvailableStock();
            adjustPhysical(stock, changes.get(skuId));
            if (previousAvailable <= 0 && stock.getAvailableStock() > 0 && notificationEvents != null) {
                notificationEvents.publishEvent(new NotificationEvents.StockAvailable(skuId));
            }
        });
        return locked;
    }

    LockedStock lockStock(Collection<Long> ids, MissingRow missingRow) {
        var skuIds = ids.stream().sorted().toList();
        if (variantRepository.findAllById(skuIds).size() != skuIds.size()) {
            throw new AppException(ErrorCode.VARIANT_NOT_FOUND);
        }

        // Match the lock order used by checkout and POS, including when initializing a missing row.
        Map<Long, Inventory> locked = new LinkedHashMap<>();
        Set<Long> initialized = new HashSet<>();
        for (Long skuId : skuIds) {
            var stock = inventoryRepository.findByVariantIdForUpdate(skuId);
            if (stock.isEmpty() && missingRow == MissingRow.INITIALIZE) {
                if (inventoryRepository.initializeIfMissing(skuId) == 1) {
                    initialized.add(skuId);
                }
                stock = inventoryRepository.findByVariantIdForUpdate(skuId);
            }
            if (stock.isEmpty() && missingRow == MissingRow.SKIP) {
                continue;
            }
            locked.put(skuId, stock.orElseThrow(() -> new AppException(missingRow == MissingRow.INITIALIZE
                    ? ErrorCode.INVENTORY_NOT_FOUND : ErrorCode.INSUFFICIENT_STOCK)));
        }
        return new LockedStock(locked, initialized);
    }

    static void adjustPhysical(Inventory stock, long change) {
        int physical = stock.getPhysicalStock();
        int reserved = stock.getReservedStock();
        if (physical < 0 || reserved < 0 || reserved > physical || stock.getAvailableStock() != physical - reserved) {
            throw new AppException(ErrorCode.DATA_CONFLICT);
        }
        if (change < -stock.getAvailableStock()) {
            throw new AppException(ErrorCode.INSUFFICIENT_STOCK);
        }
        if (change > Integer.MAX_VALUE - physical) {
            throw new AppException(ErrorCode.INVALID_RECEIPT_ITEM);
        }
        int newPhysical = physical + (int) change;
        stock.setPhysicalStock(newPhysical);
        stock.setAvailableStock(newPhysical - reserved);
    }
}
