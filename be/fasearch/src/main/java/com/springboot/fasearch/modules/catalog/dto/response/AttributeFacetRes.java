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
public class AttributeFacetRes {

    private String attributeCode;
    private String attributeLabel;
    private boolean multiValue;
    private List<FacetValue> values;

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class FacetValue {
        private String valueCode;
        private String valueLabel;
        private long count;
    }
}
