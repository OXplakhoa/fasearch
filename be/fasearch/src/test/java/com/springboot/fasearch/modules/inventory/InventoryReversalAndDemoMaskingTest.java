package com.springboot.fasearch.modules.inventory;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mapstruct.factory.Mappers;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

import com.springboot.fasearch.common.enums.ExportType;
import com.springboot.fasearch.common.enums.ReceiptStatus;
import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.inventory.dto.request.ReceiptReversalReq;
import com.springboot.fasearch.modules.inventory.dto.response.ExportReceiptDetailRes;
import com.springboot.fasearch.modules.inventory.dto.response.ImportReceiptDetailRes;
import com.springboot.fasearch.modules.inventory.entity.ExportReceipt;
import com.springboot.fasearch.modules.inventory.entity.ExportReceiptDetail;
import com.springboot.fasearch.modules.inventory.entity.ImportReceipt;
import com.springboot.fasearch.modules.inventory.entity.ImportReceiptDetail;
import com.springboot.fasearch.modules.inventory.mapper.InventoryMapper;
import com.springboot.fasearch.modules.inventory.repository.ExportReceiptRepository;
import com.springboot.fasearch.modules.inventory.repository.ImportReceiptRepository;
import com.springboot.fasearch.modules.inventory.repository.InventoryRepository;
import com.springboot.fasearch.modules.inventory.repository.ReceiptPostingRepository;
import com.springboot.fasearch.modules.inventory.repository.ReceiptReversal;
import com.springboot.fasearch.modules.inventory.repository.StocktakeRepository;
import com.springboot.fasearch.modules.inventory.service.impl.InventoryServiceImpl;
import com.springboot.fasearch.modules.inventory.service.impl.StockMutationService;
import com.springboot.fasearch.modules.product.entity.ProductVariant;
import com.springboot.fasearch.modules.product.repository.ProductVariantRepository;
import com.springboot.fasearch.security.SecurityUtils;
import com.springboot.fasearch.shared.history.HistoryNameLookup;

class InventoryReversalAndDemoMaskingTest {

    private StockMutationService stockMutationService;
    private ImportReceiptRepository importReceipts;
    private ExportReceiptRepository exportReceipts;
    private HistoryNameLookup historyNames;
    private InventoryServiceImpl service;

    @BeforeEach
    void setUp() {
        stockMutationService = mock(StockMutationService.class);
        importReceipts = mock(ImportReceiptRepository.class);
        exportReceipts = mock(ExportReceiptRepository.class);
        historyNames = mock(HistoryNameLookup.class);
        when(historyNames.bySkuIds(anyCollection())).thenReturn(Map.of());
        when(historyNames.of(any(), any())).thenAnswer(inv -> {
            Long skuId = inv.getArgument(1);
            return new HistoryNameLookup.HistoryName(skuId, "Áo thun", "Đen", "M", "893001", null);
        });
        service = new InventoryServiceImpl(
                mock(InventoryRepository.class),
                stockMutationService,
                mock(ReceiptPostingRepository.class),
                importReceipts,
                exportReceipts,
                mock(StocktakeRepository.class),
                mock(ProductVariantRepository.class),
                Mappers.getMapper(InventoryMapper.class),
                historyNames);
    }

    @AfterEach
    void clearAuth() {
        SecurityContextHolder.clearContext();
    }

    private static ReceiptReversal reversal(long id, boolean deleted) {
        return new ReceiptReversal() {
            @Override
            public Long getId() {
                return id;
            }

            @Override
            public boolean getDeleted() {
                return deleted;
            }
        };
    }

    private static ImportReceipt normalImport(long id) {
        ProductVariant sku = ProductVariant.builder().id(101L).color("Đen").size("M").barcode("893001").build();
        ImportReceipt receipt = ImportReceipt.builder()
                .id(id).receiptCode("NK-20261129-001").totalQuantity(3)
                .totalAmount(new BigDecimal("300000")).status(ReceiptStatus.COMPLETED).build();
        receipt.getDetails().add(ImportReceiptDetail.builder()
                .id(1L).receipt(receipt).variant(sku).quantity(3)
                .importPrice(new BigDecimal("100000")).subTotal(new BigDecimal("300000")).build());
        return receipt;
    }

    private static ExportReceipt normalExport(long id, String note, String lineReason) {
        ProductVariant sku = ProductVariant.builder().id(101L).color("Đen").size("M").barcode("893001").build();
        ExportReceipt receipt = ExportReceipt.builder()
                .id(id).receiptCode("XK-20261129-001").exportType(ExportType.DAMAGED)
                .note(note).totalQuantity(2).status(ReceiptStatus.COMPLETED).build();
        receipt.getDetails().add(ExportReceiptDetail.builder()
                .id(1L).receipt(receipt).variant(sku).quantity(2).reason(lineReason).build());
        return receipt;
    }

