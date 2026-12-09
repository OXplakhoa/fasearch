package com.springboot.fasearch.modules.notification.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class BackInStockAlertTokenReq {

    @NotBlank(message = "Thiếu mã xác nhận.")
    @Size(max = 256, message = "Mã xác nhận không hợp lệ.")
    private String token;
}
