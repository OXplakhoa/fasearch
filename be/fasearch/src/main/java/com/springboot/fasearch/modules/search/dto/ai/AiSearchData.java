package com.springboot.fasearch.modules.search.dto.ai;

import java.util.List;

import com.fasterxml.jackson.annotation.JsonProperty;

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
public class AiSearchData {

    private int total;
    private List<AiSearchResultItem> results;

    /** Loại món nhận ra trong ảnh khách gửi; null khi AI trả lời bằng CLIP. */
    @JsonProperty("photo_kind")
    private String photoKind;

    @JsonProperty("photo_kinds")
    private List<String> photoKinds;
}

