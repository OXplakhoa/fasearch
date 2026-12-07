package com.springboot.fasearch.modules.catalog.dto.response;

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
public class PublicProductAttributeRes {

    private String attributeCode;
    private String attributeLabel;
    private String valueCode;
    private String valueLabel;
}
