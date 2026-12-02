package com.springboot.fasearch.modules.system.dto.request;

import jakarta.validation.constraints.NotBlank;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class RestoreBackupReq {

    @NotBlank(message = "Vui lòng nhập mật khẩu quản trị viên.")
    private String password;

    @NotBlank(message = "Vui lòng nhập cụm từ xác nhận.")
    private String confirmText;
}
