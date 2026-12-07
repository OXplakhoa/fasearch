package com.springboot.fasearch.modules.catalog.provider;

public class AiProviderNotConfiguredException extends RuntimeException {
    public AiProviderNotConfiguredException(String message) {
        super(message);
    }
}
