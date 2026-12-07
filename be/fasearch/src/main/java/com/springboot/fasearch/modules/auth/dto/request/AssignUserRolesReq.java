package com.springboot.fasearch.modules.auth.dto.request;

import java.util.List;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class AssignUserRolesReq {

    @NotNull(message = "Thiếu danh sách vai trò")
    @Size(max = 100, message = "Số lượng vai trò không hợp lệ")
    private List<Long> roleIds;
}
