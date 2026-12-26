package com.springboot.fasearch.modules.search.service.impl;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import com.springboot.fasearch.common.enums.ProductStatus;
import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.product.entity.Product;
import com.springboot.fasearch.modules.product.repository.ProductRepository;
import com.springboot.fasearch.modules.search.client.FashionAiClient;
import com.springboot.fasearch.modules.search.dto.ai.AiApiResponse;
import com.springboot.fasearch.modules.search.dto.ai.AiSearchData;
import com.springboot.fasearch.modules.search.dto.ai.AiSearchResultItem;
import com.springboot.fasearch.modules.search.dto.ai.MatchGroup;
import com.springboot.fasearch.modules.search.dto.request.TextSearchReq;
import com.springboot.fasearch.modules.search.dto.response.AiSearchRes;
import com.springboot.fasearch.modules.search.dto.response.ProductSearchItemRes;
import com.springboot.fasearch.modules.search.service.interfaces.SearchService;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class SearchServiceImpl implements SearchService {

    /** AI service chỉ nhận limit <= 24 (max_search_limit). */
    private static final int AI_MAX_LIMIT = 24;
    /** Lấy dư từ AI để sau khi lọc sản phẩm không còn bán vẫn đủ số kết quả. */
    private static final int OVERFETCH_FACTOR = 3;
    /** Giá trị placeholder của biến thể, không phải màu thật (khớp ProductMapper). */
    private static final String SENTINEL_COLOR = "Default Title";
    /** Các loại món AI nhận trong ảnh (khớp PHOTO_KINDS của AI service). */
    private static final Set<String> PHOTO_KINDS = Set.of("bag", "blazer", "dress", "hat", "hoodie", "jacket", "jeans",
            "other", "pants", "polo", "shirt", "shoes", "shorts", "skirt", "sweater", "t-shirt");

    private final FashionAiClient fashionAiClient;
    private final ProductRepository productRepository;
    private final com.springboot.fasearch.modules.sale.service.SalePricingService salePricing;

    private static int aiFetchLimit(int limit) {
        return Math.min(AI_MAX_LIMIT, limit * OVERFETCH_FACTOR);
    }

    @Override
    @Transactional(readOnly = true)
    public AiSearchRes searchByText(TextSearchReq req) {
        if (req == null || req.getQuery() == null || req.getQuery().isBlank()) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Nội dung tìm kiếm không được để trống");
        }

        int limit = req.getLimit() != null ? req.getLimit() : 12;
        if (limit < 1 || limit > 24) {
            limit = 12;
        }

        AiApiResponse<AiSearchData> aiResponse = fashionAiClient.searchByText(req.getQuery().trim(), aiFetchLimit(limit));
        return toLiveSearchRes(aiResponse, limit);
    }

    @Override
    @Transactional(readOnly = true)
    public AiSearchRes searchByImage(MultipartFile file, Integer limit) {
        validateImageFile(file);

        int lim = (limit != null && limit >= 1 && limit <= 24) ? limit : 12;
        AiApiResponse<AiSearchData> aiResponse = fashionAiClient.searchByImage(file, aiFetchLimit(lim));
        return toLiveSearchRes(aiResponse, lim);
    }

    @Override
    @Transactional(readOnly = true)
    public AiSearchRes searchMultimodal(MultipartFile file, String query, Integer limit, Float textWeight, String photoKind) {
        validateImageFile(file);

        if (query == null || query.isBlank()) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Câu mô tả bổ sung không được để trống");
        }

        int lim = (limit != null && limit >= 1 && limit <= 24) ? limit : 12;
        float weight = (textWeight != null && textWeight >= 0.0f && textWeight <= 1.0f) ? textWeight : 0.5f;

        AiApiResponse<AiSearchData> aiResponse = fashionAiClient.searchMultimodal(file, query.trim(), aiFetchLimit(lim), weight,
                normalizePhotoKind(photoKind));
        return toLiveSearchRes(aiResponse, lim);
    }

    private static String normalizePhotoKind(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String kind = raw.trim().toLowerCase(java.util.Locale.ROOT);
        if (!PHOTO_KINDS.contains(kind)) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Loại món trong ảnh không hợp lệ");
        }
        return kind;
    }

    private void validateImageFile(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Vui lòng chọn file ảnh hợp lệ");
        }

        String filename = file.getOriginalFilename();
        if (filename == null || filename.isBlank()) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Tên file ảnh không hợp lệ");
        }

        String lower = filename.toLowerCase();
        if (!lower.endsWith(".png") && !lower.endsWith(".jpg") && !lower.endsWith(".jpeg") && !lower.endsWith(".webp")) {
            throw new AppException(ErrorCode.INVALID_IMAGE_FILE);
        }

        // Giới hạn dung lượng tối đa 10MB
        if (file.getSize() > 10 * 1024 * 1024) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Dung lượng file ảnh vượt quá giới hạn tối đa cho phép (10MB)");
        }
    }

    /**
     * Làm giàu kết quả vector từ danh mục đang hiển thị (một truy vấn gộp, không N+1): giữ sản phẩm
     * PUBLISHED + ACTIVE/OUT_OF_STOCK + chưa xóa mềm; gộp trùng theo productId (giữ điểm cao nhất);
     * xếp sản phẩm còn hàng lên trước sản phẩm hết hàng (giữ nguyên thứ tự điểm AI trong mỗi nhóm);
     * khi AI chia nhóm (EXACT/NEAR) thì nhóm EXACT đứng trước; cắt về {@code limit}.
     */
    private AiSearchRes toLiveSearchRes(AiApiResponse<AiSearchData> aiResponse, int limit) {
        if (aiResponse == null || aiResponse.getData() == null || aiResponse.getData().getResults() == null) {
            return AiSearchRes.builder().total(0).items(Collections.emptyList()).build();
        }

        Map<Long, AiSearchResultItem> best = new LinkedHashMap<>();
        for (AiSearchResultItem hit : aiResponse.getData().getResults()) {
            Long pid = parseProductId(hit.getProductId());
            if (pid == null) {
                continue;
            }
            AiSearchResultItem prev = best.get(pid);
            if (prev == null || hit.getScore() > prev.getScore()) {
                best.put(pid, hit);
            }
        }
        if (best.isEmpty()) {
            return AiSearchRes.builder().total(0).items(Collections.emptyList()).build();
        }

        Map<Long, Product> live = new HashMap<>();
        for (Product p : productRepository.findLiveByIdIn(best.keySet())) {
            live.put(p.getId(), p);
        }
        Set<Long> inStockIds = live.isEmpty()
                ? Collections.emptySet()
                : new HashSet<>(productRepository.findInStockProductIdsByIdIn(live.keySet()));
        Map<Long, Set<String>> colors = new HashMap<>();
        if (!live.isEmpty()) {
            for (Object[] row : productRepository.findInStockColorsByProductIdIn(live.keySet())) {
                String color = row[1] == null ? null : row[1].toString().trim();
                if (color == null || color.isEmpty() || SENTINEL_COLOR.equalsIgnoreCase(color)) {
                    continue;
                }
                colors.computeIfAbsent((Long) row[0], k -> new LinkedHashSet<>()).add(color);
            }
        }

        List<ProductSearchItemRes> inStockItems = new ArrayList<>();
        List<ProductSearchItemRes> outOfStockItems = new ArrayList<>();
        best.values().stream()
                .sorted((a, b) -> Double.compare(b.getScore(), a.getScore()))
                .forEach(hit -> {
                    Product p = live.get(parseProductId(hit.getProductId()));
                    if (p == null) {
                        return;
                    }
                    boolean inStock = p.getStatus() == ProductStatus.ACTIVE && inStockIds.contains(p.getId());
                    ProductSearchItemRes item = ProductSearchItemRes.builder()
                            .id(hit.getId())
                            .score(hit.getScore())
                            .productId(p.getId())
                            .productName(p.getProductName())
                            .brandName(p.getBrand() != null ? p.getBrand().getName() : null)
                            .price(p.getPrice())
                            .imageUrl(p.getImageUrl())
                            .colors(new ArrayList<>(colors.getOrDefault(p.getId(), Collections.emptySet())))
                            .status(p.getStatus())
                            .inStock(inStock)
                            .match(hit.getMatch())
                            .build();
                    if (inStock) {
                        inStockItems.add(item);
                    } else {
                        outOfStockItems.add(item);
                    }
                });

        List<ProductSearchItemRes> combined = new ArrayList<>(inStockItems.size() + outOfStockItems.size());
        combined.addAll(inStockItems);
        combined.addAll(outOfStockItems);
        // Món đúng ý luôn đứng trước món gần giống; sort ổn định nên trong mỗi nhóm hàng còn vẫn trước hàng hết.
        combined.sort(java.util.Comparator.comparing(item -> item.getMatch() == MatchGroup.NEAR));
        List<ProductSearchItemRes> items = combined.size() > limit
                ? new ArrayList<>(combined.subList(0, limit))
                : combined;

        java.util.Map<Long, java.math.BigDecimal> priced = new java.util.HashMap<>();
        for (ProductSearchItemRes item : items) priced.put(item.getProductId(), item.getPrice());
        java.util.Map<Long, com.springboot.fasearch.modules.sale.dto.SaleView> sales = salePricing.views(priced, false);
        for (ProductSearchItemRes item : items) {
            com.springboot.fasearch.modules.sale.dto.SaleView sale = sales.get(item.getProductId());
            if (sale != null) {
                item.setSalePrice(sale.salePrice());
                item.setSalePercent(sale.percent());
                item.setSaleEndsAt(sale.endsAt());
            }
        }
        return AiSearchRes.builder().total(items.size()).items(items)
                .photoKind(aiResponse.getData().getPhotoKind())
                .photoKinds(aiResponse.getData().getPhotoKinds())
                .build();
    }

    private static Long parseProductId(String raw) {
        if (raw == null || raw.isBlank() || raw.equalsIgnoreCase("null")) {
            return null;
        }
        try {
            return Long.parseLong(raw.trim());
        } catch (NumberFormatException e) {
            return null;
        }
    }

    @Override
    public com.springboot.fasearch.modules.search.client.FashionAiClient.DatasetImage downloadDatasetImage(
            String fileName) {
        return fashionAiClient.fetchDatasetImage(fileName);
    }
}
