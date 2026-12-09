package com.springboot.fasearch.modules.publish.dto.response;

import lombok.Builder;
import lombok.Getter;

@Getter
@Builder
public class AiReindexRes {
    private long enqueuedCount;
    private int batches;
}
