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
public class AdminProductTranslationRes {

    private Long productId;
    private String viName;
    private String viDescription;
    private String brandName;
    private String modelCode;
    private Entry en;
    private Entry ja;
    private String jobStatus;
    private String jobError;
    private boolean geminiConfigured;

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public static class Entry {
        private String lang;
        private String productName;
        private String description;
        private boolean locked;
        private boolean needsReview;
        private String sourceHash;
        private LocalDateTime updatedAt;
    }
}
