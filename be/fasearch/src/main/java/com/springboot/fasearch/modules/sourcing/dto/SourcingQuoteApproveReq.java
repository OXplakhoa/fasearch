package com.springboot.fasearch.modules.sourcing.dto;

import jakarta.validation.constraints.NotNull;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class SourcingQuoteApproveReq {

    /** The draftRevision the approver saw; the server answers 409 when the draft has changed since. */
    @NotNull(message = "Thiếu phiên bản nháp báo giá cần duyệt.")
    private Integer draftRevision;
}
