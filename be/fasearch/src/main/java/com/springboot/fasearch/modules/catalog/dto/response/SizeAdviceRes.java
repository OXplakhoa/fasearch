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
public class SizeAdviceRes {

    private boolean hasChart;
    private String suggestedSize;
    private String chartTitle;
    private String note;
    private String matchedOn;
}
