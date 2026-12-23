package com.springboot.fasearch.modules.catalog.dto.response;

import java.math.BigDecimal;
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
public class AdminProductAttributesRes {

    private Long productId;
    private List<ProductAttributeItem> attributes;
    private List<String> lockedAttributes;
    private String enrichmentJobStatus;
    private String enrichmentJobError;

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public static class ProductAttributeItem {
        private String attributeCode;
        private String attributeLabel;
        private String valueCode;
        private String valueLabel;
        private String source;
        private BigDecimal confidence;
        private boolean locked;
    }
}
