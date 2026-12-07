package com.springboot.fasearch.modules.catalog.dto.request;

import java.math.BigDecimal;
import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SizeChartUpsertReq {

    @NotNull(message = "Thương hiệu không được để trống")
    private Long brandId;

    @NotNull(message = "Danh mục không được để trống")
    private Long categoryId;

    @Size(max = 150, message = "Tiêu đề tối đa 150 ký tự")
    private String title;

    @Size(max = 10, message = "Đơn vị tối đa 10 ký tự")
    private String unit;

    private String note;

    @NotEmpty(message = "Bảng size cần ít nhất một dòng kích cỡ")
    @Valid
    private List<SizeChartRowReq> rows;

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class SizeChartRowReq {
        @NotBlank(message = "Nhãn size không được để trống")
        @Size(max = 30, message = "Nhãn size tối đa 30 ký tự")
        private String sizeLabel;

        private Integer sortOrder;

        @DecimalMin(value = "0.1", message = "Số đo vòng ngực phải > 0")
        private BigDecimal chestCm;

        @DecimalMin(value = "0.1", message = "Số đo vòng eo phải > 0")
        private BigDecimal waistCm;

        @DecimalMin(value = "0.1", message = "Số đo vòng mông phải > 0")
        private BigDecimal hipCm;

        @DecimalMin(value = "0.1", message = "Số đo chiều dài phải > 0")
        private BigDecimal lengthCm;

        @DecimalMin(value = "0.1", message = "Số đo vai phải > 0")
        private BigDecimal shoulderCm;

        @DecimalMin(value = "0.1", message = "Số đo tay áo phải > 0")
        private BigDecimal sleeveCm;

        @DecimalMin(value = "0.1", message = "Số đo dài ống trong phải > 0")
        private BigDecimal inseamCm;
    }
}
