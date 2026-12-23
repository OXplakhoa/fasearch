package com.springboot.fasearch.modules.publish;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.SimpleTransactionStatus;
import org.springframework.transaction.support.TransactionTemplate;

import com.springboot.fasearch.common.enums.ProductStatus;
import com.springboot.fasearch.common.softdelete.SoftDeleteRecorder;
import com.springboot.fasearch.modules.brand.entity.Brand;
import com.springboot.fasearch.modules.brand.repository.BrandRepository;
import com.springboot.fasearch.modules.inventory.repository.InventoryRepository;
import com.springboot.fasearch.modules.inventory.service.interfaces.InventoryService;
import com.springboot.fasearch.modules.product.dto.request.VariantCreateReq;
import com.springboot.fasearch.modules.product.dto.request.VariantUpdateReq;
import com.springboot.fasearch.modules.product.entity.Category;
import com.springboot.fasearch.modules.product.entity.Product;
import com.springboot.fasearch.modules.product.entity.ProductVariant;
import com.springboot.fasearch.modules.product.mapper.ProductMapper;
import com.springboot.fasearch.modules.product.repository.CategoryRepository;
import com.springboot.fasearch.modules.product.repository.ProductRepository;
import com.springboot.fasearch.modules.product.repository.ProductVariantRepository;
import com.springboot.fasearch.modules.product.service.impl.ProductServiceImpl;
import com.springboot.fasearch.modules.product.service.impl.ProductVariantServiceImpl;
import com.springboot.fasearch.modules.product.service.interfaces.BarcodeService;
import com.springboot.fasearch.modules.publish.client.FashionAiPublishClient;
import com.springboot.fasearch.modules.publish.entity.AiSyncOperation;
import com.springboot.fasearch.modules.publish.entity.AiSyncStatus;
import com.springboot.fasearch.modules.publish.entity.DraftSkuSnapshot;
import com.springboot.fasearch.modules.publish.entity.ProductAiSync;
import com.springboot.fasearch.modules.publish.entity.ProductDraft;
import com.springboot.fasearch.modules.publish.entity.ProductDraftVariant;
import com.springboot.fasearch.modules.publish.entity.PublicationStatus;
import com.springboot.fasearch.modules.publish.repository.ProductAiSyncRepository;
import com.springboot.fasearch.modules.publish.repository.ProductDraftRepository;
import com.springboot.fasearch.modules.publish.repository.ProductDraftVariantRepository;
import com.springboot.fasearch.modules.publish.service.impl.AiSyncIndexMaintenanceService;
import com.springboot.fasearch.modules.publish.service.impl.AiSyncOutboxService;
import com.springboot.fasearch.modules.publish.service.impl.PublishServiceImpl;
import com.springboot.fasearch.modules.sale.service.SalePricingService;
import com.springboot.fasearch.modules.trash.repository.TrashRepository;
import com.springboot.fasearch.modules.trash.service.impl.DeleteGuards;
import com.springboot.fasearch.modules.trash.service.impl.TrashServiceImpl;

@ExtendWith(MockitoExtension.class)
class AiSyncOutboxAndReconcileUnitTest {

    @Mock private ProductRepository productRepository;
    @Mock private ProductVariantRepository productVariantRepository;
    @Mock private CategoryRepository categoryRepository;
    @Mock private BrandRepository brandRepository;
    @Mock private InventoryRepository inventoryRepository;
    @Mock private InventoryService inventoryService;
    @Mock private SoftDeleteRecorder softDeleteRecorder;
    @Mock private ProductDraftRepository draftRepository;
    @Mock private ProductDraftVariantRepository draftVariantRepository;
    @Mock private ProductAiSyncRepository aiSyncRepository;
    @Mock private FashionAiPublishClient aiPublishClient;
    @Mock private AiSyncOutboxService aiSyncOutboxService;
    @Mock private AiSyncIndexMaintenanceService maintenanceService;
    @Mock private TrashRepository trashRepository;
    @Mock private DeleteGuards deleteGuards;
    @Mock private ProductMapper productMapper;
    @Mock private BarcodeService barcodeService;
    @Mock private SalePricingService salePricing;

