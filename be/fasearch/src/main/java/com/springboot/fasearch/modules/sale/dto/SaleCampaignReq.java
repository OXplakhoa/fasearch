package com.springboot.fasearch.modules.sale.dto;

import java.time.OffsetDateTime;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class SaleCampaignReq {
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

    @Size(max = 500, message = "Mô tả tối đa 500 ký tự")
    private String description;

    @Size(max = 500, message = "Mô tả tối đa 500 ký tự")
    private String descriptionEn;

    @NotNull(message = "Thời gian bắt đầu không được để trống")
    private OffsetDateTime startsAt;

    @NotNull(message = "Thời gian kết thúc không được để trống")
    private OffsetDateTime endsAt;

    private Boolean active;
}
