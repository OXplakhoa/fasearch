package com.springboot.fasearch.modules.auth.dto.request;

import com.fasterxml.jackson.annotation.JsonAlias;

import jakarta.validation.constraints.NotBlank;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Getter
@Setter
@Builder
@AllArgsConstructor
@NoArgsConstructor
public class LoginReq {

    @JsonAlias("identifier")
    @NotBlank(message = "Tên đăng nhập, email hoặc số điện thoại không được để trống")
    private String username;

    @NotBlank(message = "Password is requried")
    private String password;
}
