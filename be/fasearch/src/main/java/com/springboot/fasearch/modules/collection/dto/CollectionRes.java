package com.springboot.fasearch.modules.collection.dto;

import java.util.List;

import com.fasterxml.jackson.annotation.JsonInclude;

import lombok.Builder;
import lombok.Getter;

@Getter
@Builder
@JsonInclude(JsonInclude.Include.NON_NULL)
public class CollectionRes {
    private Long id;
    private String slug;
    private String name;
    private String nameEn;
    private String season;
    private String description;
    private String descriptionEn;
    private String heroImageUrl;
    private Integer sortOrder;
    private Boolean active;
    private Long productCount;
    private List<String> previewImages;
}