    private PublishServiceImpl publishService() {
        return new PublishServiceImpl(productRepository, productVariantRepository, categoryRepository,
                brandRepository, inventoryRepository, inventoryService, softDeleteRecorder, draftRepository,
                draftVariantRepository, aiSyncRepository, aiPublishClient, aiSyncOutboxService, maintenanceService);
    }

    private ProductVariantServiceImpl variantService() {
        return new ProductVariantServiceImpl(productRepository, productVariantRepository, productMapper,
                barcodeService, deleteGuards, softDeleteRecorder, inventoryRepository, aiSyncOutboxService);
    }

    private ProductServiceImpl productService() {
        return new ProductServiceImpl(productRepository, productVariantRepository, inventoryRepository,
                categoryRepository, brandRepository, productMapper, deleteGuards, softDeleteRecorder,
                salePricing, aiSyncOutboxService);
    }

    private TrashServiceImpl trashService() {
        return new TrashServiceImpl(trashRepository, productRepository, aiSyncOutboxService);
    }

    private static TransactionTemplate noopTx() {
        PlatformTransactionManager tm = mock(PlatformTransactionManager.class);
        org.mockito.Mockito.lenient().when(tm.getTransaction(any())).thenReturn(new SimpleTransactionStatus());
        return new TransactionTemplate(tm);
    }

    @Test
    void publishDraftPriceOnlyEditDoesNotEnqueueAiSync() {
        Category cat = Category.builder().id(1L).categoryName("Ao").build();
        Brand brand = Brand.builder().id(2L).name("Brand").slug("brand").build();
        Product product = Product.builder().id(10L).productName("Ao So Mi").description("Cotton")
                .category(cat).brand(brand).modelCode("M1").material("Cotton").style("Slim")
                .price(new BigDecimal("200000")).imageUrl("/api/v1/products/images/a.jpg")
                .publicationStatus(PublicationStatus.PUBLISHED).publicationVersion(3L).isDeleted(false).build();
        ProductVariant sku = ProductVariant.builder().id(101L).product(product).color("Den").size("M")
                .barcode("B1").additionalPrice(BigDecimal.ZERO).isDeleted(false).build();
        ProductDraft draft = ProductDraft.builder().id(5L).version(1L).draftState("DRAFT").product(product)
                .productName("Ao So Mi").description("Cotton").category(cat).brand(brand)
                .modelCode("M1").material("Cotton").style("Slim")
                .price(new BigDecimal("250000")) // only price changed
                .imageUrl("/api/v1/products/images/a.jpg")
                .variantSnapshot(List.of(new DraftSkuSnapshot(101L, "Den", "M", "B1", BigDecimal.ZERO, 5)))
                .build();
        ProductDraftVariant dv = ProductDraftVariant.builder().id(50L).draft(draft).snapshotSkuId(101L)
                .color("Den").size("M").barcode("B1").additionalPrice(new BigDecimal("10000")).stock(99).build();

        when(draftRepository.findByIdForUpdate(5L)).thenReturn(Optional.of(draft));
        when(draftVariantRepository.findByDraft_Id(5L)).thenReturn(List.of(dv));
        when(productRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(product));
        when(productVariantRepository.findByProductIdForUpdate(10L)).thenReturn(List.of(sku));
        when(productRepository.save(any())).thenAnswer(i -> i.getArgument(0));
        when(draftRepository.save(any())).thenAnswer(i -> i.getArgument(0));
        when(aiSyncRepository.findById(10L)).thenReturn(Optional.of(
                ProductAiSync.builder().productId(10L).version(3L).status(AiSyncStatus.READY).build()));

        var res = publishService().publishDraft(5L, 1L);

        assertEquals("READY", res.getAiSyncStatus());
        verify(aiSyncOutboxService, never()).enqueueUpsert(any(), any());
        verify(aiSyncOutboxService, never()).enqueueDelete(any(), any());
    }

