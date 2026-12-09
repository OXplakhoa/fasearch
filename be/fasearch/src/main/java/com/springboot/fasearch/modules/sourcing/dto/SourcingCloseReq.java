package com.springboot.fasearch.modules.sourcing.dto;

import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class SourcingCloseReq {
    @Size(max = 500)
    private String reason;
}