    @Test
    void reverseImportReplaysActiveCounterReceiptWithoutMutatingStock() {
        when(importReceipts.findByIdForUpdate(10L)).thenReturn(Optional.of(normalImport(10L)));
        when(exportReceipts.findReversalOfImport(10L)).thenReturn(Optional.of(reversal(99L, false)));
        ExportReceipt counter = normalExport(99L, "Đảo phiếu nhập", null);
        counter.setReversesImportId(10L);
        when(exportReceipts.findById(99L)).thenReturn(Optional.of(counter));

        ExportReceiptDetailRes res = service.reverseImportReceipt(10L, new ReceiptReversalReq("Ghi nhầm"));

        assertEquals(99L, res.getReceiptId());
        assertEquals(10L, res.getReversesImportId());
        verifyNoInteractions(stockMutationService);
        verify(exportReceipts, never()).save(any());
    }

    @Test
    void reverseImportRejectsSoftDeletedCounterReceiptWithConflict() {
        when(importReceipts.findByIdForUpdate(10L)).thenReturn(Optional.of(normalImport(10L)));
        when(exportReceipts.findReversalOfImport(10L)).thenReturn(Optional.of(reversal(99L, true)));

        AppException ex = assertThrows(AppException.class,
                () -> service.reverseImportReceipt(10L, new ReceiptReversalReq("Ghi nhầm")));

        assertEquals(ErrorCode.DATA_CONFLICT, ex.getErrorCode());
        verifyNoInteractions(stockMutationService);
        verify(exportReceipts, never()).save(any());
    }

    @Test
    void reverseExportRejectsSoftDeletedCounterReceiptWithConflict() {
        when(exportReceipts.findByIdForUpdate(20L)).thenReturn(Optional.of(normalExport(20L, "Xuất lỗi", "Rách")));
        when(importReceipts.findReversalOfExport(20L)).thenReturn(Optional.of(reversal(88L, true)));

        AppException ex = assertThrows(AppException.class,
                () -> service.reverseExportReceipt(20L, new ReceiptReversalReq("Ghi nhầm")));

        assertEquals(ErrorCode.DATA_CONFLICT, ex.getErrorCode());
        verifyNoInteractions(stockMutationService);
        verify(importReceipts, never()).save(any());
    }

    @Test
    void softDeletedReversalClearsLinkAndBlocksReversibilityInDetailResponses() {
        when(importReceipts.findById(10L)).thenReturn(Optional.of(normalImport(10L)));
        when(exportReceipts.findReversalOfImport(10L)).thenReturn(Optional.of(reversal(99L, true)));

        ImportReceiptDetailRes importDetail = service.getImportReceiptById(10L);
        assertFalse(importDetail.isReversible());
        assertNull(importDetail.getReversalReceiptId());

        when(exportReceipts.findById(20L)).thenReturn(Optional.of(normalExport(20L, "Xuất hủy", "Rách chỉ")));
        when(importReceipts.findReversalOfExport(20L)).thenReturn(Optional.of(reversal(88L, true)));

        ExportReceiptDetailRes exportDetail = service.getExportReceiptById(20L);
        assertFalse(exportDetail.isReversible());
        assertNull(exportDetail.getReversalReceiptId());
    }

    @Test
    void exportReceiptDetailMasksNoteAndItemReasonsOnlyForDemoAccount() {
        when(exportReceipts.findById(20L)).thenReturn(Optional.of(normalExport(20L, "Xuất hủy SĐT 0901", "Khách A trả")));
        when(importReceipts.findReversalOfExport(20L)).thenReturn(Optional.empty());

        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated("demo_manager", null,
                        List.of(new SimpleGrantedAuthority("ROLE_STAFF"),
                                new SimpleGrantedAuthority(SecurityUtils.DEMO_AUTHORITY))));
        ExportReceiptDetailRes demoRes = service.getExportReceiptById(20L);
        assertNull(demoRes.getNote());
        assertNull(demoRes.getItems().get(0).getReason());

        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated("real_staff", null,
                        List.of(new SimpleGrantedAuthority("ROLE_STAFF"))));
        ExportReceiptDetailRes staffRes = service.getExportReceiptById(20L);
        assertEquals("Xuất hủy SĐT 0901", staffRes.getNote());
        assertEquals("Khách A trả", staffRes.getItems().get(0).getReason());
    }
}