    @Test
    void publishDraftNameEditEnqueuesUpsert() {
        Category cat = Category.builder().id(1L).categoryName("Ao").build();
        Product product = Product.builder().id(10L).productName("Ao Cu").category(cat)
                .price(new BigDecimal("200000")).imageUrl("/api/v1/products/images/a.jpg")
                .publicationStatus(PublicationStatus.PUBLISHED).publicationVersion(3L).isDeleted(false).build();
        ProductDraft draft = ProductDraft.builder().id(6L).version(1L).draftState("DRAFT").product(product)
                .productName("Ao Moi").category(cat).price(new BigDecimal("200000"))
                .imageUrl("/api/v1/products/images/a.jpg").build();

        when(draftRepository.findByIdForUpdate(6L)).thenReturn(Optional.of(draft));
        when(draftVariantRepository.findByDraft_Id(6L)).thenReturn(List.of());
        when(productRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(product));
        when(productVariantRepository.findByProductIdForUpdate(10L)).thenReturn(List.of());
        when(productRepository.save(any())).thenAnswer(i -> i.getArgument(0));
        when(draftRepository.save(any())).thenAnswer(i -> i.getArgument(0));

        var res = publishService().publishDraft(6L, 1L);

        assertEquals("PENDING", res.getAiSyncStatus());
        verify(aiSyncOutboxService).enqueueUpsert(10L, 4L);
    }

    @Test
    void variantMutationsTriggerOutboxOnlyForPublishedIndexFields() {
        Product published = Product.builder().id(20L).publicationStatus(PublicationStatus.PUBLISHED)
                .publicationVersion(2L).isDeleted(false).build();
        Product unpublished = Product.builder().id(21L).publicationStatus(PublicationStatus.DRAFT)
                .publicationVersion(0L).isDeleted(false).build();

        when(productRepository.findById(20L)).thenReturn(Optional.of(published));
        when(productRepository.findById(21L)).thenReturn(Optional.of(unpublished));
        when(productVariantRepository.save(any())).thenAnswer(i -> i.getArgument(0));
        when(aiSyncOutboxService.bumpVersion(published)).thenReturn(3L, 4L, 5L, 6L);

        variantService().addVariant(20L, VariantCreateReq.builder().color("Do").size("M").barcode("V1").build());
        verify(aiSyncOutboxService).enqueueUpsert(20L, 3L);

        variantService().addVariant(21L, VariantCreateReq.builder().color("Do").size("M").barcode("V2").build());
        verify(aiSyncOutboxService, never()).enqueueUpsert(eq(21L), any());

        ProductVariant existing = ProductVariant.builder().id(200L).product(published)
                .color("Do").size("M").barcode("V1").isDeleted(false).build();
        when(productVariantRepository.findById(200L)).thenReturn(Optional.of(existing));

        // Barcode-only edit must not trigger AI sync
        variantService().updateVariant(200L, VariantUpdateReq.builder().barcode("V1-NEW").build());
        verify(aiSyncOutboxService, times(1)).enqueueUpsert(eq(20L), any());

        // Color edit triggers UPSERT
        variantService().updateVariant(200L, VariantUpdateReq.builder().color("Xanh").build());
        verify(aiSyncOutboxService).enqueueUpsert(20L, 4L);

        // Deleting a variant with remaining variants -> UPSERT; deleting last variant -> DELETE
        when(productVariantRepository.countByProductIdAndIsDeletedFalse(20L)).thenReturn(1L, 0L);
        variantService().deleteVariant(200L, "Het mau");
        verify(aiSyncOutboxService).enqueueUpsert(20L, 5L);

        variantService().deleteVariant(200L, "Het tat ca");
        verify(aiSyncOutboxService).enqueueDelete(20L, 6L);
    }

