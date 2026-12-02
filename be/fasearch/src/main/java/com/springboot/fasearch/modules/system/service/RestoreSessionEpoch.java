package com.springboot.fasearch.modules.system.service;

import org.springframework.stereotype.Component;

@Component
public class RestoreSessionEpoch {
    private final RestoreControlStore store;

    RestoreSessionEpoch(RestoreControlStore store) {
        this.store = store;
    }

    public String current() {
        return store.epoch();
    }
}
