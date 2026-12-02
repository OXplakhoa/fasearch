package com.springboot.fasearch.modules.order.dto.request;

import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class PosDraftOrderReq {

    @Pattern(regexp = "^(?:[0-9]{9,11}|\\+84[0-9]{9})$")
    private String customerPhone;

    @Pattern(regexp = "^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
    private String requestKey;

    @Positive
    private Long replacesDraftId;

    @Size(max = 500)
    private String note;

    @NotEmpty(message = "Danh sách sản phẩm trong đơn tạm không được để trống")
    @Size(max = 100)
    private List<@NotNull @Valid PosDraftItemReq> items;
}
