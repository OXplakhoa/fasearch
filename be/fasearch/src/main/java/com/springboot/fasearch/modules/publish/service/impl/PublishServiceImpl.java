package com.springboot.fasearch.modules.publish.service.impl;

import com.springboot.fasearch.modules.publish.client.FashionAiPublishClient;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;

import com.springboot.fasearch.common.enums.ProductStatus;
import com.springboot.fasearch.common.softdelete.SoftDeleteRecorder;
import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.brand.entity.Brand;
import com.springboot.fasearch.modules.brand.repository.BrandRepository;
import com.springboot.fasearch.modules.inventory.dto.request.ImportReceiptCreateReq;
import com.springboot.fasearch.modules.inventory.dto.request.ImportReceiptItemReq;
import com.springboot.fasearch.modules.inventory.entity.Inventory;
import com.springboot.fasearch.modules.inventory.repository.InventoryRepository;
import com.springboot.fasearch.modules.inventory.service.interfaces.InventoryService;
import com.springboot.fasearch.modules.product.entity.Category;
import com.springboot.fasearch.modules.product.entity.Product;
import com.springboot.fasearch.modules.product.entity.ProductVariant;
import com.springboot.fasearch.modules.product.repository.CategoryRepository;
import com.springboot.fasearch.modules.product.repository.ProductRepository;
import com.springboot.fasearch.modules.product.repository.ProductVariantRepository;
import com.springboot.fasearch.modules.publish.dto.request.AdminDraftCreateReq;
import com.springboot.fasearch.modules.publish.dto.request.AdminDraftUpdateReq;
import com.springboot.fasearch.modules.publish.dto.request.AdminDraftVariantReq;
import com.springboot.fasearch.modules.publish.dto.response.AdminDraftRes;
import com.springboot.fasearch.modules.publish.dto.response.AdminDraftVariantRes;
import com.springboot.fasearch.modules.publish.dto.response.AiReindexRes;
import com.springboot.fasearch.modules.publish.dto.response.AiSyncRes;
import com.springboot.fasearch.modules.publish.dto.response.PublishRes;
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
import com.springboot.fasearch.modules.publish.service.interfaces.PublishService;
import com.springboot.fasearch.shared.PageResponse;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

@Slf4j
@Service
@RequiredArgsConstructor
public class PublishServiceImpl implements PublishService {

    private final ProductRepository productRepository;
    private final ProductVariantRepository productVariantRepository;
    private final CategoryRepository categoryRepository;
    private final BrandRepository brandRepository;
    private final InventoryRepository inventoryRepository;
    private final InventoryService inventoryService;
    private final SoftDeleteRecorder softDeleteRecorder;
    private final ProductDraftRepository draftRepository;
    private final ProductDraftVariantRepository draftVariantRepository;
    private final ProductAiSyncRepository aiSyncRepository;
    private final FashionAiPublishClient aiPublishClient;
    private final AiSyncOutboxService aiSyncOutboxService;
    private final AiSyncIndexMaintenanceService aiSyncIndexMaintenanceService;

    @Value("${product.image.upload-dir:uploads/products}")
    private String uploadDir;

    @Override
    @Transactional
    public AdminDraftRes createDraft(AdminDraftCreateReq request) {
        Product published = null;
        if (request.getProductId() != null) {
            published = productRepository.findById(request.getProductId())
                    .orElseThrow(() -> new AppException(ErrorCode.PRODUCT_NOT_FOUND));
            if (Boolean.TRUE.equals(published.getIsDeleted())) {
                throw new AppException(ErrorCode.PRODUCT_NOT_FOUND);
            }
            if (draftRepository.findByProduct_IdAndDraftState(published.getId(), "DRAFT").isPresent()) {
                throw new AppException(ErrorCode.DATA_CONFLICT, "Sản phẩm này đã có Draft đang mở.");
            }
            seedFromPublished(request, published);
        } else {
            validateNewDraft(request);
        }
        ProductDraft draft = newDraft(request, published);
        if (published != null) {
            List<DraftSkuSnapshot> snapshot = snapshotVariants(published.getId());
            draft.setVariantSnapshot(snapshot);
            if (request.getVariants() == null || request.getVariants().isEmpty()) {
                request.setVariants(snapshot.stream().map(PublishServiceImpl::seedVariant).toList());
            }
        }
        validateDraftVariants(request.getVariants(), published == null ? null : published.getId());
        draft.setVersion(1L);
        draft.setDraftState("DRAFT");
        draft = draftRepository.save(draft);
        saveDraftVariants(draft, request.getVariants());
        return response(draft);
    }

    @Override
    @Transactional
    public AdminDraftRes updateDraft(Long draftId, AdminDraftUpdateReq request) {
        ProductDraft draft = draftRepository.findByIdForUpdate(draftId)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy Draft."));
        requireOpen(draft);
        if (!draft.getVersion().equals(request.getExpectedVersion())) {
            throw new AppException(ErrorCode.DATA_CONFLICT, "Draft đã được thay đổi ở phiên khác. Tải lại và thử lại.");
        }
        applyScalars(draft, request.getProductName(), request.getCategoryId(), request.getBrandId(),
                request.getModelCode(), request.getMaterial(), request.getStyle(), request.getDescription(),
                request.getPrice(), request.getImageUrl());
        if (request.getVariants() != null) {
            validateDraftVariants(request.getVariants(),
                    draft.getProduct() == null ? null : draft.getProduct().getId());
            draftVariantRepository.deleteByDraft_Id(draft.getId());
            saveDraftVariants(draft, request.getVariants());
        }
        draft.setVersion(draft.getVersion() + 1);
        return response(draftRepository.save(draft));
    }

