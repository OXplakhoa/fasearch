package com.springboot.fasearch.modules.sourcing.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class SourcingSettingUpdateReq {
    @NotNull(message = "Vui lòng nhập tỷ lệ đặt cọc (%).")
    @Min(value = 1, message = "Tỷ lệ đặt cọc tối thiểu 1%.")
    @Max(value = 100, message = "Tỷ lệ đặt cọc tối đa 100%.")
    private Integer depositPercent;
}
