package com.springboot.fasearch.modules.publish.entity;

/**
 * Operation queued in the AI sync outbox for a product ID.
 */
public enum AiSyncOperation {
    UPSERT,
    DELETE
}