    @Test
    void deleteProductAndRestoreRules() {
        Product unpublished = Product.builder().id(30L).publicationStatus(PublicationStatus.UNPUBLISHED)
                .publicationVersion(2L).isDeleted(false).variants(List.of()).build();
        Product draftOnly = Product.builder().id(31L).publicationStatus(PublicationStatus.DRAFT)
                .publicationVersion(0L).isDeleted(false).variants(List.of()).build();

        when(productRepository.findById(30L)).thenReturn(Optional.of(unpublished));
        when(productRepository.findById(31L)).thenReturn(Optional.of(draftOnly));
        when(aiSyncOutboxService.hasSyncRecord(31L)).thenReturn(false);
        when(aiSyncOutboxService.bumpVersion(unpublished)).thenReturn(3L);

        productService().deleteProduct(30L, "Trash");
        verify(aiSyncOutboxService).enqueueDelete(30L, 3L);

        productService().deleteProduct(31L, "Trash draft");
        verify(aiSyncOutboxService, never()).enqueueDelete(eq(31L), any());

        // Restore variant on published product -> UPSERT
        Product publishedParent = Product.builder().id(40L).publicationStatus(PublicationStatus.PUBLISHED)
                .publicationVersion(5L).isDeleted(false).build();
        when(trashRepository.countDeletedVariant(400L)).thenReturn(1L);
        when(trashRepository.restoreVariant(400L)).thenReturn(1);
        when(trashRepository.findProductIdOfVariant(400L)).thenReturn(Optional.of(40L));
        when(productRepository.findById(40L)).thenReturn(Optional.of(publishedParent));
        when(aiSyncOutboxService.bumpVersion(publishedParent)).thenReturn(6L);

        trashService().restoreVariant(400L);
        verify(aiSyncOutboxService).enqueueUpsert(40L, 6L);

        // Restore product that remains UNPUBLISHED -> no UPSERT
        Product restoredUnpublished = Product.builder().id(41L).publicationStatus(PublicationStatus.UNPUBLISHED)
                .publicationVersion(2L).isDeleted(false).build();
        when(trashRepository.countDeletedProduct(41L)).thenReturn(1L);
        when(trashRepository.restoreProduct(41L)).thenReturn(1);
        when(productRepository.findById(41L)).thenReturn(Optional.of(restoredUnpublished));

        trashService().restoreProduct(41L);
        verify(aiSyncOutboxService, never()).enqueueUpsert(eq(41L), any());

        // Restore product that is PUBLISHED -> UPSERT
        Product restoredPublished = Product.builder().id(42L).publicationStatus(PublicationStatus.PUBLISHED)
                .publicationVersion(4L).isDeleted(false).build();
        when(trashRepository.countDeletedProduct(42L)).thenReturn(1L);
        when(trashRepository.restoreProduct(42L)).thenReturn(1);
        when(productRepository.findById(42L)).thenReturn(Optional.of(restoredPublished));
        when(aiSyncOutboxService.bumpVersion(restoredPublished)).thenReturn(5L);

        trashService().restoreProduct(42L);
        verify(aiSyncOutboxService).enqueueUpsert(42L, 5L);
    }

    @Test
    void reconcilePendingExecutesDeleteEvenWhenProductIsSoftDeleted() {
        ProductAiSync sync = ProductAiSync.builder().productId(88L).version(4L)
                .operation(AiSyncOperation.DELETE).status(AiSyncStatus.PENDING).attempts(0).build();
        when(aiSyncRepository.findByIdForUpdate(88L)).thenReturn(Optional.of(sync));
        when(productRepository.findById(88L)).thenReturn(Optional.empty());

        publishService().reconcilePending(88L);

        verify(aiPublishClient).deleteProduct(88L);
        ArgumentCaptor<ProductAiSync> saved = ArgumentCaptor.forClass(ProductAiSync.class);
        verify(aiSyncRepository).save(saved.capture());
        assertEquals(AiSyncStatus.READY, saved.getValue().getStatus());
        assertEquals(1, saved.getValue().getAttempts());
    }

