package com.springboot.fasearch.modules.catalog.dto.request;

import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class TranslationUpdateReq {

    @Size(max = 255, message = "Tên sản phẩm tối đa 255 ký tự")
    private String productName;

    private String description;

    private Boolean locked;
}
