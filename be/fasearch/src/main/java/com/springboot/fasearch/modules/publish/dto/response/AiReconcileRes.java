package com.springboot.fasearch.modules.publish.dto.response;

import lombok.Builder;
import lombok.Getter;

@Getter
@Builder
public class AiReconcileRes {
    private long missingEnqueued;
    private long orphanEnqueued;
    private boolean skippedAlreadyRunning;
}
