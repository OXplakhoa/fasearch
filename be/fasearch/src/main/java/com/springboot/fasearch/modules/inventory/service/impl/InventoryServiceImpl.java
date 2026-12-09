package com.springboot.fasearch.modules.inventory.service.impl;

import java.math.BigDecimal;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.springboot.fasearch.common.enums.ExportType;
import com.springboot.fasearch.common.enums.ReceiptStatus;
import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.inventory.dto.request.ExportReceiptCreateReq;
import com.springboot.fasearch.modules.inventory.dto.request.ExportReceiptItemReq;
import com.springboot.fasearch.modules.inventory.dto.request.ImportReceiptCreateReq;
import com.springboot.fasearch.modules.inventory.dto.request.ImportReceiptItemReq;
import com.springboot.fasearch.modules.inventory.dto.response.ExportReceiptDetailRes;
import com.springboot.fasearch.modules.inventory.dto.response.ExportReceiptRes;
import com.springboot.fasearch.modules.inventory.dto.response.ImportReceiptDetailRes;
import com.springboot.fasearch.common.enums.StocktakeStatus;
import com.springboot.fasearch.modules.inventory.dto.request.ReceiptReversalReq;
import com.springboot.fasearch.modules.inventory.dto.request.StocktakeCreateReq;
import com.springboot.fasearch.modules.inventory.dto.request.StocktakeDecisionReq;
import com.springboot.fasearch.modules.inventory.dto.request.StockThresholdReq;
import com.springboot.fasearch.modules.inventory.dto.request.StocktakeItemReq;
import com.springboot.fasearch.modules.inventory.dto.response.ImportReceiptRes;
import com.springboot.fasearch.modules.inventory.dto.response.StockRes;
import com.springboot.fasearch.modules.inventory.dto.response.StocktakeDetailRes;
import com.springboot.fasearch.modules.inventory.dto.response.StocktakeRes;
import com.springboot.fasearch.modules.inventory.entity.ExportReceipt;
import com.springboot.fasearch.modules.inventory.entity.ExportReceiptDetail;
import com.springboot.fasearch.modules.inventory.entity.ImportReceipt;
import com.springboot.fasearch.modules.inventory.entity.ImportReceiptDetail;
import com.springboot.fasearch.modules.inventory.entity.Inventory;
import com.springboot.fasearch.modules.inventory.entity.Stocktake;
import com.springboot.fasearch.modules.inventory.entity.StocktakeDetail;
import com.springboot.fasearch.modules.inventory.mapper.InventoryMapper;
import com.springboot.fasearch.modules.inventory.repository.ExportReceiptRepository;
import com.springboot.fasearch.modules.inventory.repository.ImportReceiptRepository;
import com.springboot.fasearch.modules.inventory.repository.InventoryRepository;
import com.springboot.fasearch.modules.inventory.repository.InventorySpecifications;
import com.springboot.fasearch.modules.inventory.repository.ReceiptPostingRepository;
import com.springboot.fasearch.modules.inventory.repository.ReceiptReversal;
import com.springboot.fasearch.modules.inventory.repository.StockStatus;
import com.springboot.fasearch.modules.inventory.repository.StocktakeRepository;
import com.springboot.fasearch.modules.inventory.service.impl.StockMutationService.MissingRow;
import com.springboot.fasearch.modules.inventory.service.interfaces.InventoryService;
import com.springboot.fasearch.modules.notification.BackInStockAlertRepository;
import com.springboot.fasearch.modules.notification.NotificationEvents;
import com.springboot.fasearch.modules.product.entity.ProductVariant;
import com.springboot.fasearch.modules.product.repository.ProductVariantRepository;
import com.springboot.fasearch.security.DemoPiiMasker;
import com.springboot.fasearch.security.SecurityUtils;
import com.springboot.fasearch.shared.PageResponse;
import com.springboot.fasearch.shared.PageableSortSanitizer;
import com.springboot.fasearch.shared.history.HistoryNameLookup;

