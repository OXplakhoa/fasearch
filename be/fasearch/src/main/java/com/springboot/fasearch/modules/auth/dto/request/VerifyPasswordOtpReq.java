package com.springboot.fasearch.modules.auth.dto.request;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class VerifyPasswordOtpReq {

    @NotBlank(message = "Email không được để trống")
    @Email(message = "Email chưa đúng định dạng")
    private String email;

    @NotBlank(message = "Mã xác nhận không được để trống")
    @Pattern(regexp = "^\\d{6}$", message = "Mã xác nhận phải gồm 6 chữ số")
    private String code;
}
