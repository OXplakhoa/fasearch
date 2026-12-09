package com.springboot.fasearch.modules.notification.dto.request;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class BackInStockAlertSubscribeReq {

    @NotNull(message = "Không được để trống mã biến thể.")
    @Positive(message = "Mã biến thể không hợp lệ.")
    private Long skuId;

    @Email(message = "Địa chỉ email không hợp lệ.")
    @Size(max = 255, message = "Địa chỉ email tối đa 255 ký tự.")
    private String email;
}
