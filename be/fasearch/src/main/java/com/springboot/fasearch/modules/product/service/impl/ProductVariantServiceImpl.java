package com.springboot.fasearch.modules.product.service.impl;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.stream.Collectors;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.PageRequest;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.springboot.fasearch.common.softdelete.SoftDeleteRecorder;
import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.inventory.dto.response.StockRes;
import com.springboot.fasearch.modules.inventory.entity.Inventory;
import com.springboot.fasearch.modules.inventory.repository.InventoryRepository;
import com.springboot.fasearch.modules.notification.BackInStockAlertRepository;
import com.springboot.fasearch.modules.product.dto.request.VariantCreateReq;
import com.springboot.fasearch.modules.product.dto.request.VariantUpdateReq;
import com.springboot.fasearch.modules.product.dto.response.BarcodeRes;
import com.springboot.fasearch.modules.product.dto.response.PosProductRes;
import com.springboot.fasearch.modules.product.dto.response.VariantRes;
import com.springboot.fasearch.modules.product.entity.Product;
import com.springboot.fasearch.modules.product.entity.ProductVariant;
import com.springboot.fasearch.modules.product.mapper.ProductMapper;
import com.springboot.fasearch.modules.product.repository.ProductRepository;
import com.springboot.fasearch.modules.product.repository.ProductVariantRepository;
import com.springboot.fasearch.modules.product.service.interfaces.BarcodeService;
import com.springboot.fasearch.modules.product.service.interfaces.ProductVariantService;
import com.springboot.fasearch.modules.publish.entity.PublicationStatus;
import com.springboot.fasearch.modules.publish.service.impl.AiSyncOutboxService;
import com.springboot.fasearch.modules.trash.service.impl.DeleteGuards;
import com.springboot.fasearch.security.Permission;
import com.springboot.fasearch.security.SecurityUtils;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class ProductVariantServiceImpl implements ProductVariantService {

    private final ProductRepository productRepository;
    private final ProductVariantRepository productVariantRepository;
    private final ProductMapper productMapper;
    private final BarcodeService barcodeService;
    private final DeleteGuards deleteGuards;
    private final SoftDeleteRecorder softDeleteRecorder;
    private final InventoryRepository inventoryRepository;
    private final AiSyncOutboxService aiSyncOutboxService;

    @Autowired(required = false)
    private BackInStockAlertRepository backInStockAlertRepository;

    @Override
    @Transactional(readOnly = true)
    public List<VariantRes> getVariantsByProductId(Long productId) {
        if (!productRepository.existsById(productId)) {
            throw new AppException(ErrorCode.PRODUCT_NOT_FOUND);
        }
        List<ProductVariant> variants = productVariantRepository.findByProductId(productId);
        return populateAlertCounts(productMapper.toVariantResponseList(variants));
    }

    @Override
    @Transactional(readOnly = true)
    public VariantRes getVariantById(Long variantId) {
        ProductVariant variant = productVariantRepository.findById(variantId)
                .orElseThrow(() -> new AppException(ErrorCode.VARIANT_NOT_FOUND));
        return populateAlertCounts(List.of(productMapper.toVariantResponse(variant))).getFirst();
    }

    private List<VariantRes> populateAlertCounts(List<VariantRes> list) {
        if (list == null || list.isEmpty() || backInStockAlertRepository == null
                || !SecurityUtils.hasPermission(Permission.INVENTORY_VIEW)) {
            return list;
        }
        List<Long> skuIds = list.stream().map(VariantRes::getSkuId).filter(java.util.Objects::nonNull).distinct().toList();
        if (skuIds.isEmpty()) {
            return list;
        }
        Map<Long, Long> counts = new HashMap<>();
        for (Object[] row : backInStockAlertRepository.countActiveBySkuIdIn(skuIds)) {
            counts.put(((Number) row[0]).longValue(), ((Number) row[1]).longValue());
        }
        for (VariantRes v : list) {
            if (v.getSkuId() != null) {
                v.setActiveAlertCount(counts.getOrDefault(v.getSkuId(), 0L));
            }
        }
        return list;
    }

    @Override
    @Transactional
    public VariantRes addVariant(Long productId, VariantCreateReq req) {
        Product product = productRepository.findById(productId)
                .orElseThrow(() -> new AppException(ErrorCode.PRODUCT_NOT_FOUND));

        String color = req.getColor().trim();
        String size = req.getSize().trim();

        if (productVariantRepository.existsByProductIdAndColorIgnoreCaseAndSizeIgnoreCase(productId, color, size)) {
            throw new AppException(ErrorCode.VARIANT_ALREADY_EXISTS);
        }

        String barcode = (req.getBarcode() != null && !req.getBarcode().isBlank()) ? req.getBarcode().trim() : null;
        if (barcode != null) {
            if (productVariantRepository.existsByBarcode(barcode)) {
                throw new AppException(ErrorCode.BARCODE_ALREADY_EXISTS);
            }
        } else {
            barcode = maVachTuDong(productId, color, size);
            if (productVariantRepository.existsByBarcode(barcode)) {
                barcode = barcode + "-" + (System.currentTimeMillis() % 10000);
            }
        }

        ProductVariant variant = ProductVariant.builder()
                .product(product)
                .color(color)
                .size(size)
                .barcode(barcode)
                .isDeleted(false)
                .build();

        ProductVariant saved = productVariantRepository.save(variant);
        if (isPublishedLive(product)) {
            long version = aiSyncOutboxService.bumpVersion(product);
            productRepository.save(product);
            aiSyncOutboxService.enqueueUpsert(productId, version);
        }
        return productMapper.toVariantResponse(saved);
    }

    @Override
    @Transactional
    public VariantRes updateVariant(Long variantId, VariantUpdateReq req) {
        ProductVariant variant = productVariantRepository.findById(variantId)
                .orElseThrow(() -> new AppException(ErrorCode.VARIANT_NOT_FOUND));

        Product product = variant.getProduct();
        Long productId = product.getId();
        String oldColor = variant.getColor();
        String oldSize = variant.getSize();
        String newColor = (req.getColor() != null && !req.getColor().isBlank()) ? req.getColor().trim() : variant.getColor();
        String newSize = (req.getSize() != null && !req.getSize().isBlank()) ? req.getSize().trim() : variant.getSize();

        if (productVariantRepository.existsByProductIdAndColorIgnoreCaseAndSizeIgnoreCaseAndIdNot(productId, newColor, newSize, variantId)) {
            throw new AppException(ErrorCode.VARIANT_ALREADY_EXISTS);
        }

        if (req.getBarcode() != null && !req.getBarcode().isBlank()) {
            String newBarcode = req.getBarcode().trim();
            if (!newBarcode.equalsIgnoreCase(variant.getBarcode()) && productVariantRepository.existsByBarcodeAndIdNot(newBarcode, variantId)) {
                throw new AppException(ErrorCode.BARCODE_ALREADY_EXISTS);
            }
            variant.setBarcode(newBarcode);
        }

        if (req.getColor() != null && !req.getColor().isBlank()) {
            variant.setColor(newColor);
        }
        if (req.getSize() != null && !req.getSize().isBlank()) {
            variant.setSize(newSize);
        }

        ProductVariant saved = productVariantRepository.save(variant);
        boolean attributesChanged = !Objects.equals(oldColor, saved.getColor())
                || !Objects.equals(oldSize, saved.getSize());
        if (attributesChanged && isPublishedLive(product)) {
            long version = aiSyncOutboxService.bumpVersion(product);
            productRepository.save(product);
            aiSyncOutboxService.enqueueUpsert(productId, version);
        }
        return productMapper.toVariantResponse(saved);
    }

    @Override
    @Transactional
    public void deleteVariant(Long variantId, String reason) {
        ProductVariant variant = productVariantRepository.findById(variantId)
                .orElseThrow(() -> new AppException(ErrorCode.VARIANT_NOT_FOUND));

        deleteGuards.assertVariantDeletable(variantId);
        softDeleteRecorder.mark(variant, reason);
        productVariantRepository.save(variant);

        Product product = variant.getProduct();
        if (isPublishedLive(product)) {
            long remaining = productVariantRepository.countByProductIdAndIsDeletedFalse(product.getId());
            long version = aiSyncOutboxService.bumpVersion(product);
            productRepository.save(product);
            if (remaining == 0L) {
                aiSyncOutboxService.enqueueDelete(product.getId(), version);
            } else {
                aiSyncOutboxService.enqueueUpsert(product.getId(), version);
            }
        }
    }

    private static boolean isPublishedLive(Product product) {
        return product != null
                && !Boolean.TRUE.equals(product.getIsDeleted())
                && product.getPublicationStatus() == PublicationStatus.PUBLISHED;
    }

    @Override
    @Transactional
    public BarcodeRes getBarcodeInfo(Long skuId) {
        ProductVariant variant = productVariantRepository.findById(skuId)
                .orElseThrow(() -> new AppException(ErrorCode.VARIANT_NOT_FOUND));

        Product product = variant.getProduct();
        String barcode = variant.getBarcode();
        // Mã vạch cũ có thể chứa ký tự tiếng Việt (Code128 không mã hoá được) -> sinh lại ASCII.
        if (barcode == null || barcode.isBlank() || !asciiOnly(barcode)) {
            barcode = maVachTuDong(product.getId(), variant.getColor(), variant.getSize());
            variant.setBarcode(barcode);
            productVariantRepository.save(variant);
        }

        String barcodeBase64 = barcodeService.generateBarcodeBase64(barcode, 300, 100);

        return BarcodeRes.builder()
                .skuId(variant.getId())
                .productId(product.getId())
                .productName(product.getProductName())
                .color(variant.getColor())
                .size(variant.getSize())
                .price(product.getPrice())
                .barcode(barcode)
                .barcodeBase64(barcodeBase64)
                .build();
    }

    /**
     * Mã vạch tự sinh: chỉ dùng ASCII vì Code128 không mã hoá được ký tự tiếng Việt
     * (ví dụ "Đen" từng làm bộ sinh mã vạch ném lỗi 500). Bỏ dấu, chỉ giữ A-Z0-9.
     */
    private static String maVachTuDong(Long productId, String color, String size) {
        return String.format("SP%04d-%s-%s", productId, asciiHoa(color, "DEF"), asciiHoa(size, "STD"));
    }

    private static String asciiHoa(String value, String macDinh) {
        if (value == null || value.isBlank()) {
            return macDinh;
        }
        String khongDau = java.text.Normalizer.normalize(value, java.text.Normalizer.Form.NFD)
                .replaceAll("\\p{M}+", "")
                .replace('đ', 'd')
                .replace('Đ', 'D')
                .toUpperCase(java.util.Locale.ROOT)
                .replaceAll("[^A-Z0-9]+", "");
        return khongDau.isEmpty() ? macDinh : khongDau;
    }

    private static boolean asciiOnly(String value) {
        for (int i = 0; i < value.length(); i++) {
            if (value.charAt(i) > 127) {
                return false;
            }
        }
        return true;
    }

    @Override
    @Transactional(readOnly = true)
    public byte[] getBarcodeImageBytes(Long skuId) {
        ProductVariant variant = productVariantRepository.findById(skuId)
                .orElseThrow(() -> new AppException(ErrorCode.VARIANT_NOT_FOUND));

        String barcode = variant.getBarcode();
        if (barcode == null || barcode.isBlank() || !asciiOnly(barcode)) {
            barcode = maVachTuDong(variant.getProduct().getId(), variant.getColor(), variant.getSize());
        }

        return barcodeService.generateBarcodePngBytes(barcode, 300, 100);
    }

    @Override
    @Transactional(readOnly = true)
    public StockRes scanLookup(String code) {
        if (code == null || code.isBlank()) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Mã quét không được để trống");
        }
        String clean = code.trim();
        ProductVariant variant = productVariantRepository.findByBarcodeIgnoreCase(clean).orElse(null);
        if (variant == null && clean.matches("^[1-9]\\d{0,17}$")) {
            variant = productVariantRepository.findById(Long.parseLong(clean)).orElse(null);
        }
        if (variant == null || variant.getProduct() == null) {
            throw new AppException(ErrorCode.VARIANT_NOT_FOUND);
        }
        Product product = variant.getProduct();
        Inventory inv = inventoryRepository.findByVariantId(variant.getId()).orElse(null);
        return StockRes.builder()
                .skuId(variant.getId())
                .productId(product.getId())
                .productName(product.getProductName())
                .color(variant.getColor())
                .size(variant.getSize())
                .barcode(variant.getBarcode())
                .productStatus(product.getStatus())
                .balanceVersion(inv == null ? Long.valueOf(0) : inv.getBalanceVersion())
                .physicalStock(inv == null ? 0 : inv.getPhysicalStock())
                .reservedStock(inv == null ? 0 : inv.getReservedStock())
                .availableStock(inv == null ? 0 : inv.getAvailableStock())
                .minThreshold(inv == null ? null : inv.getMinThreshold())
                .build();
    }

    @Override
    @Transactional(readOnly = true)
    public PosProductRes posLookup(String barcode) {
        if (barcode == null || barcode.isBlank()) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Mã vạch tra cứu không được để trống");
        }

        String cleanBarcode = barcode.trim();
        ProductVariant variant = productVariantRepository.findByBarcodeIgnoreCase(cleanBarcode)
                .or(() -> findByPosSku(cleanBarcode))
                .orElse(null);

        if (variant == null) {
            throw new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy sản phẩm với mã vạch: " + cleanBarcode);
        }

        int available = inventoryRepository.findByVariantId(variant.getId()).map(Inventory::getAvailableStock).orElse(0);
        return toPosProduct(variant, available);
    }

    @Override
    @Transactional(readOnly = true)
    public List<PosProductRes> posSearch(String keyword) {
        if (keyword == null || keyword.isBlank()) {
            return List.of();
        }

        String cleanKeyword = keyword.trim();
        List<ProductVariant> matches = productVariantRepository.findByBarcodeIgnoreCase(cleanKeyword)
                .or(() -> findByPosSku(cleanKeyword)).map(List::of)
                .orElseGet(() -> productVariantRepository.searchForPos(cleanKeyword, PageRequest.of(0, 20)));
        if (matches.isEmpty()) return List.of();
        Map<Long, Integer> stock = inventoryRepository.findByVariantIdIn(matches.stream().map(ProductVariant::getId).toList())
                .stream().collect(Collectors.toMap(row -> row.getVariant().getId(), Inventory::getAvailableStock));
        return matches.stream().map(variant -> toPosProduct(variant, stock.getOrDefault(variant.getId(), 0))).toList();
    }

    private Optional<ProductVariant> findByPosSku(String keyword) {
        if (!keyword.matches("[0-9]{1,19}")) return Optional.empty();
        try {
            return productVariantRepository.findById(Long.parseLong(keyword));
        } catch (NumberFormatException overflow) {
            return Optional.empty();
        }
    }

    private PosProductRes toPosProduct(ProductVariant variant, int available) {
        Product product = variant.getProduct();
        var price = product.getPrice();
        if (variant.getAdditionalPrice() != null) price = price.add(variant.getAdditionalPrice());
        return PosProductRes.builder()
                .skuId(variant.getId())
                .productId(product.getId())
                .productName(product.getProductName())
                .color(variant.getColor())
                .size(variant.getSize())
                .price(price)
                .barcode(variant.getBarcode())
                .availableStock(available)
                .imageUrl(product.getImageUrl())
                .build();
    }
}