    @Override
    @Transactional(readOnly = true)
    public AdminDraftRes getDraft(Long draftId) {
        return response(draftRepository.findById(draftId)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy Draft.")));
    }

    @Override
    @Transactional(readOnly = true)
    public PageResponse<AdminDraftRes> listDrafts(Pageable pageable, Long productId) {
        Page<ProductDraft> page = productId == null
                ? draftRepository.findByDraftState("DRAFT", pageable)
                : draftRepository.findByProduct_IdAndDraftStateOrderByUpdatedAtDesc(productId, "DRAFT", pageable);
        return PageResponse.from(page.map(this::response));
    }

    @Override
    @Transactional
    public void deleteDraft(Long draftId) {
        ProductDraft draft = draftRepository.findByIdForUpdate(draftId)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy Draft."));
        requireOpen(draft);
        draftVariantRepository.deleteByDraft_Id(draft.getId());
        draftRepository.delete(draft);
    }

    @Override
    @Transactional
    public String uploadDraftImage(Long draftId, MultipartFile file) {
        ProductDraft draft = draftRepository.findByIdForUpdate(draftId)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy Draft."));
        requireOpen(draft);
        java.nio.file.Path root = DraftImageFiles.uploadRoot(uploadDir);
        String fileName = DraftImageFiles.store(file, root);
        java.nio.file.Path target = root.resolve(fileName);
        try {
            draft.setImageUrl("/api/v1/admin/products/drafts/" + draft.getId() + "/images/" + fileName);
            draft.setVersion(draft.getVersion() + 1);
            draftRepository.save(draft);
        } catch (RuntimeException e) {
            try {
                java.nio.file.Files.deleteIfExists(target);
            } catch (java.io.IOException ignored) {
            }
            throw e;
        }
        return draft.getImageUrl();
    }

    @Override
    @Transactional
    public PublishRes publishDraft(Long draftId, Long expectedVersion) {
        ProductDraft draft = draftRepository.findByIdForUpdate(draftId)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy Draft."));
        if ("PUBLISHED".equals(draft.getDraftState()) && draft.getCreatedProductId() != null) {
            if (expectedVersion != null && expectedVersion == draft.getVersion() - 1) {
                return publishResponse(draft.getCreatedProductId(), 1L);
            }
            throw new AppException(ErrorCode.DATA_CONFLICT, "Draft đã được xuất bản ở phiên bản khác.");
        }
        requireOpen(draft);
        if (!draft.getVersion().equals(expectedVersion)) {
            throw new AppException(ErrorCode.DATA_CONFLICT, "Draft đã được thay đổi ở phiên khác. Tải lại và thử lại.");
        }
        List<ProductDraftVariant> wanted = draftVariantRepository.findByDraft_Id(draftId);
        validateDraftComplete(draft, wanted);
        final Product product;
        final String aiSyncStatus;
        if (draft.getProduct() == null) {
            Product created = new Product();
            created.setProductName(draft.getProductName());
            created.setCategory(draft.getCategory());
            created.setBrand(draft.getBrand());
            created.setModelCode(draft.getModelCode());
            created.setMaterial(draft.getMaterial());
            created.setStyle(draft.getStyle());
            created.setDescription(draft.getDescription());
            created.setPrice(draft.getPrice());
            created.setImageUrl(publishImage(draft));
            created.setStatus(draft.getStatus() == null ? ProductStatus.ACTIVE : draft.getStatus());
            created.setIsDeleted(false);
            created.setPublicationStatus(PublicationStatus.PUBLISHED);
            created.setPublicationVersion(1L);
            created = productRepository.save(created);
            List<ImportReceiptItemReq> openingLines = new ArrayList<>();
            for (ProductDraftVariant dv : wanted) {
                ProductVariant variant = ProductVariant.builder()
                        .product(created)
                        .color(dv.getColor())
                        .size(dv.getSize())
                        .barcode(dv.getBarcode())
                        .additionalPrice(dv.getAdditionalPrice() == null ? BigDecimal.ZERO : dv.getAdditionalPrice())
                        .isDeleted(false)
                        .build();
                variant = productVariantRepository.save(variant);
                createZeroStock(variant.getId());
                if (dv.getStock() != null && dv.getStock() > 0) {
                    openingLines.add(ImportReceiptItemReq.builder()
                            .skuId(variant.getId())
                            .quantity(dv.getStock())
                            .importPrice(BigDecimal.ZERO)
                            .build());
                }
            }
            draft.setCreatedProductId(created.getId());
            if (!openingLines.isEmpty()) {
                String label = "Tồn đầu kỳ";
                var receipt = inventoryService.createImportReceipt(ImportReceiptCreateReq.builder()
                        .supplierName(label)
                        .note(label + " · Sản phẩm #" + created.getId() + " · Bản nháp #" + draftId)
                        .items(openingLines)
                        .build(), null);
                draft.setOpeningStockReceiptId(receipt.getReceiptId());
            }
            product = created;
            aiSyncOutboxService.enqueueUpsert(product.getId(), product.getPublicationVersion());
            aiSyncStatus = AiSyncStatus.PENDING.name();
        } else {
            Product target = productRepository.findByIdForUpdate(draft.getProduct().getId())
                    .orElseThrow(() -> new AppException(ErrorCode.PRODUCT_NOT_FOUND));
            boolean wasPublished = target.getPublicationStatus() == PublicationStatus.PUBLISHED;
            IndexSnapshot before = IndexSnapshot.of(target);
            // Set the publication version before SKU queries can auto-flush the new price.
            target.setPublicationStatus(PublicationStatus.PUBLISHED);
            target.setPublicationVersion(target.getPublicationVersion() == null ? 1L : target.getPublicationVersion() + 1);
            mergeScalars(target, draft);
            VariantMergeOutcome variantOutcome = mergeVariants(target, draft, wanted);
            if (draft.getImageUrl() != null && draft.getImageUrl().contains("/drafts/")) {
                target.setImageUrl(publishImage(draft));
            }
            product = productRepository.save(target);
            if (variantOutcome.allRemoved()) {
                aiSyncOutboxService.enqueueDelete(product.getId(), product.getPublicationVersion());
                aiSyncStatus = AiSyncStatus.PENDING.name();
            } else if (!wasPublished || !before.equals(IndexSnapshot.of(product)) || variantOutcome.indexChanged()) {
                aiSyncOutboxService.enqueueUpsert(product.getId(), product.getPublicationVersion());
                aiSyncStatus = AiSyncStatus.PENDING.name();
            } else {
                aiSyncStatus = aiSyncRepository.findById(product.getId())
                        .map(s -> s.getStatus().name())
                        .orElse(AiSyncStatus.READY.name());
            }
        }
        draft.setDraftState("PUBLISHED");
        draft.setVersion(draft.getVersion() + 1);
        draftRepository.save(draft);
        return publishResponse(product.getId(), product.getPublicationVersion(), aiSyncStatus);
    }

    private static PublishRes publishResponse(Long productId, Long version) {
        return publishResponse(productId, version, AiSyncStatus.PENDING.name());
    }

    private static PublishRes publishResponse(Long productId, Long version, String aiSyncStatus) {
        String publicationStatus = PublicationStatus.PUBLISHED.name();
        return PublishRes.builder().productId(productId).version(version)
                .publicationStatus(publicationStatus).aiSyncStatus(aiSyncStatus)
                .status(publicationStatus).aiSync(aiSyncStatus).build();
    }

    @Override
    @Transactional
    public PublishRes unpublishProduct(Long productId, String reason) {
        Product product = productRepository.findByIdForUpdate(productId)
                .orElseThrow(() -> new AppException(ErrorCode.PRODUCT_NOT_FOUND));
        if (product.getPublicationStatus() != PublicationStatus.PUBLISHED) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Chỉ sản phẩm đã Publish mới có thể Unpublish.");
        }
        product.setPublicationStatus(PublicationStatus.UNPUBLISHED);
        product.setPublicationVersion(product.getPublicationVersion() + 1);
        productRepository.save(product);
        aiSyncOutboxService.enqueueDelete(product.getId(), product.getPublicationVersion());
        log.info("Unpublished product [{}]: {}", productId, reason);
        return PublishRes.builder().productId(product.getId()).version(product.getPublicationVersion())
                .publicationStatus(PublicationStatus.UNPUBLISHED.name()).aiSyncStatus(AiSyncStatus.PENDING.name())
                .status(PublicationStatus.UNPUBLISHED.name()).aiSync(AiSyncStatus.PENDING.name()).build();
    }

