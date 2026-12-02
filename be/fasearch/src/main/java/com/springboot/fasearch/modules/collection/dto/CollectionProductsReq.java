package com.springboot.fasearch.modules.collection.dto;

import java.util.List;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class CollectionProductsReq {
    @NotNull(message = "Danh sách sản phẩm không được để trống")
    @Size(max = 200, message = "Một bộ sưu tập tối đa 200 sản phẩm")
    private List<Long> productIds;
}
