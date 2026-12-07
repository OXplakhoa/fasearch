package com.springboot.fasearch.modules.catalog.dto.request;

import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class ProductAttributesUpdateReq {

    @NotNull(message = "Danh sách thuộc tính không được để trống")
    @Valid
    private List<AttributeSelectionReq> attributes;

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class AttributeSelectionReq {
        @NotBlank(message = "Mã thuộc tính không được để trống")
        private String attributeCode;

        @NotNull(message = "Danh sách giá trị không được null")
        private List<String> valueCodes;
    }
}
