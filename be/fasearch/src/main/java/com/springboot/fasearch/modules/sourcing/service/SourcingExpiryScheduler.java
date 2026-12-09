package com.springboot.fasearch.modules.sourcing.service;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

@Slf4j
@Component
@RequiredArgsConstructor
public class SourcingExpiryScheduler {

    private final SourcingService sourcingService;

    @Scheduled(
            fixedDelayString = "${sourcing.expiry-poll-ms:60000}",
            initialDelayString = "${sourcing.expiry-initial-delay-ms:30000}")
    public void sweepExpiredQuotes() {
        try {
            int count = sourcingService.expireStaleQuotes();
            if (count > 0) {
                log.info("Expired {} stale sourcing quotes", count);
            }
        } catch (RuntimeException e) {
            log.warn("Sourcing quote expiry sweep failed: {}", e.getMessage());
        }
    }
}