import jakarta.persistence.criteria.Predicate;
import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class InventoryServiceImpl implements InventoryService {

    private static final String IMPORT = "NK";
    private static final String EXPORT = "XK";
    private static final String STOCKTAKE = "KK";
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final Sort DEFAULT_INVENTORY_SORT = Sort.by(Sort.Direction.DESC, "id");
    private static final Set<String> ALLOWED_STOCK_SORTS = Set.of(
            "id", "availableStock", "physicalStock", "reservedStock", "minThreshold");
    private static final Set<String> ALLOWED_IMPORT_SORTS = Set.of(
            "id", "receiptCode", "createdAt", "totalQuantity", "totalAmount", "status");
    private static final Set<String> ALLOWED_EXPORT_SORTS = Set.of(
            "id", "receiptCode", "createdAt", "totalQuantity", "exportType", "status");
    private static final Set<String> ALLOWED_STOCKTAKE_SORTS = Set.of(
            "id", "stocktakeCode", "createdAt", "totalDiscrepancy", "status");
    private static final Set<String> DEMO_RECEIPT_SORTS = Set.of("id", "createdAt");

    private final InventoryRepository inventoryRepository;
    private final StockMutationService stockMutationService;
    private final ReceiptPostingRepository receiptPostingRepository;
    private final ImportReceiptRepository importReceiptRepository;
    private final ExportReceiptRepository exportReceiptRepository;
    private final StocktakeRepository stocktakeRepository;
    private final ProductVariantRepository productVariantRepository;
    private final InventoryMapper inventoryMapper;
    private final HistoryNameLookup historyNameLookup;

    @Autowired(required = false)
    private ApplicationEventPublisher notificationEvents;
    @Autowired(required = false)
    private BackInStockAlertRepository backInStockAlertRepository;

    /** Receiving returned goods: damaged units never enter sellable stock. Caller serialises by order. */
    @Transactional
    public void receiveReturn(Long returnId, Long skuId, int quantity, int restock) {
        if (quantity < 1 || restock < 0 || restock > quantity)
            throw new AppException(ErrorCode.INVALID_REQUEST, "Số lượng nhập lại không hợp lệ.");
        Inventory stock = inventoryRepository.findForReturn(skuId)
                .orElseThrow(() -> new AppException(ErrorCode.INVENTORY_NOT_FOUND));
        int previousAvailable = stock.getAvailableStock();
        StockMutationService.adjustPhysical(stock, restock);
        if (previousAvailable <= 0 && stock.getAvailableStock() > 0 && notificationEvents != null) {
            notificationEvents.publishEvent(new NotificationEvents.StockAvailable(skuId));
        }
        int damaged = quantity - restock;
        if (damaged > 0) {
            ExportReceipt receipt = ExportReceipt.builder().receiptCode("TRA-" + returnId + "-" + skuId)
                    .exportType(ExportType.DAMAGED).status(ReceiptStatus.COMPLETED).totalQuantity(damaged)
                    .note("Hàng trả hỏng từ yêu cầu #" + returnId + "; không nhập kho bán").build();
            receipt.getDetails().add(ExportReceiptDetail.builder().receipt(receipt).variant(stock.getVariant())
                    .quantity(damaged).reason("Hàng trả hỏng; không trừ thêm kho bán").build());
            exportReceiptRepository.save(receipt);
        }
    }

    @Override
    @Transactional(readOnly = true)
    public com.springboot.fasearch.modules.inventory.dto.response.StockSummaryRes getStockSummary(int limit) {
        if (limit < 1 || limit > 50) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Giới hạn không hợp lệ (1-50).");
        }
        long exceptionsTotal = inventoryRepository.countOutOfStock() + inventoryRepository.countLowStock();
        List<com.springboot.fasearch.modules.inventory.entity.Inventory> rows =
                inventoryRepository.findExceptions(PageRequest.of(0, limit));
        List<StockRes> exceptionRows = populateAlertCounts(inventoryMapper.toStockResponseList(rows));
        return com.springboot.fasearch.modules.inventory.dto.response.StockSummaryRes.builder()
                .totalSkus(inventoryRepository.countLive())
                .outOfStock(inventoryRepository.countOutOfStock())
                .lowStock(inventoryRepository.countLowStock())
                .healthyStock(inventoryRepository.countHealthyStock())
                .physicalTotal(inventoryRepository.sumPhysical())
                .reservedTotal(inventoryRepository.sumReserved())
                .availableTotal(inventoryRepository.sumAvailable())
                .exceptionsTotal(exceptionsTotal)
                .limit(limit)
                .generatedAt(LocalDateTime.now())
                .exceptions(exceptionRows)
                .build();
    }

    @Override
    @Transactional(readOnly = true)
    public PageResponse<StockRes> getStockList(Pageable pageable, String sku, String productName, String keyword, StockStatus status) {
        Specification<Inventory> spec = InventorySpecifications.list(sku, productName, keyword, status);

        Pageable safePageable = PageableSortSanitizer.sanitize(
                pageable, ALLOWED_STOCK_SORTS, DEFAULT_INVENTORY_SORT);
        Page<Inventory> inventoryPage = inventoryRepository.findAll(spec, safePageable);
        List<StockRes> content = populateAlertCounts(inventoryMapper.toStockResponseList(inventoryPage.getContent()));

        return PageResponse.<StockRes>builder()
                .content(content)
                .pageNumber(inventoryPage.getNumber())
                .pageSize(inventoryPage.getSize())
                .totalElements(inventoryPage.getTotalElements())
                .totalPages(inventoryPage.getTotalPages())
                .isLast(inventoryPage.isLast())
                .build();
    }

    @Override
    @Transactional(readOnly = true)
    public StockRes getStockBySkuId(Long skuId) {
        ProductVariant variant = productVariantRepository.findById(skuId)
                .orElseThrow(() -> new AppException(ErrorCode.VARIANT_NOT_FOUND));

        Inventory inventory = inventoryRepository.findByVariantId(skuId)
                .orElseGet(() -> Inventory.builder().variant(variant).balanceVersion(0L).build());
        List<StockRes> wrapped = populateAlertCounts(List.of(inventoryMapper.toStockResponse(inventory)));
        return wrapped.getFirst();
    }

    private List<StockRes> populateAlertCounts(List<StockRes> rows) {
        if (rows == null || rows.isEmpty() || backInStockAlertRepository == null) {
            return rows;
        }
        List<Long> skuIds = rows.stream()
                .map(StockRes::getSkuId)
                .filter(java.util.Objects::nonNull)
                .distinct()
                .toList();
        if (skuIds.isEmpty()) {
            return rows;
        }
        Map<Long, Long> counts = new HashMap<>();
        for (Object[] row : backInStockAlertRepository.countActiveBySkuIdIn(skuIds)) {
            counts.put(((Number) row[0]).longValue(), ((Number) row[1]).longValue());
        }
        for (StockRes row : rows) {
            if (row.getSkuId() != null) {
                row.setActiveAlertCount(counts.getOrDefault(row.getSkuId(), 0L));
            }
        }
        return rows;
    }

    @Override
    @Transactional
    public StockRes updateThreshold(Long skuId, StockThresholdReq req) {
        Inventory stock = stockMutationService.lockStock(List.of(skuId), MissingRow.INITIALIZE).rows().get(skuId);
        if (!req.expectedThreshold().equals(stock.getMinThreshold())) {
            throw new AppException(ErrorCode.DATA_CONFLICT, "Ngưỡng tồn đã thay đổi. Tải lại trước khi lưu.");
        }
        stock.setMinThreshold(req.minThreshold());
        return inventoryMapper.toStockResponse(stock);
    }

    @Override
    @Transactional
    public ImportReceiptDetailRes createImportReceipt(ImportReceiptCreateReq req, String idempotencyKey) {
        if (req.getItems() == null || req.getItems().isEmpty()) {
            throw new AppException(ErrorCode.INVALID_RECEIPT_ITEM);
        }

        String supplier = req.getSupplierName().trim();
        UUID key = receiptRequestKey(idempotencyKey);
        if (key != null) {
            var lines = req.getItems().stream()
                    .map(item -> List.of(item.getSkuId(), item.getQuantity(), item.getImportPrice().stripTrailingZeros()))
                    .toList();
            Long replayId = receiptPostingRepository.claimOrReplay(IMPORT, key, receiptRequestHash(supplier, req.getNote(), lines));
            if (replayId != null) {
                return getImportReceiptById(replayId);
            }
        }

        Map<Long, Long> changes = new HashMap<>();
        long totalQuantity = 0;
        BigDecimal totalAmount = BigDecimal.ZERO;
        for (ImportReceiptItemReq item : req.getItems()) {
            changes.merge(item.getSkuId(), item.getQuantity().longValue(), Long::sum);
            totalQuantity += item.getQuantity();
            totalAmount = totalAmount.add(item.getImportPrice().multiply(BigDecimal.valueOf(item.getQuantity())));
        }
        int receiptQuantity = receiptQuantity(totalQuantity);
        Map<Long, Inventory> stock = stockMutationService.applyPhysicalChanges(changes, true);

        ImportReceipt receipt = ImportReceipt.builder()
                .receiptCode(receiptPostingRepository.nextNumber(IMPORT))
                .supplierName(supplier)
                .note(req.getNote())
                .status(ReceiptStatus.COMPLETED)
                .totalQuantity(receiptQuantity)
                .totalAmount(totalAmount)
                .build();

        for (ImportReceiptItemReq item : req.getItems()) {
            receipt.getDetails().add(ImportReceiptDetail.builder()
                    .receipt(receipt)
                    .variant(stock.get(item.getSkuId()).getVariant())
                    .quantity(item.getQuantity())
                    .importPrice(item.getImportPrice())
                    .subTotal(item.getImportPrice().multiply(BigDecimal.valueOf(item.getQuantity())))
                    .build());
        }

        ImportReceipt saved = importReceiptRepository.save(receipt);
        if (key != null) {
            receiptPostingRepository.recordReceipt(IMPORT, key, saved.getId());
        }
        return importReceiptDetail(saved);
    }

    @Override
    @Transactional(readOnly = true)
    public PageResponse<ImportReceiptRes> getImportReceipts(Pageable pageable, String receiptCode, String supplierName) {
        Specification<ImportReceipt> spec = (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();
            if (receiptCode != null && !receiptCode.isBlank()) {
                predicates.add(cb.like(cb.lower(root.get("receiptCode")), "%" + receiptCode.trim().toLowerCase() + "%"));
            }
            if (supplierName != null && !supplierName.isBlank()) {
                predicates.add(cb.like(cb.lower(root.get("supplierName")), "%" + supplierName.trim().toLowerCase() + "%"));
            }
            return cb.and(predicates.toArray(new Predicate[0]));
        };

        Pageable safePageable = PageableSortSanitizer.sanitize(
                pageable, ALLOWED_IMPORT_SORTS, DEMO_RECEIPT_SORTS, DEFAULT_INVENTORY_SORT);
        Page<ImportReceipt> page = importReceiptRepository.findAll(spec, safePageable);
        List<ImportReceiptRes> content = inventoryMapper.toImportReceiptResponseList(page.getContent());

        return PageResponse.<ImportReceiptRes>builder()
                .content(content)
                .pageNumber(page.getNumber())
                .pageSize(page.getSize())
                .totalElements(page.getTotalElements())
                .totalPages(page.getTotalPages())
                .isLast(page.isLast())
                .build();
    }

    @Override
    @Transactional(readOnly = true)
    public ImportReceiptDetailRes getImportReceiptById(Long id) {
        ImportReceipt receipt = importReceiptRepository.findById(id)
                .orElseThrow(() -> new AppException(ErrorCode.RECEIPT_NOT_FOUND));

        return importReceiptDetail(receipt);
    }

    @Override
    @Transactional
    public ExportReceiptDetailRes createExportReceipt(ExportReceiptCreateReq req, String idempotencyKey) {
        if (req.getItems() == null || req.getItems().isEmpty()) {
            throw new AppException(ErrorCode.INVALID_RECEIPT_ITEM);
        }

        UUID key = receiptRequestKey(idempotencyKey);
        if (key != null) {
            var lines = req.getItems().stream()
                    .map(item -> Arrays.asList(item.getSkuId(), item.getQuantity(), item.getReason()))
                    .toList();
            Long replayId = receiptPostingRepository.claimOrReplay(EXPORT, key, receiptRequestHash(req.getExportType(), req.getNote(), lines));
            if (replayId != null) {
                return getExportReceiptById(replayId);
            }
        }

        Map<Long, Long> changes = new HashMap<>();
        long totalQuantity = 0;
        for (ExportReceiptItemReq item : req.getItems()) {
            changes.merge(item.getSkuId(), -item.getQuantity().longValue(), Long::sum);
            totalQuantity += item.getQuantity();
        }
        int receiptQuantity = receiptQuantity(totalQuantity);
        Map<Long, Inventory> stock = stockMutationService.applyPhysicalChanges(changes, false);

        ExportReceipt receipt = ExportReceipt.builder()
                .receiptCode(receiptPostingRepository.nextNumber(EXPORT))
                .exportType(req.getExportType())
                .note(req.getNote())
                .status(ReceiptStatus.COMPLETED)
                .totalQuantity(receiptQuantity)
                .build();

        for (ExportReceiptItemReq item : req.getItems()) {
            receipt.getDetails().add(ExportReceiptDetail.builder()
                    .receipt(receipt)
                    .variant(stock.get(item.getSkuId()).getVariant())
                    .quantity(item.getQuantity())
                    .reason(item.getReason())
                    .build());
        }

        ExportReceipt saved = exportReceiptRepository.save(receipt);
        if (key != null) {
            receiptPostingRepository.recordReceipt(EXPORT, key, saved.getId());
        }
        return exportReceiptDetail(saved);
    }

    @Override
    @Transactional
    public ExportReceiptDetailRes reverseImportReceipt(Long id, ReceiptReversalReq req) {
        ImportReceipt original = importReceiptRepository.findByIdForUpdate(id)
                .orElseThrow(() -> new AppException(ErrorCode.RECEIPT_NOT_FOUND));
        requireReversible(isNormalImport(original));
        var existing = exportReceiptRepository.findReversalOfImport(id);
        if (existing.isPresent()) {
            if (existing.get().getDeleted()) {
                throw deletedReversal();
            }
            return exportReceiptRepository.findById(existing.get().getId())
                    .map(this::exportReceiptDetail)
                    .orElseThrow(InventoryServiceImpl::deletedReversal);
        }

        Map<Long, Long> changes = new HashMap<>();
        original.getDetails().forEach(line ->
                changes.merge(line.getVariant().getId(), -line.getQuantity().longValue(), Long::sum));
        Map<Long, Inventory> stock = stockMutationService.applyPhysicalChanges(changes, false);
        ExportReceipt counter = ExportReceipt.builder()
                .receiptCode(receiptPostingRepository.nextNumber(EXPORT))
                .exportType(ExportType.OTHER)
                .note(req.reason().trim())
                .reversesImportId(id)
                .totalQuantity(original.getTotalQuantity())
                .build();
        for (var line : original.getDetails()) {
            counter.getDetails().add(ExportReceiptDetail.builder().receipt(counter)
                    .variant(stock.get(line.getVariant().getId()).getVariant())
                    .quantity(line.getQuantity()).build());
        }
        return exportReceiptDetail(exportReceiptRepository.save(counter));
    }

    @Override
    @Transactional
    public ImportReceiptDetailRes reverseExportReceipt(Long id, ReceiptReversalReq req) {
        ExportReceipt original = exportReceiptRepository.findByIdForUpdate(id)
                .orElseThrow(() -> new AppException(ErrorCode.EXPORT_RECEIPT_NOT_FOUND));
        requireReversible(isNormalExport(original));
        var existing = importReceiptRepository.findReversalOfExport(id);
        if (existing.isPresent()) {
            if (existing.get().getDeleted()) {
                throw deletedReversal();
            }
            return importReceiptRepository.findById(existing.get().getId())
                    .map(this::importReceiptDetail)
                    .orElseThrow(InventoryServiceImpl::deletedReversal);
        }

        Map<Long, Long> changes = new HashMap<>();
        original.getDetails().forEach(line ->
                changes.merge(line.getVariant().getId(), line.getQuantity().longValue(), Long::sum));
        Map<Long, Inventory> stock = stockMutationService.applyPhysicalChanges(changes, false);
        ImportReceipt counter = ImportReceipt.builder()
                .receiptCode(receiptPostingRepository.nextNumber(IMPORT))
                .note(req.reason().trim())
                .reversesExportId(id)
                .totalQuantity(original.getTotalQuantity())
                .build();
        for (var line : original.getDetails()) {
            counter.getDetails().add(ImportReceiptDetail.builder().receipt(counter)
                    .variant(stock.get(line.getVariant().getId()).getVariant())
                    .quantity(line.getQuantity()).importPrice(BigDecimal.ZERO).subTotal(BigDecimal.ZERO).build());
        }
        return importReceiptDetail(importReceiptRepository.save(counter));
    }

    private static boolean isNormalImport(ImportReceipt receipt) {
        return receipt.getReversesExportId() == null && receipt.getStatus() == ReceiptStatus.COMPLETED
                && isCompleteMovement(receipt.getTotalQuantity(), receipt.getDetails().stream()
                        .map(ImportReceiptDetail::getQuantity).toList());
    }

    private static boolean isNormalExport(ExportReceipt receipt) {
        return receipt.getReversesImportId() == null && receipt.getStatus() == ReceiptStatus.COMPLETED
                && !receipt.getReceiptCode().startsWith("TRA-")
                && isCompleteMovement(receipt.getTotalQuantity(), receipt.getDetails().stream()
                        .map(ExportReceiptDetail::getQuantity).toList());
    }

    private static boolean isCompleteMovement(int totalQuantity, List<Integer> quantities) {
        return totalQuantity > 0 && quantities.stream().allMatch(quantity -> quantity > 0)
                && quantities.stream().mapToLong(Integer::longValue).sum() == totalQuantity;
    }

    private static void requireReversible(boolean eligible) {
        if (!eligible) {
            throw new AppException(ErrorCode.DATA_CONFLICT, "Phiếu này không thể đảo.");
        }
    }

    private static AppException deletedReversal() {
        return new AppException(ErrorCode.DATA_CONFLICT, "Phiếu đối ứng đã bị xóa.");
    }

    private static int receiptQuantity(long total) {
        if (total > Integer.MAX_VALUE) {
            throw new AppException(ErrorCode.INVALID_RECEIPT_ITEM);
        }
        return (int) total;
    }

    private static UUID receiptRequestKey(String value) {
        if (value == null) {
            return null;
        }
        try {
            UUID key = UUID.fromString(value);
            if (key.toString().equalsIgnoreCase(value)) {
                return key;
            }
        } catch (IllegalArgumentException ignored) {
            // Use the standard API error for malformed keys.
        }
        throw new AppException(ErrorCode.INVALID_REQUEST);
    }

    private static String receiptRequestHash(Object... payload) {
        try {
            byte[] bytes = JSON.writeValueAsBytes(payload);
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (JsonProcessingException | NoSuchAlgorithmException e) {
            throw new IllegalStateException("Cannot fingerprint the receipt request", e);
        }
    }

    @Override
    @Transactional(readOnly = true)
    public PageResponse<ExportReceiptRes> getExportReceipts(Pageable pageable, String receiptCode, ExportType exportType) {
        Specification<ExportReceipt> spec = (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();
            if (receiptCode != null && !receiptCode.isBlank()) {
                predicates.add(cb.like(cb.lower(root.get("receiptCode")), "%" + receiptCode.trim().toLowerCase() + "%"));
            }
            if (exportType != null) {
                predicates.add(cb.equal(root.get("exportType"), exportType));
            }
            return cb.and(predicates.toArray(new Predicate[0]));
        };

        Pageable safePageable = PageableSortSanitizer.sanitize(
                pageable, ALLOWED_EXPORT_SORTS, DEMO_RECEIPT_SORTS, DEFAULT_INVENTORY_SORT);
        Page<ExportReceipt> page = exportReceiptRepository.findAll(spec, safePageable);
        List<ExportReceiptRes> content = inventoryMapper.toExportReceiptResponseList(page.getContent());

        return PageResponse.<ExportReceiptRes>builder()
                .content(content)
                .pageNumber(page.getNumber())
                .pageSize(page.getSize())
                .totalElements(page.getTotalElements())
                .totalPages(page.getTotalPages())
                .isLast(page.isLast())
                .build();
    }

    @Override
    @Transactional(readOnly = true)
    public ExportReceiptDetailRes getExportReceiptById(Long id) {
        ExportReceipt receipt = exportReceiptRepository.findById(id)
                .orElseThrow(() -> new AppException(ErrorCode.EXPORT_RECEIPT_NOT_FOUND));

        return exportReceiptDetail(receipt);
    }

    @Override
    @Transactional
    public StocktakeDetailRes createStocktake(StocktakeCreateReq req) {
        if (req.getRecords() == null || req.getRecords().isEmpty()) {
            throw new AppException(ErrorCode.INVALID_STOCKTAKE_RECORD);
        }

        List<Long> skuIds = req.getRecords().stream().map(StocktakeItemReq::getSkuId).distinct().toList();
        if (skuIds.size() != req.getRecords().size()) {
            throw new AppException(ErrorCode.INVALID_STOCKTAKE_RECORD, "Mỗi SKU chỉ xuất hiện một lần.");
        }
        Map<Long, Inventory> balances = stockMutationService.lockStock(skuIds, MissingRow.SKIP).rows();

        Stocktake stocktake = Stocktake.builder()
                .stocktakeCode(receiptPostingRepository.nextNumber(STOCKTAKE))
                .note(req.getNote())
                .build();

        long totalDiscrepancy = 0;
        for (StocktakeItemReq item : req.getRecords()) {
            Inventory balance = balances.get(item.getSkuId());
            long balanceVersion = balance == null ? 0 : balance.getBalanceVersion();
            int systemCount = balance == null ? 0 : balance.getPhysicalStock();
            if (item.getBalanceVersion() != null && item.getBalanceVersion() != balanceVersion) {
                throw staleStocktake();
            }
            int actualCount = item.getActualCount();
            int difference = actualCount - systemCount;
            totalDiscrepancy += Math.abs((long) difference);
            stocktake.getDetails().add(StocktakeDetail.builder()
                    .stocktake(stocktake)
                    .variant(productVariantRepository.getReferenceById(item.getSkuId()))
                    .systemCount(systemCount)
                    .actualCount(actualCount)
                    .difference(difference)
                    .balanceVersion(balanceVersion)
                    .build());
        }
        if (totalDiscrepancy > Integer.MAX_VALUE) {
            throw new AppException(ErrorCode.INVALID_STOCKTAKE_RECORD);
        }
        stocktake.setTotalDiscrepancy((int) totalDiscrepancy);
        return stocktakeDetail(stocktakeRepository.save(stocktake));
    }

    @Override
    @Transactional
    public StocktakeDetailRes decideStocktake(Long id, StocktakeDecisionReq req) {
        Stocktake stocktake = stocktakeRepository.findByIdForUpdate(id)
                .orElseThrow(() -> new AppException(ErrorCode.STOCKTAKE_NOT_FOUND));
        if (stocktake.getStatus() != StocktakeStatus.PENDING_APPROVAL || !stocktake.getVersion().equals(req.version())) {
            throw new AppException(ErrorCode.DATA_CONFLICT, "Phiếu kiểm kê đã thay đổi. Tải lại phiếu.");
        }
        if (req.decision() == StocktakeDecisionReq.Decision.APPROVE) {
            reconcileStocktake(stocktake.getDetails());
            stocktake.setStatus(StocktakeStatus.RECONCILED);
        } else {
            if (req.reason() == null || req.reason().isBlank()) {
                throw new AppException(ErrorCode.INVALID_REQUEST, "Nhập lý do từ chối.");
            }
            stocktake.setStatus(StocktakeStatus.CANCELLED);
        }
        stocktake.setDecidedAt(LocalDateTime.now());
        stocktake.setDecisionReason(req.reason() == null ? null : req.reason().trim());
        return stocktakeDetail(stocktakeRepository.saveAndFlush(stocktake));
    }

    private void reconcileStocktake(List<StocktakeDetail> lines) {
        List<Long> skuIds = lines.stream().map(line -> line.getVariant().getId()).distinct().toList();
        if (!hasVersionedSnapshot(lines) || skuIds.size() != lines.size()) {
            throw staleStocktake();
        }
        StockMutationService.LockedStock locked;
        try {
            locked = stockMutationService.lockStock(skuIds, MissingRow.INITIALIZE);
        } catch (AppException e) {
            if (e.getErrorCode() == ErrorCode.VARIANT_NOT_FOUND || e.getErrorCode() == ErrorCode.INVENTORY_NOT_FOUND) {
                throw staleStocktake();
            }
            throw e;
        }
        for (StocktakeDetail line : lines) {
            Long skuId = line.getVariant().getId();
            Inventory balance = locked.rows().get(skuId);
            long balanceVersion = locked.initialized().contains(skuId) ? 0 : balance.getBalanceVersion();
            if (line.getBalanceVersion() != balanceVersion
                    || !line.getSystemCount().equals(balance.getPhysicalStock())) {
                throw staleStocktake();
            }
            if (line.getActualCount() < balance.getReservedStock()) {
                throw new AppException(ErrorCode.DATA_CONFLICT, "Số đếm thấp hơn số đang giữ.");
            }
            int previousAvailable = balance.getAvailableStock();
            StockMutationService.adjustPhysical(balance, line.getDifference());
            if (previousAvailable <= 0 && balance.getAvailableStock() > 0 && notificationEvents != null) {
                notificationEvents.publishEvent(new NotificationEvents.StockAvailable(skuId));
            }
        }
    }

    private static boolean hasVersionedSnapshot(List<StocktakeDetail> lines) {
        return !lines.isEmpty() && lines.stream().allMatch(line -> line.getBalanceVersion() != null);
    }

    private static AppException staleStocktake() {
        return new AppException(ErrorCode.DATA_CONFLICT, "Tồn kho đã thay đổi. Hãy kiểm đếm và lập phiếu mới.");
    }

    @Override
    @Transactional(readOnly = true)
    public PageResponse<StocktakeRes> getStocktakes(Pageable pageable, String stocktakeCode, StocktakeStatus status) {
        Specification<Stocktake> spec = (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();
            if (stocktakeCode != null && !stocktakeCode.isBlank()) {
                predicates.add(cb.like(cb.lower(root.get("stocktakeCode")), "%" + stocktakeCode.trim().toLowerCase() + "%"));
            }
            if (status != null) {
                predicates.add(cb.equal(root.get("status"), status));
            }
            return cb.and(predicates.toArray(new Predicate[0]));
        };

        Pageable safePageable = PageableSortSanitizer.sanitize(
                pageable, ALLOWED_STOCKTAKE_SORTS, DEMO_RECEIPT_SORTS, DEFAULT_INVENTORY_SORT);
        Page<Stocktake> page = stocktakeRepository.findAll(spec, safePageable);
        List<StocktakeRes> content = inventoryMapper.toStocktakeResponseList(page.getContent());
        if (SecurityUtils.isDemoAccount()) {
            content.forEach(row -> row.setNote(null));
        }

        return PageResponse.<StocktakeRes>builder()
                .content(content)
                .pageNumber(page.getNumber())
                .pageSize(page.getSize())
                .totalElements(page.getTotalElements())
                .totalPages(page.getTotalPages())
                .isLast(page.isLast())
                .build();
    }

    @Override
    @Transactional(readOnly = true)
    public StocktakeDetailRes getStocktakeById(Long id) {
        Stocktake stocktake = stocktakeRepository.findById(id)
                .orElseThrow(() -> new AppException(ErrorCode.STOCKTAKE_NOT_FOUND));

        return stocktakeDetail(stocktake);
    }

    /* ------------------- Chứng từ cũ: tên hiển thị không qua proxy ------------------- */

    private com.springboot.fasearch.modules.inventory.dto.response.ImportReceiptDetailRes importReceiptDetail(
            ImportReceipt receipt) {
        var res = inventoryMapper.toImportReceiptDetailResponse(receipt);
        var reversal = exportReceiptRepository.findReversalOfImport(receipt.getId());
        res.setReversalReceiptId(reversal.filter(row -> !row.getDeleted()).map(ReceiptReversal::getId).orElse(null));
        res.setReversible(reversal.isEmpty() && isNormalImport(receipt));
        if (SecurityUtils.isDemoAccount()) {
            res.setNote(null);
        }
        if (res.getItems() == null || res.getItems().isEmpty()) {
            return res;
        }
        var snapshots = historyNameLookup.bySkuIds(res.getItems().stream()
                .map(com.springboot.fasearch.modules.inventory.dto.response.ImportReceiptItemRes::getSkuId)
                .filter(java.util.Objects::nonNull)
                .toList());
        for (var item : res.getItems()) {
            var name = historyNameLookup.of(snapshots, item.getSkuId());
            item.setProductName(name.productName());
            item.setColor(name.color());
            item.setSize(name.size());
            item.setBarcode(name.barcode());
        }
        return res;
    }

    private com.springboot.fasearch.modules.inventory.dto.response.ExportReceiptDetailRes exportReceiptDetail(
            ExportReceipt receipt) {
        var res = inventoryMapper.toExportReceiptDetailResponse(receipt);
        var reversal = importReceiptRepository.findReversalOfExport(receipt.getId());
        res.setReversalReceiptId(reversal.filter(row -> !row.getDeleted()).map(ReceiptReversal::getId).orElse(null));
        res.setReversible(reversal.isEmpty() && isNormalExport(receipt));
        DemoPiiMasker.maskExportReceipt(res);
        if (res.getItems() == null || res.getItems().isEmpty()) {
            return res;
        }
        var snapshots = historyNameLookup.bySkuIds(res.getItems().stream()
                .map(com.springboot.fasearch.modules.inventory.dto.response.ExportReceiptItemRes::getSkuId)
                .filter(java.util.Objects::nonNull)
                .toList());
        for (var item : res.getItems()) {
            var name = historyNameLookup.of(snapshots, item.getSkuId());
            item.setProductName(name.productName());
            item.setColor(name.color());
            item.setSize(name.size());
            item.setBarcode(name.barcode());
        }
        return res;
    }

    private com.springboot.fasearch.modules.inventory.dto.response.StocktakeDetailRes stocktakeDetail(
            Stocktake stocktake) {
        var res = inventoryMapper.toStocktakeDetailResponse(stocktake);
        res.setSnapshotVersioned(hasVersionedSnapshot(stocktake.getDetails()));
        if (SecurityUtils.isDemoAccount()) {
            res.setNote(null);
            res.setDecisionReason(null);
        }
        if (res.getDiscrepancies() == null || res.getDiscrepancies().isEmpty()) {
            return res;
        }
        var snapshots = historyNameLookup.bySkuIds(res.getDiscrepancies().stream()
                .map(com.springboot.fasearch.modules.inventory.dto.response.StocktakeDiscrepancyRes::getSkuId)
                .filter(java.util.Objects::nonNull)
                .toList());
        for (var item : res.getDiscrepancies()) {
            var name = historyNameLookup.of(snapshots, item.getSkuId());
            item.setProductName(name.productName());
            item.setColor(name.color());
            item.setSize(name.size());
            item.setBarcode(name.barcode());
        }
        return res;
    }
}
