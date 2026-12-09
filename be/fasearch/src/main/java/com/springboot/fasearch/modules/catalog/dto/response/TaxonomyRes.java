package com.springboot.fasearch.modules.catalog.dto.response;

import java.util.List;

import com.fasterxml.jackson.annotation.JsonInclude;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@JsonInclude(JsonInclude.Include.NON_NULL)
public class TaxonomyRes {

    private List<AttributeDefItem> attributes;

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class AttributeDefItem {
        private String code;
        private String viLabel;
        private String enLabel;
        private String jaLabel;
        private boolean multiValue;
        private List<AttributeValItem> values;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class AttributeValItem {
        private String valueCode;
        private String viLabel;
        private String enLabel;
        private String jaLabel;
    }
}
