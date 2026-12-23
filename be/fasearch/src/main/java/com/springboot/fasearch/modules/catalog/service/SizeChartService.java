package com.springboot.fasearch.modules.catalog.service;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.brand.entity.Brand;
import com.springboot.fasearch.modules.brand.repository.BrandRepository;
import com.springboot.fasearch.modules.catalog.dto.request.SizeAdviceReq;
import com.springboot.fasearch.modules.catalog.dto.request.SizeChartUpsertReq;
import com.springboot.fasearch.modules.catalog.dto.response.SizeAdviceRes;
import com.springboot.fasearch.modules.catalog.dto.response.SizeChartRes;
import com.springboot.fasearch.modules.catalog.entity.SizeChart;
import com.springboot.fasearch.modules.catalog.entity.SizeChartRow;
import com.springboot.fasearch.modules.catalog.repository.SizeChartRepository;
import com.springboot.fasearch.modules.product.entity.Category;
import com.springboot.fasearch.modules.product.entity.Product;
import com.springboot.fasearch.modules.product.repository.CategoryRepository;
import com.springboot.fasearch.modules.product.repository.ProductRepository;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class SizeChartService {

    private final SizeChartRepository sizeChartRepository;
    private final BrandRepository brandRepository;
    private final CategoryRepository categoryRepository;
    private final ProductRepository productRepository;

    @Transactional(readOnly = true)
    public List<SizeChartRes> listAll() {
        return sizeChartRepository.findAllWithDetails().stream().map(this::toRes).toList();
    }

    @Transactional(readOnly = true)
    public SizeChartRes getById(Long id) {
        SizeChart chart = sizeChartRepository.findByIdWithDetails(id)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy bảng size."));
        return toRes(chart);
    }

    @Transactional
    public SizeChartRes create(SizeChartUpsertReq req) {
        Brand brand = brandRepository.findById(req.getBrandId())
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy thương hiệu."));
        Category category = categoryRepository.findById(req.getCategoryId())
                .orElseThrow(() -> new AppException(ErrorCode.CATEGORY_NOT_FOUND));

        if (sizeChartRepository.existsByBrand_IdAndCategory_Id(brand.getId(), category.getId())) {
            throw new AppException(ErrorCode.DATA_CONFLICT,
                    "Thương hiệu và danh mục này đã có bảng size.");
        }

        validateUniqueLabels(req.getRows());
        LocalDateTime now = LocalDateTime.now();
        SizeChart chart = SizeChart.builder()
                .brand(brand)
                .category(category)
                .title(blankToNull(req.getTitle()))
                .unit(req.getUnit() == null || req.getUnit().isBlank() ? "cm" : req.getUnit().trim())
                .note(blankToNull(req.getNote()))
                .createdAt(now)
                .updatedAt(now)
                .build();
        attachRows(chart, req.getRows());
        return toRes(sizeChartRepository.save(chart));
    }

    @Transactional
    public SizeChartRes update(Long id, SizeChartUpsertReq req) {
        SizeChart chart = sizeChartRepository.findByIdWithDetails(id)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy bảng size."));
        Brand brand = brandRepository.findById(req.getBrandId())
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy thương hiệu."));
        Category category = categoryRepository.findById(req.getCategoryId())
                .orElseThrow(() -> new AppException(ErrorCode.CATEGORY_NOT_FOUND));

        if (sizeChartRepository.existsByBrand_IdAndCategory_IdAndIdNot(brand.getId(), category.getId(), id)) {
            throw new AppException(ErrorCode.DATA_CONFLICT,
                    "Thương hiệu và danh mục này đã có bảng size khác.");
        }

        validateUniqueLabels(req.getRows());
        chart.setBrand(brand);
        chart.setCategory(category);
        chart.setTitle(blankToNull(req.getTitle()));
        chart.setUnit(req.getUnit() == null || req.getUnit().isBlank() ? "cm" : req.getUnit().trim());
        chart.setNote(blankToNull(req.getNote()));
        chart.setUpdatedAt(LocalDateTime.now());

        chart.getRows().clear();
        sizeChartRepository.saveAndFlush(chart);
        attachRows(chart, req.getRows());
        return toRes(sizeChartRepository.save(chart));
    }

    @Transactional
    public void delete(Long id) {
        SizeChart chart = sizeChartRepository.findById(id)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy bảng size."));
        sizeChartRepository.delete(chart);
    }

    @Transactional(readOnly = true)
    public Optional<SizeChartRes> getForProduct(Long productId) {
        Product product = productRepository.findById(productId)
                .orElseThrow(() -> new AppException(ErrorCode.PRODUCT_NOT_FOUND));
        if (Boolean.TRUE.equals(product.getIsDeleted())
                || product.getBrand() == null
                || product.getCategory() == null) {
            return Optional.empty();
        }
        return sizeChartRepository.findByBrandIdAndCategoryIdWithDetails(
                        product.getBrand().getId(),
                        product.getCategory().getId())
                .map(this::toRes);
    }

    /**
     * Suggests a size ONLY when a brand x category size chart exists.
     * Never guesses generically when no chart exists.
     */
    @Transactional(readOnly = true)
    public SizeAdviceRes adviseSize(Long productId, SizeAdviceReq req) {
        Product product = productRepository.findById(productId)
                .orElseThrow(() -> new AppException(ErrorCode.PRODUCT_NOT_FOUND));
        if (Boolean.TRUE.equals(product.getIsDeleted())
                || product.getBrand() == null
                || product.getCategory() == null) {
            return SizeAdviceRes.builder().hasChart(false).build();
        }

        Optional<SizeChart> chartOpt = sizeChartRepository.findByBrandIdAndCategoryIdWithDetails(
                product.getBrand().getId(),
                product.getCategory().getId());
        if (chartOpt.isEmpty() || chartOpt.get().getRows().isEmpty()) {
            return SizeAdviceRes.builder().hasChart(false).build();
        }

        SizeChart chart = chartOpt.get();
        double height = req.getHeightCm().doubleValue();
        double weight = req.getWeightKg().doubleValue();
        double targetChest = req.getChestCm() != null
                ? req.getChestCm().doubleValue()
                : (0.52 * height + 0.35 * weight - 20.0);
        double targetWaist = req.getWaistCm() != null
                ? req.getWaistCm().doubleValue()
                : (0.30 * height + 0.45 * weight - 1.5);
        double targetHip = targetWaist + 22.0;
        double targetShoulder = 0.24 * height + 0.05 * weight;
        double targetInseam = 0.45 * height;

        SizeChartRow bestRow = null;
        double bestScore = Double.MAX_VALUE;
        Set<String> matchedDimensions = new HashSet<>();

        for (SizeChartRow row : chart.getRows()) {
            double scoreSum = 0.0;
            int dims = 0;
            List<String> rowDims = new ArrayList<>();

            if (row.getChestCm() != null) {
                scoreSum += fitPenalty(row.getChestCm().doubleValue(), targetChest, req.getChestCm() != null ? 1.5 : 1.0);
                dims++;
                rowDims.add("chest");
            }
            if (row.getWaistCm() != null) {
                scoreSum += fitPenalty(row.getWaistCm().doubleValue(), targetWaist, req.getWaistCm() != null ? 1.5 : 1.0);
                dims++;
                rowDims.add("waist");
            }
            if (row.getHipCm() != null) {
                scoreSum += fitPenalty(row.getHipCm().doubleValue(), targetHip, 0.8);
                dims++;
                rowDims.add("hip");
            }
            if (row.getShoulderCm() != null) {
                scoreSum += fitPenalty(row.getShoulderCm().doubleValue(), targetShoulder, 0.6);
                dims++;
                rowDims.add("shoulder");
            }
            if (row.getInseamCm() != null) {
                scoreSum += fitPenalty(row.getInseamCm().doubleValue(), targetInseam, 0.7);
                dims++;
                rowDims.add("inseam");
            }

            if (dims == 0) {
                continue;
            }
            double avgScore = scoreSum / dims;
            if (avgScore < bestScore) {
                bestScore = avgScore;
                bestRow = row;
                matchedDimensions = new HashSet<>(rowDims);
            }
        }

        if (bestRow == null) {
            return SizeAdviceRes.builder()
                    .hasChart(true)
                    .chartTitle(chart.getTitle())
                    .note(chart.getNote())
                    .suggestedSize(null)
                    .build();
        }

        return SizeAdviceRes.builder()
                .hasChart(true)
                .suggestedSize(bestRow.getSizeLabel())
                .chartTitle(chart.getTitle())
                .note(chart.getNote())
                .matchedOn(String.join(",", matchedDimensions))
                .build();
    }

    private static double fitPenalty(double rowValue, double targetValue, double weight) {
        double diff = rowValue - targetValue;
        // Slight penalty when garment/chart measurement is smaller than target so we avoid too-tight sizes.
        double raw = diff < -1.5 ? Math.abs(diff) * 1.35 : Math.abs(diff);
        return raw * weight;
    }

    private static void validateUniqueLabels(List<SizeChartUpsertReq.SizeChartRowReq> rows) {
        Set<String> seen = new HashSet<>();
        for (var row : rows) {
            String key = row.getSizeLabel().trim().toUpperCase(Locale.ROOT);
            if (!seen.add(key)) {
                throw new AppException(ErrorCode.INVALID_REQUEST, "Nhãn size bị trùng: " + row.getSizeLabel().trim());
            }
        }
    }

    private static void attachRows(SizeChart chart, List<SizeChartUpsertReq.SizeChartRowReq> rowReqs) {
        int index = 0;
        for (var r : rowReqs) {
            chart.getRows().add(SizeChartRow.builder()
                    .sizeChart(chart)
                    .sizeLabel(r.getSizeLabel().trim())
                    .sortOrder(r.getSortOrder() != null ? r.getSortOrder() : index)
                    .chestCm(r.getChestCm())
                    .waistCm(r.getWaistCm())
                    .hipCm(r.getHipCm())
                    .lengthCm(r.getLengthCm())
                    .shoulderCm(r.getShoulderCm())
                    .sleeveCm(r.getSleeveCm())
                    .inseamCm(r.getInseamCm())
                    .build());
            index++;
        }
    }

    private SizeChartRes toRes(SizeChart chart) {
        List<SizeChartRes.RowItem> rows = chart.getRows().stream()
                .map(r -> SizeChartRes.RowItem.builder()
                        .id(r.getId())
                        .sizeLabel(r.getSizeLabel())
                        .sortOrder(r.getSortOrder())
                        .chestCm(r.getChestCm())
                        .waistCm(r.getWaistCm())
                        .hipCm(r.getHipCm())
                        .lengthCm(r.getLengthCm())
                        .shoulderCm(r.getShoulderCm())
                        .sleeveCm(r.getSleeveCm())
                        .inseamCm(r.getInseamCm())
                        .build())
                .toList();
        return SizeChartRes.builder()
                .id(chart.getId())
                .brandId(chart.getBrand().getId())
                .brandName(chart.getBrand().getName())
                .brandSlug(chart.getBrand().getSlug())
                .categoryId(chart.getCategory().getId())
                .categoryName(chart.getCategory().getCategoryName())
                .title(chart.getTitle())
                .unit(chart.getUnit())
                .note(chart.getNote())
                .updatedAt(chart.getUpdatedAt())
                .rows(rows)
                .build();
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }
}
