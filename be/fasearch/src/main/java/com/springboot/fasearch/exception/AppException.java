package com.springboot.fasearch.exception;

import java.util.List;

import lombok.Getter;

@Getter
public class AppException extends RuntimeException {
    private final ErrorCode errorCode;
    private final List<FieldErrorDetail> errors;
    private final RestoreBlocker blocker;

    public AppException(ErrorCode errorCode) {
        super(errorCode.getMessage());
        this.errorCode = errorCode;
        this.errors = null;
        this.blocker = null;
    }

    public AppException(ErrorCode errorCode, String message) {
        super(message);
        this.errorCode = errorCode;
        this.errors = null;
        this.blocker = null;
    }

    public AppException(ErrorCode errorCode, String message, List<FieldErrorDetail> errors) {
        super(message);
        this.errorCode = errorCode;
        this.errors = errors;
        this.blocker = null;
    }

    public AppException(ErrorCode errorCode, String message, RestoreBlocker blocker) {
        super(message);
        this.errorCode = errorCode;
        this.errors = null;
        this.blocker = blocker;
    }
}
