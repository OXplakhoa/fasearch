package com.springboot.fasearch.modules.product.dto.request;

import com.fasterxml.jackson.annotation.JsonSetter;
import com.fasterxml.jackson.annotation.Nulls;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class CategoryReq {

    @NotBlank(message = "Tên danh mục không được để trống")
    @Size(max = 150, message = "Tên danh mục không được vượt quá 150 ký tự")
    private String categoryName;

    private String categoryNameEn;

    public CategoryReq(String categoryName) {
        this.categoryName = categoryName;
    }

    @Size(max = 255, message = "Tên tiếng Anh không được vượt quá 255 ký tự")
    public String getCategoryNameEn() {
        return categoryNameEn == null ? null : categoryNameEn.strip();
    }

    @JsonSetter(nulls = Nulls.AS_EMPTY)
    public void setCategoryNameEn(String categoryNameEn) {
        this.categoryNameEn = categoryNameEn;
    }
}
