package com.springboot.fasearch.modules.sourcing.dto;

import java.math.BigDecimal;
import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class SourcingRequestCreateReq {

    @NotBlank(message = "Vui lòng nhập mô tả món đồ bạn muốn tìm.")
    @Size(max = 2000, message = "Mô tả tối đa 2000 ký tự.")
    private String description;

    @Size(max = 100)
    private String sizeWish;

    @Size(max = 100)
    private String colorWish;

    @DecimalMin(value = "1000", message = "Ngân sách phải lớn hơn 0.")
    private BigDecimal budgetVnd;

    @Email(message = "Email liên hệ không hợp lệ.")
    @Size(max = 150)
    private String contactEmail;

    @Size(max = 30)
    private String contactPhone;

    private Long sourceProductId;

    @Valid
    @Size(max = 5, message = "Tối đa 5 ảnh đính kèm.")
    private List<SourcingPhotoInput> photos;
}
