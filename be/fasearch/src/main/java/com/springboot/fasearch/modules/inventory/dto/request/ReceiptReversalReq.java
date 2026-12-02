package com.springboot.fasearch.modules.inventory.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record ReceiptReversalReq(@NotBlank @Size(max = 1000) String reason) {
}
