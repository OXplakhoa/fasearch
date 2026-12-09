package com.springboot.fasearch.modules.sourcing.dto;

import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class SourcingDepositAcceptReq {
    @Size(max = 100)
    private String idempotencyKey;
}
