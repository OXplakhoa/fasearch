package com.springboot.fasearch.modules.sourcing.dto;

import java.math.BigDecimal;
import java.util.List;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class SourcingQuoteDraftReq {

    @NotEmpty(message = "Cần ít nhất 1 ảnh thật từ nhà cung cấp.")
    @Size(max = 5, message = "Tối đa 5 ảnh báo giá.")
    private List<@NotBlank @Size(max = 500) String> supplierPhotos;

    @NotNull(message = "Vui lòng nhập giá báo (VND).")
    @DecimalMin(value = "20000", message = "Giá báo phải tối thiểu 20.000đ.")
    @jakarta.validation.constraints.DecimalMax(value = "999999999999", message = "Giá báo vượt mức tối đa cho phép.")
    private BigDecimal priceVnd;

    @NotNull(message = "Vui lòng nhập thời gian dự kiến (ngày).")
    @Min(value = 1, message = "Thời gian dự kiến tối thiểu 1 ngày.")
    @Max(value = 365, message = "Thời gian dự kiến tối đa 365 ngày.")
    private Integer leadTimeDays;

    @Min(value = 1, message = "Hiệu lực báo giá tối thiểu 1 ngày.")
    @Max(value = 90, message = "Hiệu lực báo giá tối đa 90 ngày.")
    private Integer validityDays = 3;

    @Size(max = 100)
    private String chosenSize;

    @Size(max = 100)
    private String chosenColor;

    @Size(max = 1000)
    private String note;
}