    @Override
    @Transactional(readOnly = true)
    public AiSyncRes aiSyncState(Long productId) {
        ProductAiSync sync = aiSyncRepository.findById(productId).orElse(null);
        if (sync == null) {
            return AiSyncRes.builder().productId(productId).version(null)
                    .status("NEVER_QUEUED").attempts(0).updatedAt(null).lastError(null).build();
        }
        return aiSyncResponse(sync);
    }

    @Override
    @Transactional
    public AiSyncRes retryAiSync(Long productId) {
        ProductAiSync sync = aiSyncRepository.findByIdForUpdate(productId)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Chưa có bản ghi đồng bộ AI cho sản phẩm."));
        if (sync.getStatus() == AiSyncStatus.READY) {
            Product product = productRepository.findById(productId).orElse(null);
            if (product != null && sync.getVersion().equals(product.getPublicationVersion())) {
                return aiSyncResponse(sync);
            }
        }
        sync.setStatus(AiSyncStatus.PENDING);
        sync.setLastError(null);
        aiSyncRepository.save(sync);
        reconcilePending(productId);
        return aiSyncState(productId);
    }

    @Override
    public AiReindexRes reindexAllPublished() {
        return aiSyncIndexMaintenanceService.enqueueFullReindex();
    }

    @Override
    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.REQUIRES_NEW)
    public void reconcilePending(Long productId) {
        ProductAiSync sync = aiSyncRepository.findByIdForUpdate(productId).orElse(null);
        if (sync == null || sync.getStatus() == AiSyncStatus.READY) {
            return;
        }
        Product product = productRepository.findById(productId).orElse(null);
        AiSyncOperation operation = sync.getOperation() == null ? AiSyncOperation.UPSERT : sync.getOperation();
        if (operation == AiSyncOperation.DELETE) {
            if (product != null && !Boolean.TRUE.equals(product.getIsDeleted())
                    && product.getPublicationStatus() == PublicationStatus.PUBLISHED
                    && !sync.getVersion().equals(product.getPublicationVersion())) {
                sync.setStatus(AiSyncStatus.FAILED);
                sync.setLastError("Superseded by newer published version " + product.getPublicationVersion());
                aiSyncRepository.save(sync);
                return;
            }
            executeSync(sync, () -> aiPublishClient.deleteProduct(productId));
            return;
        }
        if (product == null || Boolean.TRUE.equals(product.getIsDeleted())) {
            sync.setStatus(AiSyncStatus.FAILED);
            sync.setLastError("Product missing or deleted");
            aiSyncRepository.save(sync);
            return;
        }
        if (!sync.getVersion().equals(product.getPublicationVersion())) {
            sync.setStatus(AiSyncStatus.FAILED);
            sync.setLastError("Superseded by newer published version " + product.getPublicationVersion());
            aiSyncRepository.save(sync);
            return;
        }
        executeSync(sync, () -> {
            if (product.getPublicationStatus() != PublicationStatus.PUBLISHED) {
                aiPublishClient.deleteProduct(product.getId());
            } else {
                byte[] imageBytes = readProductImage(product.getImageUrl());
                aiPublishClient.upsertProduct(product.getId(), product.getProductName(),
                        product.getDescription(),
                        product.getBrand() == null ? null : product.getBrand().getSlug(),
                        product.getModelCode(), imageBytes, imageFileName(product.getImageUrl()));
            }
        });
    }

    private void executeSync(ProductAiSync sync, Runnable remoteCall) {
        sync.setStatus(AiSyncStatus.RUNNING);
        sync.setAttempts(sync.getAttempts() + 1);
        aiSyncRepository.saveAndFlush(sync);
        try {
            remoteCall.run();
            sync.setStatus(AiSyncStatus.READY);
            sync.setLastError(null);
        } catch (AppException e) {
            sync.setStatus(AiSyncStatus.FAILED);
            sync.setLastError(e.getMessage());
        } catch (RuntimeException e) {
            sync.setStatus(AiSyncStatus.FAILED);
            sync.setLastError("AI sync failed: " + e.getClass().getSimpleName());
        }
        aiSyncRepository.save(sync);
    }

    @Override
    @Transactional
    public void markInterruptedRunsPending() {
        // Boot recovery lives in AiSyncBootRecovery; kept for explicit repair.
    }

    @Override
    @Transactional
    public AdminDraftRes importFromUrl(String url) {
        UrlImport.Parsed parsed = UrlImport.fetchAndParse(url);
        AdminDraftCreateReq mapped = UrlImport.mapToDraft(parsed.product(), categoryRepository);
        mapped.setSourceUrl(url);
        mapped.setSourceHash(parsed.bodySha256());
        mapped.setSourceKind(parsed.kind());
        if (mapped.getCategoryId() == null) {
            throw new AppException(ErrorCode.INVALID_REQUEST,
                    "Không ánh xạ được danh mục từ nguồn; hãy tạo danh mục trước hoặc nhập Draft thủ công.");
        }
        return createDraft(mapped);
    }

    private record IndexSnapshot(String productName, String description, Long categoryId, Long brandId,
            String modelCode, String material, String style, String imageUrl) {
        static IndexSnapshot of(Product product) {
            return new IndexSnapshot(
                    product.getProductName(),
                    product.getDescription(),
                    product.getCategory() == null ? null : product.getCategory().getId(),
                    product.getBrand() == null ? null : product.getBrand().getId(),
                    product.getModelCode(),
                    product.getMaterial(),
                    product.getStyle(),
                    product.getImageUrl());
        }
    }

    private record VariantMergeOutcome(boolean indexChanged, boolean allRemoved) {
    }

    private void requireOpen(ProductDraft draft) {
        if (!"DRAFT".equals(draft.getDraftState())) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Draft đã đóng.");
        }
    }

    /** Edit drafts start from the current published snapshot; explicit body values win. */
    private void seedFromPublished(AdminDraftCreateReq request, Product published) {
        if (request.getProductName() == null) {
            request.setProductName(published.getProductName());
        }
        if (request.getCategoryId() == null && published.getCategory() != null) {
            request.setCategoryId(published.getCategory().getId());
        }
        if (request.getBrandId() == null && published.getBrand() != null) {
            request.setBrandId(published.getBrand().getId());
        }
        if (request.getModelCode() == null) {
            request.setModelCode(published.getModelCode());
        }
        if (request.getMaterial() == null) {
            request.setMaterial(published.getMaterial());
        }
        if (request.getStyle() == null) {
            request.setStyle(published.getStyle());
        }
        if (request.getDescription() == null) {
            request.setDescription(published.getDescription());
        }
        if (request.getPrice() == null) {
            request.setPrice(published.getPrice());
        }
        if (request.getImageUrl() == null) {
            request.setImageUrl(published.getImageUrl());
        }
        validateNewDraft(request);
    }

    private List<DraftSkuSnapshot> snapshotVariants(Long productId) {
        List<ProductVariant> variants = productVariantRepository.findByProductId(productId);
        if (variants.isEmpty()) {
            return List.of();
        }
        Map<Long, Integer> available = new HashMap<>();
        for (Inventory stock : inventoryRepository.findByVariantIdIn(variants.stream().map(ProductVariant::getId).toList())) {
            available.put(stock.getVariant().getId(), stock.getAvailableStock());
        }
        return variants.stream().map(variant -> new DraftSkuSnapshot(variant.getId(),
                variant.getColor(), variant.getSize(), variant.getBarcode(), variant.getAdditionalPrice(),
                available.get(variant.getId()))).toList();
    }

    private static AdminDraftVariantReq seedVariant(DraftSkuSnapshot sku) {
        AdminDraftVariantReq copy = new AdminDraftVariantReq();
        copy.setSkuId(sku.skuId());
        copy.setColor(sku.color());
        copy.setSize(sku.size());
        copy.setBarcode(sku.barcode());
        copy.setAdditionalPrice(sku.additionalPrice());
        copy.setStock(sku.stock());
        return copy;
    }

    private ProductDraft newDraft(AdminDraftCreateReq request, Product published) {
        Category category = null;
        if (request.getCategoryId() != null) {
            category = categoryRepository.findById(request.getCategoryId())
                    .orElseThrow(() -> new AppException(ErrorCode.CATEGORY_NOT_FOUND));
        }
        Brand brand = null;
        if (request.getBrandId() != null) {
            brand = brandRepository.findById(request.getBrandId()).orElse(null);
            if (brand == null) {
                throw new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy thương hiệu.");
            }
        }
        if (request.getPrice() != null && request.getPrice().signum() < 0) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Giá không được âm.");
        }
        if (request.getSourceHash() != null && !request.getSourceHash().matches("[0-9a-fA-F]{64}")) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "sourceHash phải là chuỗi hex 64 ký tự.");
        }
        ProductDraft draft = ProductDraft.builder()
                .product(published)
                .productName(request.getProductName())
                .category(category)
                .brand(brand)
                .modelCode(request.getModelCode())
                .material(request.getMaterial())
                .style(request.getStyle())
                .description(request.getDescription())
                .price(request.getPrice())
                .imageUrl(request.getImageUrl())
                .status(ProductStatus.ACTIVE)
                .sourceUrl(request.getSourceUrl())
                .sourceHash(request.getSourceHash())
                .sourceKind(request.getSourceKind())
                .build();
        if (published != null) {
            if (request.getProductName() == null) draft.setProductName(published.getProductName());
            if (request.getCategoryId() == null) draft.setCategory(published.getCategory());
            if (request.getBrandId() == null) draft.setBrand(published.getBrand());
            if (request.getModelCode() == null) draft.setModelCode(published.getModelCode());
            if (request.getMaterial() == null) draft.setMaterial(published.getMaterial());
            if (request.getStyle() == null) draft.setStyle(published.getStyle());
            if (request.getDescription() == null) draft.setDescription(published.getDescription());
            if (request.getPrice() == null) draft.setPrice(published.getPrice());
            if (request.getImageUrl() == null) draft.setImageUrl(published.getImageUrl());
        }
        return draft;
    }

    private void applyScalars(ProductDraft draft, String productName, Long categoryId, Long brandId,
            String modelCode, String material, String style, String description,
            BigDecimal price, String imageUrl) {
        if (productName != null) {
            if (productName.isBlank() || productName.length() > 255) {
                throw new AppException(ErrorCode.INVALID_REQUEST, "Tên sản phẩm không hợp lệ.");
            }
            draft.setProductName(productName.strip());
        }
        if (categoryId != null) {
            draft.setCategory(categoryRepository.findById(categoryId)
                    .orElseThrow(() -> new AppException(ErrorCode.CATEGORY_NOT_FOUND)));
        }
        if (brandId != null) {
            Brand foundBrand = brandRepository.findById(brandId).orElse(null);
            if (foundBrand == null) {
                throw new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy thương hiệu.");
            }
            draft.setBrand(foundBrand);
        }
        if (modelCode != null) {
            if (modelCode.length() > 100) throw new AppException(ErrorCode.INVALID_REQUEST, "Mã mẫu quá dài.");
            draft.setModelCode(modelCode);
        }
        if (material != null) {
            if (material.length() > 100) throw new AppException(ErrorCode.INVALID_REQUEST, "Chất liệu quá dài.");
            draft.setMaterial(material);
        }
        if (style != null) {
            if (style.length() > 100) throw new AppException(ErrorCode.INVALID_REQUEST, "Kiểu dáng quá dài.");
            draft.setStyle(style);
        }
        if (description != null) draft.setDescription(description);
        if (price != null) {
            if (price.signum() < 0) throw new AppException(ErrorCode.INVALID_REQUEST, "Giá không được âm.");
            draft.setPrice(price);
        }
        if (imageUrl != null) draft.setImageUrl(imageUrl);
    }

    private void validateNewDraft(AdminDraftCreateReq request) {
        if (request.getProductName() == null || request.getProductName().isBlank()
                || request.getProductName().length() > 255) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Cần nhập tên sản phẩm (tối đa 255 ký tự).");
        }
        if (request.getCategoryId() == null
                || !categoryRepository.findById(request.getCategoryId()).isPresent()) {
            throw new AppException(ErrorCode.CATEGORY_NOT_FOUND);
        }
        if (request.getPrice() == null || request.getPrice().signum() < 0) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Cần nhập giá và giá không được âm.");
        }
        if (request.getBrandId() != null && !brandRepository.findById(request.getBrandId()).isPresent()) {
            throw new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy thương hiệu.");
        }
    }

    private void validateDraftVariants(List<AdminDraftVariantReq> variants, Long publishedProductId) {
        if (variants == null) {
            return;
        }
        Set<String> seenCombo = new HashSet<>();
        Set<String> seenBarcode = new HashSet<>();
        for (AdminDraftVariantReq v : variants) {
            String color = blankToNull(v.getColor());
            String size = blankToNull(v.getSize());
            String barcode = blankToNull(v.getBarcode());
            if (color == null && size == null && barcode == null) {
                throw new AppException(ErrorCode.INVALID_REQUEST, "Biến thể cần có màu, cỡ hoặc Barcode.");
            }
            String comboKey = norm(color) + "|" + norm(size);
            if (!"|".equals(comboKey) && !seenCombo.add(comboKey)) {
                throw new AppException(ErrorCode.DATA_CONFLICT, "Tổ hợp màu và cỡ bị trùng trong Draft.");
            }
            String normalizedBarcode = barcode == null ? null : barcode.toUpperCase(Locale.ROOT);
            if (normalizedBarcode != null && !seenBarcode.add(normalizedBarcode)) {
                throw new AppException(ErrorCode.DATA_CONFLICT, "Barcode bị trùng trong Draft.");
            }
            if (normalizedBarcode != null) {
                final String code = normalizedBarcode;
                productVariantRepository.findByBarcode(code).ifPresent(existing -> {
                    if (publishedProductId == null || existing.getProduct() == null
                            || !publishedProductId.equals(existing.getProduct().getId())) {
                        throw new AppException(ErrorCode.DATA_CONFLICT, "Mã vạch đã tồn tại.");
                    }
                });
            }
            if (v.getAdditionalPrice() != null && v.getAdditionalPrice().signum() < 0) {
                throw new AppException(ErrorCode.INVALID_REQUEST, "Giá cộng thêm không được âm.");
            }
            if (v.getStock() != null && v.getStock() < 0) {
                throw new AppException(ErrorCode.INVALID_REQUEST, "Số lượng tồn không được là số âm.");
            }
        }
    }

    private void saveDraftVariants(ProductDraft draft, List<AdminDraftVariantReq> variants) {
        if (variants == null) {
            return;
        }
        Set<Long> usedSnapshotIds = new HashSet<>();
        for (AdminDraftVariantReq v : variants) {
            Long snapshotSkuId = resolveSnapshotSkuId(draft.getVariantSnapshot(), v);
            if (snapshotSkuId != null && !usedSnapshotIds.add(snapshotSkuId)) {
                throw new AppException(ErrorCode.DATA_CONFLICT, "SKU bị trùng trong Draft.");
            }
            draftVariantRepository.save(ProductDraftVariant.builder()
                    .draft(draft)
                    .snapshotSkuId(snapshotSkuId)
                    .color(blankToNull(v.getColor()))
                    .size(blankToNull(v.getSize()))
                    .barcode(norm(v.getBarcode()).isEmpty() ? null : norm(v.getBarcode()))
                    .additionalPrice(v.getAdditionalPrice() == null ? BigDecimal.ZERO : v.getAdditionalPrice())
                    .stock(v.getStock())
                    .build());
        }
    }

    private Long resolveSnapshotSkuId(List<DraftSkuSnapshot> snapshot, AdminDraftVariantReq row) {
        if (row.getSkuId() != null) {
            if (snapshot == null || snapshot.stream().noneMatch(sku -> sku.skuId().equals(row.getSkuId()))) {
                throw new AppException(ErrorCode.INVALID_REQUEST, "SKU không thuộc bản chụp của Draft.");
            }
            return row.getSkuId();
        }
        if (snapshot == null) {
            return null;
        }
        VariantKey key = VariantKey.of(row.getBarcode(), row.getColor(), row.getSize());
        List<DraftSkuSnapshot> matches = snapshot.stream()
                .filter(sku -> VariantKey.of(sku.barcode(), sku.color(), sku.size()).equals(key))
                .toList();
        if (matches.size() > 1) {
            throw new AppException(ErrorCode.DATA_CONFLICT, "Cần mã SKU để xác định biến thể trong bản chụp.");
        }
        return matches.isEmpty() ? null : matches.getFirst().skuId();
    }

    private void validateDraftComplete(ProductDraft draft, List<ProductDraftVariant> variants) {
        if (draft.getProductName() == null || draft.getProductName().isBlank()
                || draft.getCategory() == null || draft.getPrice() == null) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Draft chưa đầy đủ: cần có tên, danh mục và giá.");
        }
        if (draft.getProduct() == null && variants.isEmpty()) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Draft cần có ít nhất một SKU.");
        }
        if (draft.getImageUrl() == null || draft.getImageUrl().isBlank()) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Draft cần có ảnh chính trước khi Publish.");
        }
    }

    private void mergeScalars(Product product, ProductDraft draft) {
        product.setProductName(draft.getProductName());
        product.setCategory(draft.getCategory());
        product.setBrand(draft.getBrand());
        product.setModelCode(draft.getModelCode());
        product.setMaterial(draft.getMaterial());
        product.setStyle(draft.getStyle());
        product.setDescription(draft.getDescription());
        product.setPrice(draft.getPrice());
        product.setImageUrl(draft.getImageUrl());
        if (draft.getStatus() != null) {
            product.setStatus(draft.getStatus());
        }
    }

    private VariantMergeOutcome mergeVariants(Product product, ProductDraft draft, List<ProductDraftVariant> wanted) {
        List<DraftSkuSnapshot> snapshot = draft.getVariantSnapshot();
        Set<Long> keptIds = wanted.stream().map(ProductDraftVariant::getSnapshotSkuId)
                .filter(java.util.Objects::nonNull).collect(Collectors.toSet());
        List<Long> omitted = snapshot == null ? List.of() : snapshot.stream().map(DraftSkuSnapshot::skuId)
                .filter(id -> !keptIds.contains(id)).sorted().toList();

        // Follow checkout's lock order. No existing stock balance is modified here.
        omitted.forEach(inventoryRepository::findByVariantIdForUpdate);
        List<ProductVariant> current = productVariantRepository.findByProductIdForUpdate(product.getId());
        int activeBefore = (int) current.stream().filter(v -> !Boolean.TRUE.equals(v.getIsDeleted())).count();
        int hiddenCount = 0;
        int createdCount = 0;
        boolean indexChanged = false;
        Map<Long, ProductVariant> byId = current.stream()
                .collect(Collectors.toMap(ProductVariant::getId, Function.identity()));
        if (!omitted.isEmpty()) {
            Set<Long> protectedIds = productVariantRepository.findSkuIdsProtectedFromPublish(omitted);
            for (Long skuId : omitted) {
                ProductVariant variant = byId.get(skuId);
                if (variant != null && !protectedIds.contains(skuId)) {
                    boolean wasActive = !Boolean.TRUE.equals(variant.getIsDeleted());
                    softDeleteRecorder.mark(variant, "Ẩn khi xuất bản bản nháp #" + draft.getId());
                    if (wasActive) {
                        hiddenCount++;
                        indexChanged = true;
                    }
                }
            }
        }

        Map<ProductDraftVariant, ProductVariant> targets = new HashMap<>();
        for (ProductDraftVariant row : wanted) {
            ProductVariant target = snapshot == null ? matchLegacyVariant(current, row) : byId.get(row.getSnapshotSkuId());
            if (target == null && row.getSnapshotSkuId() != null) {
                throw new AppException(ErrorCode.DATA_CONFLICT, "SKU trong Draft không còn hoạt động.");
            }
            targets.put(row, target);
        }
        Set<ProductVariant> matched = new HashSet<>(targets.values());
        Set<VariantKey> unaffectedCombos = current.stream()
                .filter(variant -> !Boolean.TRUE.equals(variant.getIsDeleted()) && !matched.contains(variant))
                .map(variant -> VariantKey.combination(variant.getColor(), variant.getSize()))
                .collect(Collectors.toSet());

        for (ProductDraftVariant row : wanted) {
            ProductVariant target = targets.get(row);
            boolean isNew = target == null;
            if (isNew) {
                target = ProductVariant.builder().product(product).build();
                createdCount++;
                indexChanged = true;
            }
            VariantKey combo = VariantKey.combination(row.getColor(), row.getSize());
            if ((row.getColor() != null || row.getSize() != null) && unaffectedCombos.contains(combo)
                    && (isNew || !combo.equals(VariantKey.combination(target.getColor(), target.getSize())))) {
                throw new AppException(ErrorCode.DATA_CONFLICT, "Tổ hợp màu và cỡ đã tồn tại trên sản phẩm.");
            }
            String barcode = norm(row.getBarcode());
            if (!barcode.isEmpty() && !barcode.equals(norm(target.getBarcode()))
                    && productVariantRepository.existsByNormalizedBarcodeIncludingDeleted(barcode)) {
                throw new AppException(ErrorCode.DATA_CONFLICT, "Mã vạch đã tồn tại.");
            }
            if (!isNew && (!java.util.Objects.equals(target.getColor(), row.getColor())
                    || !java.util.Objects.equals(target.getSize(), row.getSize()))) {
                indexChanged = true;
            }
            target.setColor(row.getColor());
            target.setSize(row.getSize());
            if (isNew || !barcode.equals(norm(target.getBarcode()))) {
                target.setBarcode(row.getBarcode());
            }
            target.setAdditionalPrice(row.getAdditionalPrice() == null ? BigDecimal.ZERO : row.getAdditionalPrice());
            if (isNew) {
                createZeroStock(productVariantRepository.save(target).getId());
            }
        }
        int activeAfter = Math.max(0, activeBefore - hiddenCount) + createdCount;
        return new VariantMergeOutcome(indexChanged, activeBefore > 0 && activeAfter == 0);
    }

    private ProductVariant matchLegacyVariant(List<ProductVariant> variants, ProductDraftVariant row) {
        VariantKey key = VariantKey.of(row.getBarcode(), row.getColor(), row.getSize());
        List<ProductVariant> matches = variants.stream()
                .filter(variant -> VariantKey.of(variant.getBarcode(), variant.getColor(), variant.getSize()).equals(key))
                .toList();
        if (matches.size() > 1) {
            throw new AppException(ErrorCode.DATA_CONFLICT, "Không xác định được SKU trong Draft cũ.");
        }
        return matches.isEmpty() ? null : matches.getFirst();
    }

    private record VariantKey(String barcode, String color, String size) {
        static VariantKey of(String barcode, String color, String size) {
            return norm(barcode).isEmpty() ? combination(color, size) : new VariantKey(norm(barcode), "", "");
        }

        static VariantKey combination(String color, String size) {
            return new VariantKey("", norm(color), norm(size));
        }
    }

    private void createZeroStock(Long skuId) {
        if (inventoryRepository.findByVariantId(skuId).isPresent()) {
            return;
        }
        ProductVariant variant = productVariantRepository.findById(skuId)
                .orElseThrow(() -> new AppException(ErrorCode.PRODUCT_NOT_FOUND));
        inventoryRepository.save(Inventory.builder()
                .variant(variant)
                .physicalStock(0)
                .reservedStock(0)
                .availableStock(0)
                .minThreshold(2)
                .isDeleted(false)
                .build());
    }

    private java.nio.file.Path uploadPath() {
        return DraftImageFiles.uploadRoot(uploadDir);
    }

    /** Promote the staged draft image into the public product media directory. */
    private String publishImage(ProductDraft draft) {
        String draftUrl = draft.getImageUrl();
        if (draftUrl == null || draftUrl.isBlank() || !draftUrl.contains("/drafts/")) {
            return draftUrl;
        }
        String fileName = draftUrl.substring(draftUrl.lastIndexOf('/') + 1);
        if (fileName.contains("..") || fileName.contains("/") || fileName.contains("\\")) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Tham chiếu ảnh của Draft không hợp lệ.");
        }
        java.nio.file.Path source = uploadPath().resolve(fileName).normalize();
        java.nio.file.Path publicRoot = java.nio.file.Paths.get(uploadDir).toAbsolutePath().normalize();
        String ext = fileName.substring(fileName.lastIndexOf('.'));
        String published = java.util.UUID.randomUUID() + ext;
        java.nio.file.Path target = publicRoot.resolve(published).normalize();
        if (!source.startsWith(uploadPath()) || !target.startsWith(publicRoot) || !java.nio.file.Files.exists(source)) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Thiếu ảnh của Draft; hãy tải ảnh lên lại.");
        }
        try {
            java.nio.file.Files.createDirectories(publicRoot);
            java.nio.file.Files.copy(source, target, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
        } catch (java.io.IOException e) {
            throw new AppException(ErrorCode.INTERNAL_SERVER_ERROR);
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCompletion(int status) {
                if (status == STATUS_ROLLED_BACK) {
                    try {
                        java.nio.file.Files.deleteIfExists(target);
                    } catch (java.io.IOException e) {
                        log.warn("Could not remove rolled back product image {}", published);
                    }
                }
            }
        });
        return "/api/v1/products/images/" + published;
    }

    /** Draft image bytes for the ADMIN-only preview endpoint. */
    public byte[] readDraftImage(Long draftId, String fileName) {
        ProductDraft draft = draftRepository.findById(draftId)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy Draft."));
        if (fileName == null || fileName.contains("..") || fileName.contains("/") || fileName.contains("\\")
                || draft.getImageUrl() == null || !draft.getImageUrl().endsWith("/" + fileName)) {
            throw new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy ảnh của Draft.");
        }
        java.nio.file.Path file = uploadPath().resolve(fileName).normalize();
        if (!file.startsWith(uploadPath()) || !java.nio.file.Files.exists(file)) {
            throw new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy ảnh của Draft.");
        }
        try {
            return java.nio.file.Files.readAllBytes(file);
        } catch (java.io.IOException e) {
            throw new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy ảnh của Draft.");
        }
    }

    private byte[] readProductImage(String imageUrl) {
        if (imageUrl == null || imageUrl.isBlank()) {
            return null;
        }
        String fileName = imageUrl.substring(imageUrl.lastIndexOf('/') + 1);
        if (fileName.contains("..") || fileName.contains("/") || fileName.contains("\\")) {
            return null;
        }
        java.nio.file.Path root = java.nio.file.Paths.get(uploadDir).toAbsolutePath().normalize();
        java.nio.file.Path file = root.resolve(fileName).normalize();
        if (!file.startsWith(root) || !java.nio.file.Files.exists(file)) {
            return null;
        }
        try {
            return java.nio.file.Files.readAllBytes(file);
        } catch (java.io.IOException e) {
            return null;
        }
    }

    private String imageFileName(String imageUrl) {
        if (imageUrl == null || imageUrl.isBlank()) {
            return "product.jpg";
        }
        return imageUrl.substring(imageUrl.lastIndexOf('/') + 1);
    }

    private AdminDraftRes response(ProductDraft draft) {
        List<AdminDraftVariantRes> variants = draftVariantRepository.findByDraft_Id(draft.getId()).stream()
                .map(v -> AdminDraftVariantRes.builder().skuId(v.getSnapshotSkuId()).color(v.getColor()).size(v.getSize())
                        .barcode(v.getBarcode()).additionalPrice(v.getAdditionalPrice()).stock(v.getStock()).build())
                .toList();
        return AdminDraftRes.builder()
                .draftId(draft.getId())
                .productId(draft.getProduct() == null ? null : draft.getProduct().getId())
                .version(draft.getVersion())
                .draftState(draft.getDraftState())
                .productName(draft.getProductName())
                .categoryId(draft.getCategory() == null ? null : draft.getCategory().getId())
                .categoryName(draft.getCategory() == null ? null : draft.getCategory().getCategoryName())
                .brandId(draft.getBrand() == null ? null : draft.getBrand().getId())
                .brandName(draft.getBrand() == null ? null : draft.getBrand().getName())
                .brandSlug(draft.getBrand() == null ? null : draft.getBrand().getSlug())
                .modelCode(draft.getModelCode())
                .material(draft.getMaterial())
                .style(draft.getStyle())
                .description(draft.getDescription())
                .price(draft.getPrice())
                .imageUrl(draft.getImageUrl())
                .status(draft.getStatus())
                .variants(variants)
                .variantSnapshot(snapshotResponse(draft.getVariantSnapshot()))
                .sourceUrl(draft.getSourceUrl())
                .sourceHash(draft.getSourceHash())
                .sourceKind(draft.getSourceKind())
                .updatedAt(draft.getUpdatedAt())
                .build();
    }

    private List<AdminDraftVariantRes> snapshotResponse(List<DraftSkuSnapshot> snapshot) {
        if (snapshot == null || snapshot.isEmpty()) {
            return snapshot == null ? null : List.of();
        }
        Set<Long> protectedIds = productVariantRepository.findSkuIdsProtectedFromPublish(
                snapshot.stream().map(DraftSkuSnapshot::skuId).toList());
        return snapshot.stream().map(sku -> AdminDraftVariantRes.builder()
                .skuId(sku.skuId()).color(sku.color()).size(sku.size()).barcode(sku.barcode())
                .additionalPrice(sku.additionalPrice()).stock(sku.stock())
                .canHide(!protectedIds.contains(sku.skuId())).build()).toList();
    }

    private AiSyncRes aiSyncResponse(ProductAiSync sync) {
        String op = sync.getOperation() == null ? AiSyncOperation.UPSERT.name() : sync.getOperation().name();
        return AiSyncRes.builder().productId(sync.getProductId()).version(sync.getVersion())
                .operation(op).status(sync.getStatus().name()).attempts(sync.getAttempts())
                .updatedAt(sync.getUpdatedAt()).lastError(sync.getLastError()).build();
    }

    private static String norm(String value) {
        return value == null ? "" : value.strip().toUpperCase(Locale.ROOT);
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.strip();
    }
}
