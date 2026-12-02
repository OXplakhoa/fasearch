package com.springboot.fasearch.modules.search.ratelimit;

import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;

import lombok.Getter;

@Getter
public class GuestSearchLimitException extends AppException {
    private final long retryAfterSeconds;

    public GuestSearchLimitException(long retryAfterSeconds) {
        super(ErrorCode.GUEST_SEARCH_LIMIT);
        this.retryAfterSeconds = Math.max(1, retryAfterSeconds);
    }
}
