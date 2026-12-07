package com.springboot.fasearch.modules.catalog.dto.response;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

import com.fasterxml.jackson.annotation.JsonInclude;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@JsonInclude(JsonInclude.Include.NON_NULL)
public class SizeChartRes {

    private Long id;
    private Long brandId;
    private String brandName;
    private String brandSlug;
    private Long categoryId;
    private String categoryName;
    private String title;
    private String unit;
    private String note;
    private LocalDateTime updatedAt;
    private List<RowItem> rows;

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public static class RowItem {
        private Long id;
        private String sizeLabel;
        private Integer sortOrder;
        private BigDecimal chestCm;
        private BigDecimal waistCm;
        private BigDecimal hipCm;
        private BigDecimal lengthCm;
        private BigDecimal shoulderCm;
        private BigDecimal sleeveCm;
        private BigDecimal inseamCm;
    }
}
