package com.springboot.fasearch.modules.order.dto.response;

public record PosCustomerRes(Long customerId, String fullName, Integer availablePoints, String tierName) {
}
