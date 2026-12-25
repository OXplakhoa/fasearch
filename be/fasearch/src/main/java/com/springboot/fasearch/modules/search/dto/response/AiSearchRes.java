package com.springboot.fasearch.modules.search.dto.response;

import java.util.List;

import com.fasterxml.jackson.annotation.JsonInclude;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Getter
@Setter
@AllArgsConstructor
@NoArgsConstructor
@Builder
@JsonInclude(JsonInclude.Include.NON_NULL)
public class AiSearchRes {

    private int total;
    private List<ProductSearchItemRes> items;
    /** Loại món AI nhận ra trong ảnh (ví dụ shirt), để khách sửa khi đoán sai. */
    private String photoKind;
    private List<String> photoKinds;
}

