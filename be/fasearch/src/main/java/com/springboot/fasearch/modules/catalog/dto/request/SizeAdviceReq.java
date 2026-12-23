package com.springboot.fasearch.modules.catalog.dto.request;

import java.math.BigDecimal;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SizeAdviceReq {

    @NotNull(message = "Vui lòng nhập chiều cao (cm)")
    @DecimalMin(value = "80", message = "Chiều cao từ 80 cm trở lên")
    @DecimalMax(value = "240", message = "Chiều cao tối đa 240 cm")
    private BigDecimal heightCm;

    @NotNull(message = "Vui lòng nhập cân nặng (kg)")
    @DecimalMin(value = "15", message = "Cân nặng từ 15 kg trở lên")
    @DecimalMax(value = "250", message = "Cân nặng tối đa 250 kg")
    private BigDecimal weightKg;

    @DecimalMin(value = "40", message = "Vòng ngực từ 40 cm trở lên")
    @DecimalMax(value = "180", message = "Vòng ngực tối đa 180 cm")
    private BigDecimal chestCm;

    @DecimalMin(value = "40", message = "Vòng eo từ 40 cm trở lên")
    @DecimalMax(value = "180", message = "Vòng eo tối đa 180 cm")
    private BigDecimal waistCm;
}