    @Test
    void reconcileIndexDiffEnqueuesMissingAndOrphansInBatches() {
        var service = new AiSyncIndexMaintenanceService(
                productRepository, aiSyncOutboxService, aiPublishClient, noopTx(), 2);

        when(aiPublishClient.listIndexedProductIds()).thenReturn(Set.of(2L, 3L, 4L));
        when(productRepository.findPublishedSyncBatch(0L, 2)).thenReturn(List.of(
                new Object[] { 1L, 7L },
                new Object[] { 2L, 9L }));
        when(productRepository.findPublishedSyncBatch(2L, 2)).thenReturn(List.of());
        when(productRepository.findById(3L)).thenReturn(Optional.empty());
        when(productRepository.findById(4L)).thenReturn(Optional.empty());
        when(productRepository.findPublicationVersionIncludingDeleted(3L)).thenReturn(Optional.of(5L));
        when(productRepository.findPublicationVersionIncludingDeleted(4L)).thenReturn(Optional.empty());
        when(aiSyncOutboxService.enqueueReconcileIfNotInFlight(anyLong(), anyLong(), any())).thenReturn(true);

        var res = service.reconcileIndex();

        assertFalse(res.isSkippedAlreadyRunning());
        assertEquals(1L, res.getMissingEnqueued());
        assertEquals(2L, res.getOrphanEnqueued());
        verify(aiSyncOutboxService).enqueueReconcileIfNotInFlight(1L, 7L, AiSyncOperation.UPSERT);
        verify(aiSyncOutboxService).enqueueReconcileIfNotInFlight(3L, 5L, AiSyncOperation.DELETE);
        verify(aiSyncOutboxService).enqueueReconcileIfNotInFlight(4L, 1L, AiSyncOperation.DELETE);
        verify(aiSyncOutboxService, never()).enqueueReconcileIfNotInFlight(eq(2L), anyLong(), any());
    }

    @Test
    void reconcileIndexRefusesConcurrentExecution() throws Exception {
        var service = new AiSyncIndexMaintenanceService(
                productRepository, aiSyncOutboxService, aiPublishClient, noopTx(), 2);
        CountDownLatch entered = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        when(aiPublishClient.listIndexedProductIds()).thenAnswer(inv -> {
            entered.countDown();
            release.await(5, TimeUnit.SECONDS);
            return Set.of();
        });
        when(productRepository.findPublishedSyncBatch(0L, 2)).thenReturn(List.of());

        try (var pool = Executors.newSingleThreadExecutor()) {
            var first = pool.submit(service::reconcileIndex);
            assertTrue(entered.await(5, TimeUnit.SECONDS));

            var concurrent = service.reconcileIndex();
            assertTrue(concurrent.isSkippedAlreadyRunning());

            release.countDown();
            assertFalse(first.get(5, TimeUnit.SECONDS).isSkippedAlreadyRunning());
        }
        verify(aiPublishClient, times(1)).listIndexedProductIds();
    }

    @Test
    void fullReindexEnqueuesAllPublishedInBatches() {
        var service = new AiSyncIndexMaintenanceService(
                productRepository, aiSyncOutboxService, aiPublishClient, noopTx(), 2);
        when(productRepository.findPublishedSyncBatch(0L, 2)).thenReturn(List.of(
                new Object[] { 10L, 1L },
                new Object[] { 20L, 2L }));
        when(productRepository.findPublishedSyncBatch(20L, 2)).thenReturn(List.<Object[]>of(
                new Object[] { 30L, 3L }));
        doNothing().when(aiSyncOutboxService).enqueueBatchUpsert(anyLong(), anyLong());

        var res = service.enqueueFullReindex();

        assertEquals(3L, res.getEnqueuedCount());
        assertEquals(2, res.getBatches());
        verify(aiSyncOutboxService).enqueueBatchUpsert(10L, 1L);
        verify(aiSyncOutboxService).enqueueBatchUpsert(20L, 2L);
        verify(aiSyncOutboxService).enqueueBatchUpsert(30L, 3L);
    }
}
