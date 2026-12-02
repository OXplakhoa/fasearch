package com.springboot.fasearch.modules.order.dto.response;

import java.time.LocalDateTime;

import com.springboot.fasearch.common.enums.OrderStatus;

public record OrderStatusEventRes(Long id, OrderStatus status, LocalDateTime at, String actor, String note) {}
