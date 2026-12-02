package com.springboot.fasearch.modules.system.service;

import java.io.IOException;
import java.time.Duration;
import java.util.UUID;
import java.util.concurrent.TimeUnit;

import org.springframework.stereotype.Component;

@Component
public class RestoreMaintenance {
    private final RestoreControlStore store;
    private boolean closed;
    private int active;

    RestoreMaintenance(RestoreControlStore store) {
        this.store = store;
        closed = store.startsClosed();
    }

    public synchronized Lease enter() {
        if (closed) {
            return null;
        }
        active++;
        return this::leave;
    }

    public synchronized boolean isClosed() {
        return closed;
    }

    public synchronized void drain(Duration timeout) throws InterruptedException {
        closed = true;
        long deadline = System.nanoTime() + timeout.toNanos();
        while (active != 0) {
            long remaining = deadline - System.nanoTime();
            if (remaining <= 0) {
                throw new IllegalStateException("MAINTENANCE_DRAIN_TIMEOUT");
            }
            TimeUnit.NANOSECONDS.timedWait(this, remaining);
        }
    }

    void markRestore(UUID operationId) throws IOException {
        store.arm(operationId);
    }

    synchronized void reopen(UUID operationId) throws IOException {
        if (operationId != null) {
            store.disarm(operationId);
        }
        closed = false;
    }

    private synchronized void leave() {
        active--;
        if (active == 0) {
            notifyAll();
        }
    }

    @FunctionalInterface
    public interface Lease extends AutoCloseable {
        @Override
        void close();
    }
}
