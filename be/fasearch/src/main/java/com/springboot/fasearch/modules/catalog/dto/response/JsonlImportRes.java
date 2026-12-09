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
public class JsonlImportRes {

    private int processedLines;
    private int updatedProducts;
    private int appliedAttributes;
    private int skippedManual;
    private int rejectedRows;
    private List<String> errors;
}
