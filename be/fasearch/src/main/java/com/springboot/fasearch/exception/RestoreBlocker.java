package com.springboot.fasearch.exception;

/**
 * The exact record that blocks a restore. kind is PRODUCT, VARIANT, CATEGORY, CUSTOMER, EMPLOYEE or ACCOUNT;
 * inTrash says whether it must be restored first or is a live record; parentId is the product of a VARIANT.
 */
public record RestoreBlocker(String kind, Long id, boolean inTrash, Long parentId) {}
