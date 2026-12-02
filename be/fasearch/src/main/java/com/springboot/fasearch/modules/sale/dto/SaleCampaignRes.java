package com.springboot.fasearch.modules.sale.dto;

import java.time.OffsetDateTime;
import java.util.List;

import com.fasterxml.jackson.annotation.JsonInclude;

import lombok.Builder;
import lombok.Getter;

@Getter
@Builder
@JsonInclude(JsonInclude.Include.NON_NULL)
public class SaleCampaignRes {
    private Long id;
    private String slug;
    private String name;
    private String nameEn;
    private String description;
    private String descriptionEn;
    private OffsetDateTime startsAt;
    private OffsetDateTime endsAt;
    private Boolean active;
    private Boolean archived;
    /** UPCOMING, LIVE or ENDED, computed from the window at response time. */
    private String status;
    private OffsetDateTime serverTime;
    private Long productCount;
    private Integer maxPercent;
    private List<CategoryCount> categories;

    @Getter
    @Builder
    public static class CategoryCount {
        private Long id;
        private String name;
        private String nameEn;
        private Long count;
    }
}
