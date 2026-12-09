package com.springboot.fasearch.modules.catalog.dto.response;

import java.time.LocalDateTime;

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
public class CatalogAiJobRes {

    private Long id;
    private Long productId;
    private String jobType;
    private String status;
    private int attempts;
    private String lastError;
    private LocalDateTime updatedAt;
}
