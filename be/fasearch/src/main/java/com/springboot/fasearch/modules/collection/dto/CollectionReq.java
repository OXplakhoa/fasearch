package com.springboot.fasearch.modules.collection.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class CollectionReq {
    @NotBlank(message = "Slug không được để trống")
    @Size(max = 100, message = "Slug tối đa 100 ký tự")
    @Pattern(regexp = "^[a-z0-9]+(-[a-z0-9]+)*$", message = "Slug chỉ gồm chữ thường, số và dấu gạch ngang")
    private String slug;

    @NotBlank(message = "Tên tiếng Việt không được để trống")
    @Size(max = 150, message = "Tên tối đa 150 ký tự")
    private String name;

    @NotBlank(message = "Tên tiếng Anh không được để trống")
    @Size(max = 150, message = "Tên tối đa 150 ký tự")
    private String nameEn;

    @NotBlank(message = "Mùa không được để trống")
    @Pattern(regexp = "^[A-Z][A-Z_]{1,29}$", message = "Mùa gồm chữ in hoa và dấu gạch dưới")
    private String season;

    @Size(max = 500, message = "Mô tả tối đa 500 ký tự")
    private String description;

    @Size(max = 500, message = "Mô tả tối đa 500 ký tự")
    private String descriptionEn;

    @Size(max = 255, message = "Ảnh bìa tối đa 255 ký tự")
    @Pattern(regexp = "^(/api/v1/products/images/[A-Za-z0-9._-]+)?$", message = "Ảnh bìa phải là ảnh sản phẩm của cửa hàng")
    private String heroImageUrl;

    private Integer sortOrder;
    private Boolean active;
}
